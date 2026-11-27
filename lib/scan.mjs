import fs from 'node:fs';
import path from 'node:path';
import { exists, isDir, readJson, slug, nowIso } from './util.mjs';

const CODE_EXT = /\.(js|mjs|cjs|ts|tsx|jsx|py|html?|css|dart|kt|java|cs|go|rs|c|cpp|h|sh|ps1)$/i;
const MEDIA_EXT = /\.(png|jpe?g|webp|gif|svg|mp4|mov|wav|mp3|flac|m4a|avi|ttf|otf)$/i;
const DOC_EXT = /\.(md|txt|json|ya?ml|toml|ini|csv|docx?|pdf|xlsx?|pptx?)$/i;
const TEST_NAME = /(^test|^spec|\.test\.|\.spec\.|_test\.)/i;
const TEST_DIR = /^(tests?|__tests__|spec)$/i;
const EVIDENCE_NAME = /(audit|check|verify|probe|smoke|validate|assert)/i;
const SKIP_DIR = /^(node_modules|\.git|dist|build|target|out|release|\.gradle|\.dart_tool|\.idea|\.vscode|_archive|tmp|~|\.pytest_cache|__pycache__|venv|\.venv|python_embeded)$/i;

function detectLicense(dir, pkg) {
  if (pkg) {
    const l = typeof pkg.license === 'string' ? pkg.license : pkg.license?.type;
    if (l) {
      const s = String(l).toLowerCase();
      if (s.includes('mit')) return 'mit';
      if (s.includes('apache')) return 'apache-2.0';
      if (s.includes('affero') || s.includes('agpl')) return 'agpl';
      if (s.includes('lgpl') || s.includes('lesser')) return 'lgpl';
      if (s.includes('gpl')) return 'gpl';
      if (s.includes('bsd')) return 'bsd';
      if (s.includes('isc')) return 'isc';
      if (s.includes('mpl')) return 'mpl-2.0';
      if (s.includes('unlicensed') || s.includes('proprietary')) return 'unknown';
    }
  }
  for (const name of ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'COPYING', 'COPYING.md']) {
    const p = path.join(dir, name);
    if (!exists(p)) continue;
    let head = '';
    try { head = fs.readFileSync(p).subarray(0, 4000).toString('utf8'); } catch { continue; }
    if (/GNU AFFERO/i.test(head)) return 'agpl';
    if (/GNU LESSER GENERAL PUBLIC/i.test(head)) return 'lgpl';
    if (/GNU GENERAL PUBLIC LICENSE/i.test(head)) return 'gpl';
    if (/Apache License/i.test(head)) return 'apache-2.0';
    if (/Mozilla Public License/i.test(head)) return 'mpl-2.0';
    if (/MIT License|Permission is hereby granted, free of charge/i.test(head)) return 'mit';
    if (/Redistribution and use in source and binary forms/i.test(head)) return 'bsd';
    if (/ISC License/i.test(head)) return 'isc';
  }
  return 'unknown';
}

/**
 * 有界探测：深度 ≤2、条目 ≤400，跳过重目录。
 * 只用来找"项目标志物"，不用来计算体积——体积只看顶层文件。
 */
function probe(dir, maxDepth = 2, maxEntries = 400) {
  const hits = [];
  let count = 0;
  const stack = [[dir, 0]];
  while (stack.length && count < maxEntries) {
    const [cur, d] = stack.shift(); // BFS：浅的先探到，避免被大目录吃满条目预算
    let entries;
    try { entries = fs.readdirSync(cur, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (++count > maxEntries) break;
      if (e.isDirectory()) {
        if (d < maxDepth && !SKIP_DIR.test(e.name)) stack.push([path.join(cur, e.name), d + 1]);
      } else if (e.isFile()) {
        hits.push({ rel: path.relative(dir, path.join(cur, e.name)), name: e.name });
      }
    }
  }
  return hits;
}

const depthOf = (rel) => rel.split(path.sep).length;
const firstHit = (hits, re) => hits.filter((h) => re.test(h.rel)).sort((a, b) => depthOf(a.rel) - depthOf(b.rel))[0];

/**
 * 只读扫描一个目录，推断画像。不写任何文件。
 * kind/level 都是启发式推断；adopt 之后以 doctor 与人工填写为准。
 */
export function scanProject(dir) {
  const name = path.basename(dir);
  const top = fs.readdirSync(dir, { withFileTypes: true });
  const files = top.filter((e) => e.isFile()).map((e) => e.name);
  const dirs = new Set(top.filter((e) => e.isDirectory()).map((e) => e.name));
  const has = (n) => files.includes(n);
  const hits = probe(dir);
  const topHtmls = files.filter((n) => /\.html?$/i.test(n));

  const pkgHit = firstHit(hits, /(^|[\\/])package\.json$/i);
  const pkg = pkgHit ? readJson(path.join(dir, pkgHit.rel)) : null;
  const deps = pkg ? { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) } : {};

  const markers = {
    flutter: hits.some((h) => /(^|[\\/])pubspec\.yaml$/i.test(h.rel)),
    gradle: hits.some((h) => /(^|[\\/])(build|settings)\.gradle(\.kts)?$/i.test(h.rel)),
    python: hits.some((h) => /(^|[\\/])(requirements\.txt|pyproject\.toml|Pipfile|main\.py)$/i.test(h.rel)),
    unity: dirs.has('Assets') && dirs.has('ProjectSettings'),
  };

  const stack = [];
  let kind = 'unknown';
  let target;

  if (markers.flutter) {
    kind = 'flutter'; stack.push('dart', 'flutter');
  } else if (pkg && (deps.electron || dirs.has('electron') || dirs.has('dist-electron'))) {
    kind = 'electron'; stack.push('electron', 'node');
  } else if (pkg && (deps.vite || ['vite.config.ts', 'vite.config.js', 'vite.config.mjs'].some(has))) {
    kind = 'web-vite'; stack.push('vite', 'web');
  } else if (pkg && (pkg.scripts || deps.react || deps.vue || deps.next)) {
    kind = 'node'; stack.push('node');
  } else if (markers.gradle) {
    kind = 'android'; stack.push('android');
    if (hits.some((h) => /\.kt$/i.test(h.rel))) stack.push('kotlin');
    if (hits.some((h) => /\.java$/i.test(h.rel))) stack.push('java');
  } else if (markers.python) {
    kind = 'python'; stack.push('python');
  } else if (markers.unity) {
    kind = 'unity'; stack.push('unity', 'csharp');
  } else {
    const htmls = topHtmls;
    const code = files.filter((n) => CODE_EXT.test(n));
    const anyCode = hits.some((h) => CODE_EXT.test(h.name) && !/\.html?$/i.test(h.name));
    const media = files.filter((n) => MEDIA_EXT.test(n));
    const docs = files.filter((n) => DOC_EXT.test(n));
    if (htmls.length === 1 && files.length <= 40) {
      kind = 'single-file-static'; stack.push('html');
      target = path.join(dir, htmls[0]);
    } else if (htmls.length > 1) {
      kind = 'static-site'; stack.push('html');
      target = path.join(dir, htmls.includes('index.html') ? 'index.html' : htmls[0]);
    } else if (code.length > 0 || anyCode) {
      // 代码可能全在子目录里（25 个项目里踩到的真实坑），不能因为顶层只有 README 就判 docs-only
      kind = pkg ? 'node' : 'unknown';
      if (pkg) stack.push('node');
      else stack.push('script');
    } else if (media.length > 0 && media.length >= files.length * 0.6) {
      kind = 'media';
    } else if (files.length > 0 && docs.length === files.length) {
      kind = 'docs-only';
    }
  }

  if (files.some((n) => /\.(css|scss)$/i.test(n))) stack.push('css');
  if (kind === 'single-file-static' || kind === 'static-site') stack.push('vanilla-js');

  // 机械评价的证据：从探测结果里找测试/审计脚本
  const testFiles = hits.filter((h) => TEST_NAME.test(h.name)).map((h) => h.rel);
  const testDirs = hits.filter((h) => h.rel.split(path.sep).some((seg) => TEST_DIR.test(seg))).length > 0;
  const auditScripts = hits.filter((h) => EVIDENCE_NAME.test(h.name) && /\.(mjs|js|cjs|py|ps1|sh)$/i.test(h.name)).map((h) => h.rel);
  const hasEvidence = testFiles.length > 0 || testDirs || auditScripts.length > 0;

  let buildCmd = null;
  if (kind === 'flutter') buildCmd = 'flutter build windows --debug';
  else if (kind === 'android' && has('gradlew.bat')) buildCmd = '.\\gradlew.bat assembleDebug';
  else if (pkg && typeof pkg.scripts?.build === 'string') buildCmd = 'npm run build';

  let testCmd = null;
  if (kind === 'flutter') testCmd = 'flutter test';
  else if (pkg && typeof pkg.scripts?.test === 'string' && !/no test specified/i.test(pkg.scripts.test)) testCmd = 'npm test';
  else if (kind === 'python' && (has('pytest.ini') || hits.some((h) => /(^|[\\/])pytest\.ini$/i.test(h.rel)))) testCmd = 'python -m pytest -q';

  const baseline = path.join(dir, '.selfgraft', 'baseline.json');
  let level;
  if (exists(baseline)) level = 'L3';
  else if (hasEvidence) level = 'L2';
  else if (buildCmd || target || ['node', 'python', 'android', 'flutter', 'electron', 'web-vite'].includes(kind)) level = 'L1';
  else level = 'L0';

  const topBytes = files.reduce((n, f) => {
    try { return n + fs.statSync(path.join(dir, f)).size; } catch { return n; }
  }, 0);

  return {
    id: slug(name),
    name,
    root: dir,
    ...(target ? { target } : {}),
    kind,
    stack: [...new Set(stack)],
    license: detectLicense(dir, pkg),
    git: isDir(path.join(dir, '.git')),
    entry: target ? path.relative(dir, target) : null,
    build: buildCmd,
    test: testCmd,
    evals: [],
    budgets: {},
    level,
    identity: null,
    known_debt: [],
    evidence: {
      testFiles: testFiles.slice(0, 5),
      testDirs,
      auditScripts: auditScripts.slice(0, 5),
      buildScript: Boolean(pkg?.scripts?.build),
      note: level === 'L3' ? '有 baseline：可做退化检测'
        : level === 'L2' ? '有评价证据，可进循环（adopt 后 doctor 复核）'
        : level === 'L1' ? '能跑但缺机械评价：第一件事是补评价，不是改代码'
        : '读不到/跑不起来：只能当灵感',
    },
    probed: hits.length,
    htmlCandidates: topHtmls,
    topFiles: files.length,
    topBytes,
  };
}

export function scanRoot(root) {
  const entries = fs.readdirSync(root, { withFileTypes: true });
  const projects = [];
  for (const e of entries) {
    if (!e.isDirectory() || e.name.startsWith('.') || e.name === 'SelfGraft') continue;
    try {
      projects.push(scanProject(path.join(root, e.name)));
    } catch (err) {
      projects.push({ id: slug(e.name), name: e.name, root: path.join(root, e.name), kind: 'unknown', level: 'L0', error: String(err.message) });
    }
  }
  const byLevel = (a, b) => a.level.localeCompare(b.level) || a.name.localeCompare(b.name);
  return { schema: 1, generatedAt: nowIso(), root, count: projects.length, projects: projects.sort(byLevel) };
}
