#!/usr/bin/env node
/**
 * SelfGraft CLI —— 跨项目自迭代工作台
 * 设计见 ../DESIGN.md；不做的边界与过程记录见 ../DEVELOPMENT.md
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_ROOT, centralDir, ensureDir, exists, isDir, readJson, writeJson, readText,
  writeText, nowIso, stamp, appendJsonl, fmtBytes, run, listFiles, dirSize,
} from '../lib/util.mjs';
import { scanRoot, scanProject } from '../lib/scan.mjs';
import {
  resolveProject, saveProject, newProjectFromScan, projectFile, sl,
  baselinePath, evalsDir, listAdopted, resolveTarget,
} from '../lib/project.mjs';
import { runAll, compareBaseline } from '../lib/eval-runner.mjs';
import { loadCard, validateCard, loadOps } from '../lib/card.mjs';
import { createWorktree, removeWorktree, mergeWorktree, restoreBackup, worktreeChanges } from '../lib/worktree.mjs';
import { validateSchema } from '../lib/schema.mjs';
import {
  createRound, readRound, saveRound, listRounds, roundDir, audit,
  appendLesson, appendDecision,
} from '../lib/round.mjs';
import { migrateWorkspace, planMigrate } from '../lib/migrate.mjs';
import { withProjectLock } from '../lib/lock.mjs';
import { resolveLang, t, usageText } from '../lib/i18n.mjs';
import {
  registerDonor, loadDonorRegistry, findDonor, saveDonorRegistry,
  draftCardFromDonor, renderCardMarkdown, resolveDonorPath, shallowFetchDonor,
  donorRegistryPath,
} from '../lib/donor.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOME = path.resolve(HERE, '..');
const TEMPLATES = path.join(HOME, 'templates');
const SCHEMAS = path.join(HOME, 'schema');
const VERSION = readJson(path.join(HOME, 'package.json'), { version: '0.0.0' }).version;

const C = process.stdout.isTTY
  ? { red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', dim: '\x1b[2m', bold: '\x1b[1m', reset: '\x1b[0m' }
  : { red: '', green: '', yellow: '', dim: '', bold: '', reset: '' };

/* ---------------------------------------------------------------- 基础设施 */

function parseArgs(argv) {
  const flags = {};
  const opts = {};
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { pos.push(...argv.slice(i + 1)); break; }
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq > 0) { opts[a.slice(2, eq)] = a.slice(eq + 1); continue; }
      const k = a.slice(2);
      const nx = argv[i + 1];
      if (nx !== undefined && !nx.startsWith('--')) { opts[k] = nx; i++; } else { flags[k] = true; }
    } else pos.push(a);
  }
  return { pos, flags, opts };
}

function dispLen(s) {
  let n = 0;
  for (const ch of String(s)) n += ch.codePointAt(0) > 0x2e7f ? 2 : 1;
  return n;
}

function pad(s, w) {
  const d = dispLen(s);
  return String(s) + ' '.repeat(Math.max(0, w - d));
}

function table(headers, rows) {
  const all = [headers, ...rows.map((r) => r.map((v) => String(v ?? '')))];
  const widths = headers.map((_, i) => Math.max(...all.map((r) => dispLen(r[i] ?? ''))));
  const line = (r) => '  ' + r.map((v, i) => pad(v ?? '', widths[i])).join('  ');
  const out = [line(headers), '  ' + widths.map((w) => '─'.repeat(w)).join('  ')];
  for (const r of rows) out.push(line(r.map((v) => String(v ?? ''))));
  return out.join('\n');
}

function die(msg, code = 2) {
  console.error(`${C.red}✗ ${msg}${C.reset}`);
  process.exit(code);
}

function home(parsed) {
  return path.resolve(parsed.opts.root || process.env.SELFGRAFT_HOME || DEFAULT_ROOT);
}

function projectSchema() {
  return readJson(path.join(SCHEMAS, 'project.schema.json'));
}

function loadOpsLib() {
  return loadOps(HOME);
}

function mustResolve(ref, root) {
  try { return resolveProject(ref, root); } catch (e) { die(e.message); }
}

function rel(p, base) {
  const r = path.relative(base, p);
  return r && !r.startsWith('..') ? r : p;
}

function auditRun(root, cmd, extra = {}) {
  try {
    appendJsonl(path.join(centralDir(root), 'log.jsonl'), { cmd, ...extra });
  } catch { /* 审计失败不阻断主流程 */ }
}

function upsertIndex(root, project) {
  const p = path.join(centralDir(root), 'index.json');
  const idx = readJson(p) || { schema: 1, generatedAt: nowIso(), root, count: 0, projects: [] };
  const i = idx.projects.findIndex((x) => x.root === project.root);
  const entry = {
    id: project.id, name: project.name, root: project.root, target: project.target,
    kind: project.kind, stack: project.stack, license: project.license, git: project.git,
    level: project.level, adopted: !project.dropped,
  };
  if (i >= 0) idx.projects[i] = { ...idx.projects[i], ...entry };
  else idx.projects.push(entry);
  idx.count = idx.projects.length;
  idx.generatedAt = nowIso();
  writeJson(p, idx);
}

/* ---------------------------------------------------------------- init */

function cmdInit(parsed, root) {
  const t0 = Date.now();
  const prev = readJson(path.join(centralDir(root), 'index.json'));
  const idx = scanRoot(root);
  // adopt 后的画像优先：不要让扫描 slug 覆盖 --id（如 NyxViz → nyxviz vs nyx-viz）
  for (const entry of idx.projects || []) {
    const pf = projectFile(entry.root);
    if (!exists(pf)) continue;
    const adopted = readJson(pf);
    if (!adopted || adopted.dropped) continue;
    entry.id = adopted.id || entry.id;
    entry.name = adopted.name || entry.name;
    entry.level = adopted.level || entry.level;
    entry.license = adopted.license || entry.license;
    entry.kind = adopted.kind || entry.kind;
    entry.evals = adopted.evals || entry.evals;
    entry.budgets = adopted.budgets || entry.budgets;
    entry.identity = adopted.identity || entry.identity;
    entry.entry = adopted.entry || entry.entry;
    entry.adopted = true;
  }
  // 浅扫描看不到的嵌套 adopt（如 examples/demo-site、murmur/app）要从旧 index 保留
  const seen = new Set((idx.projects || []).map((p) => path.resolve(p.root)));
  for (const old of prev?.projects || []) {
    if (!old?.root) continue;
    const abs = path.resolve(old.root);
    if (seen.has(abs)) continue;
    if (!exists(projectFile(old.root))) continue;
    const adopted = readJson(projectFile(old.root));
    if (!adopted || adopted.dropped) continue;
    idx.projects.push({
      ...old,
      id: adopted.id || old.id,
      name: adopted.name || old.name,
      level: adopted.level || old.level,
      license: adopted.license || old.license,
      kind: adopted.kind || old.kind,
      evals: adopted.evals || old.evals,
      budgets: adopted.budgets || old.budgets,
      identity: adopted.identity || old.identity,
      entry: adopted.entry || old.entry,
      adopted: true,
      root: adopted.root || old.root,
    });
    seen.add(abs);
  }
  idx.count = idx.projects.length;
  idx.generatedAt = nowIso();
  writeJson(path.join(centralDir(root), 'index.json'), idx);

  const rows = idx.projects.map((p) => [
    p.level, p.id, p.kind, p.license, p.git ? 'git' : '-',
    fmtBytes(p.topBytes || 0), (p.evidence?.auditScripts?.length || 0) + (p.evidence?.testFiles?.length || 0) || '-',
  ]);
  const md = [
    `# 扫描报告 — ${idx.root}`,
    '',
    `生成于 ${idx.generatedAt}，共 ${idx.count} 个目录。**level 是只读推断，adopt 后必须用 \`selfgraft doctor\` 复核。**`,
    '',
    table(['level', 'id', 'kind', 'license', 'git', '顶部体积', '评价证据'], rows),
    '',
    '## level 含义',
    '- L0 读不了 / 跑不起来：只能当灵感',
    '- L1 能跑 / 能构建，但没有机械评价：只能做「补评价」类改动',
    '- L2 有机械评价：可进自动循环',
    '- L3 有 baseline + 预算：可做退化检测与接受',
    '',
    '## 下一步',
    '```',
    'selfgraft adopt <目录>        # 建 .selfgraft，拉入评价模板',
    'selfgraft doctor <id>         # 复核 level，跑一遍评价',
    '```',
  ].join('\n');
  writeText(path.join(centralDir(root), 'scan.md'), md);

  if (parsed.flags.json) {
    console.log(JSON.stringify(idx, null, 2));
  } else {
    console.log(`${C.bold}扫描 ${idx.root}：${idx.count} 个目录${C.reset}   (${Date.now() - t0} ms)`);
    console.log(table(['level', 'id', 'kind', 'license', 'git', '顶部体积', '证据'], rows));
    console.log(`\n${C.dim}写入 ${rel(path.join(centralDir(root), 'index.json'), root)} 与 scan.md${C.reset}`);
    const l2 = idx.projects.filter((p) => p.level === 'L2' || p.level === 'L3').length;
    console.log(`${C.dim}可进循环（L2+）的只有 ${l2} / ${idx.count} 个——其余要先补评价，不是先改代码。${C.reset}`);
  }
  auditRun(root, 'init', { count: idx.count });
  return 0;
}

/* ---------------------------------------------------------------- adopt */

function evalTemplatesFor(project) {
  switch (project.kind) {
    case 'single-file-static':
    case 'static-site':
      return ['budget.mjs', 'html-static.mjs'];
    case 'web-vite':
    case 'electron':
    case 'node':
      return project.test ? ['budget.mjs', 'build.mjs', 'suite.mjs'] : ['budget.mjs', 'build.mjs'];
    case 'flutter':
    case 'android':
    case 'python':
      return project.test ? ['suite.mjs'] : [];
    default:
      return [];
  }
}

function renderTemplate(name, vars) {
  let s = readText(path.join(TEMPLATES, name));
  for (const [k, v] of Object.entries(vars)) s = s.split(`{{${k}}}`).join(String(v));
  return s;
}

function cmdAdopt(parsed, root) {
  const dir = path.resolve(parsed.pos[0] || parsed.opts.dir || '');
  if (!dir || !isDir(dir)) die(`adopt 需要一个存在的目录：${parsed.pos[0] || '<空>'}`);
  const scan = scanProject(dir);
  const project = newProjectFromScan(scan, { id: parsed.opts.id, license: parsed.opts.license });

  const errs = validateSchema(projectSchema(), project);
  if (errs.length) die(`推导出的项目画像不合法：\n  ${errs.join('\n  ')}`);

  // 多入口目录必须点名，否则评价会量错页面。画像只存相对 entry（可移植），运行时再 resolve。
  if (parsed.opts.target) {
    const t = path.resolve(dir, parsed.opts.target);
    if (!exists(t)) die(`--target 指向的文件不存在：${t}`);
    project.entry = path.relative(dir, t).replace(/\\/g, '/');
    delete project.target;
  } else if (project.kind === 'static-site' && (scan.htmlCandidates || []).length > 1) {
    const best = scan.htmlCandidates
      .map((n) => ({ n, size: fs.statSync(path.join(dir, n)).size }))
      .sort((a, b) => b.size - a.size)[0];
    project.entry = best.n;
    delete project.target;
    console.log(`${C.yellow}! 目录里有 ${scan.htmlCandidates.length} 个入口，默认取最大的 ${best.n}；要换用 --target <文件>${C.reset}`);
  } else if (project.entry || project.target) {
    // scan 可能给了绝对 target：折成 entry，丢掉绝对路径
    if (project.target && path.isAbsolute(project.target)) {
      project.entry = path.relative(dir, project.target).replace(/\\/g, '/') || project.entry;
      delete project.target;
    }
  }

  const pf = projectFile(dir);
  if (exists(pf) && !parsed.flags.force) die(`已经 adopt 过了（${pf}）；要重建加 --force`);
  const resolvedEntry = resolveTarget(project, dir);
  if (project.kind === 'single-file-static' || project.kind === 'static-site') {
    const bytes = resolvedEntry && exists(resolvedEntry) ? fs.statSync(resolvedEntry).size : 0;
    project.budgets = { bytes: Math.max(8 * 1024, Math.ceil((bytes * 1.15) / 1024) * 1024), deps: 0 };
  } else if (parsed.flags['size-budget']) {
    // 非静态：按目录 walk（跳过 node_modules 等）量体积，写入硬闸，15% 余量
    const bytes = dirSize(dir);
    project.budgets = {
      ...(project.budgets || {}),
      bytes: Math.max(64 * 1024, Math.ceil((bytes * 1.15) / 1024) * 1024),
    };
  }

  ensureDir(sl(dir));
  ensureDir(sl(dir, 'evals'));

  const copied = [];
  for (const t of evalTemplatesFor(project)) {
    const dst = path.join(evalsDir(dir), t);
    if (!exists(dst)) fs.copyFileSync(path.join(TEMPLATES, 'evals', t), dst);
    copied.push(t);
  }
  project.evals = copied;

  const identity = path.join(dir, 'identity.md');
  if (!exists(identity)) {
    writeText(identity, renderTemplate('identity.md', {
      NAME: project.name, ID: project.id, KIND: project.kind, ROOT: project.root, LEVEL: project.level,
    }));
  }
  project.identity = 'identity.md';

  let gitNote = project.git ? '已有 git' : '无 git';
  if (!project.git && parsed.flags['init-git']) {
    const g0 = run('git init', { cwd: dir, timeout: 30000 });
    if (g0.code !== 0) {
      gitNote = `git init 失败：${(g0.stderr || g0.stdout).trim().split('\n').slice(-1)[0]}`;
    } else {
      run('git add .selfgraft identity.md', { cwd: dir, timeout: 30000 });
      const g1 = run('git -c user.name=selfgraft -c user.email=selfgraft@local commit -m "chore(selfgraft): adopt" --no-gpg-sign', { cwd: dir, timeout: 60000 });
      project.git = true;
      gitNote = g1.code === 0
        ? '新 git 仓库（只提交了 .selfgraft 与 identity.md）'
        : `git 已初始化，提交失败：${(g1.stderr || '').trim().split('\n').slice(-1)[0]}`;
    }
  }

  saveProject(project);
  upsertIndex(root, project);

  console.log(`${C.green}✓ adopt ${project.name}${C.reset} → ${rel(sl(dir), dir)}`);
  console.log(table(['字段', '值'], [
    ['id', project.id],
    ['kind', project.kind],
    ['stack', project.stack.join(', ')],
    ['license', project.license],
    ['level（推断）', project.level],
    ['评价脚本', copied.join(', ') || '（无可复制模板，需手写 evals/*.mjs）'],
    ['budgets', JSON.stringify(project.budgets)],
    ['git', gitNote],
    ['identity', 'identity.md'],
  ]));
  if (project.license === 'unknown') {
    console.log(`\n${C.yellow}! license 未知。若这是你的自有项目，执行：selfgraft adopt --force --license own（或直接改 project.json）${C.reset}`);
  }
  console.log(`\n${C.dim}下一步：selfgraft doctor ${project.id}${C.reset}`);
  auditRun(root, 'adopt', { id: project.id, dir });
  return 0;
}

/* ---------------------------------------------------------------- 评价 */

function computeLevel(project, { build, result }, dir) {
  const hasEvals = result.evaluatorCount > 0 && result.envErrors < result.evaluatorCount;
  const hasBaseline = exists(baselinePath(dir));
  if (hasEvals && result.pass && hasBaseline) return 'L3';
  if (hasEvals) return 'L2';
  if (build && build.code === 0) return 'L1';
  if (project.kind === 'single-file-static' || project.kind === 'static-site') return 'L1';
  return 'L0';
}

function printEval(result, cmp) {
  const mark = (v) => v === 'pass' ? `${C.green}pass${C.reset}` : v === 'env' ? `${C.yellow}env ${C.reset}` : `${C.red}${v}${C.reset}`;
  const rows = result.results.map((r) => [
    mark(r.verdict), r.evaluator, `${r.ms} ms`, r.gates.filter((g) => g.pass !== false).length + '/' + r.gates.length,
    r.error ? r.error.split('\n').slice(-1)[0].slice(0, 60) : '',
  ]);
  if (rows.length) console.log(table(['', '评价', '耗时', 'gate', '错误'], rows));
  else console.log(`${C.yellow}没有评价脚本——这个项目现在不可测，别急着改。${C.reset}`);

  const gs = result.gates;
  if (gs.length) {
    console.log('');
    console.log(table(['gate', '评价', '结果', '说明'], gs.map((g) => [
      g.name || '?', g.evaluator || '', g.pass === false ? `${C.red}FAIL${C.reset}` : `${C.green}OK${C.reset}`, g.detail || g.note || '',
    ])));
  }

  const m = Object.entries(result.metrics || {});
  if (m.length) {
    const deltas = new Map((cmp?.rows || []).map((r) => [r.metric, r]));
    console.log('');
    console.log(table(['metric', '值', 'baseline', 'Δ'], m.map(([k, v]) => {
      const d = deltas.get(k);
      const dv = d && d.delta !== null ? `${d.delta > 0 ? '+' : ''}${Math.round(d.delta * 1000) / 1000}` : '-';
      const pct = d && d.pct !== null && Number.isFinite(d.pct) ? ` (${d.pct > 0 ? '+' : ''}${d.pct.toFixed(1)}%)` : '';
      return [k, String(v), d ? String(d.baseline) : '-', dv + pct];
    })));
    if (!cmp?.available) console.log(`${C.dim}（还没有 baseline：先跑通一轮再 selfgraft eval <id> --save-baseline）${C.reset}`);
  }
}

function cmdEval(parsed, root) {
  const ref = parsed.pos[0] || parsed.opts.project;
  const { project, dir } = mustResolve(ref, root);
  try {
    return withProjectLock(dir, () => {
      const outDir = path.join(centralDir(root), 'runs', project.id, stamp());
      const view = { ...project, root: dir };
      const result = runAll(view, dir, outDir);
      writeJson(path.join(outDir, 'result.json'), result);

      const baseline = readJson(baselinePath(dir));
      const cmp = compareBaseline(result, baseline);

      if (parsed.flags['save-baseline']) {
        const bl = {
          schema: 1, at: result.at, round: baseline?.round ?? 0, level: project.level,
          metrics: result.metrics,
          gates: Object.fromEntries(result.gates.map((g) => [g.name || g.evaluator, g.pass !== false])),
        };
        writeJson(baselinePath(dir), bl);
        console.log(`${C.green}✓ baseline 已更新${C.reset} → ${rel(baselinePath(dir), dir)}`);
      }

      if (parsed.flags.json) console.log(JSON.stringify(result, null, 2));
      else {
        console.log(`${C.bold}${project.name}${C.reset} ${C.dim}(${project.id}, level ${project.level})${C.reset}`);
        console.log(`${C.dim}结果目录 ${rel(outDir, root)}${C.reset}\n`);
        printEval(result, cmp);
        console.log('');
        if (result.pass) console.log(`${C.green}✓ 全部通过${C.reset}`);
        else if (result.envErrors && result.envErrors === result.evaluatorCount) console.log(`${C.yellow}⚠ 全是环境错误，项目质量未知${C.reset}`);
        else console.log(`${C.red}✗ 未通过${C.reset}`);
      }
      auditRun(root, 'eval', { id: project.id, pass: result.pass, envErrors: result.envErrors, out: rel(outDir, root) });
      if (result.evaluatorCount === 0) return 0;
      if (result.envErrors === result.evaluatorCount) return 2;
      return result.pass ? 0 : 1;
    }, { cmd: 'eval' });
  } catch (e) {
    die(e.message);
  }
}

function cmdDoctor(parsed, root) {
  const ref = parsed.pos[0] || parsed.opts.project;
  const { project, dir } = mustResolve(ref, root);
  try {
    return withProjectLock(dir, () => {
      let build = null;
      if (project.build && parsed.flags['with-build'] && !parsed.flags['skip-build']) {
        process.stdout.write(`${C.dim}build: ${project.build} … ${C.reset} `);
        const r = run(project.build, { cwd: dir, timeout: 600000 });
        build = { cmd: project.build, code: r.code, ms: r.ms, timedOut: r.timedOut, tail: (r.stderr || r.stdout).trim().split(/\r?\n/).slice(-6).join('\n') };
        console.log(r.code === 0 ? `${C.green}ok${C.reset} ${r.ms} ms` : `${C.red}失败 (${r.code})${C.reset}${r.timedOut ? ' 超时' : ''}`);
        if (build.tail) console.log(`${C.dim}${build.tail}${C.reset}`);
      } else if (project.build) {
        // 构建会写产物，有的还起 watch 进程不退（electron 插件典型）——默认不跑，要看构建健康请显式 --with-build
        console.log(`${C.dim}build 跳过（${project.build} 会写产物；要跑加 --with-build）${C.reset}`);
      }

      const outDir = path.join(centralDir(root), 'runs', project.id, `doctor-${stamp()}`);
      const result = runAll({ ...project, root: dir }, dir, outDir);
      const level = computeLevel(project, { build, result }, dir);
      const before = project.level;
      project.level = level;
      project.levelReason = result.evaluatorCount === 0
        ? '无可运行的评价脚本'
        : result.pass ? '评价全通过' : '评价存在失败项';
      saveProject(project);
      upsertIndex(root, project);

      const report = { schema: 1, at: nowIso(), id: project.id, level, levelBefore: before, build, result };
      writeJson(sl(dir, 'doctor.json'), report);

      console.log(`\n${C.bold}doctor ${project.name}${C.reset}: level ${before} → ${C.green}${level}${C.reset}  ${C.dim}(${project.levelReason})${C.reset}`);
      printEval(result, compareBaseline(result, readJson(baselinePath(dir))));
      console.log(`\n${C.dim}报告 ${rel(sl(dir, 'doctor.json'), dir)}；运行产物 ${rel(outDir, root)}${C.reset}`);
      auditRun(root, 'doctor', { id: project.id, level, before });
      return result.evaluatorCount === 0 ? 0 : (result.pass ? 0 : 1);
    }, { cmd: 'doctor' });
  } catch (e) {
    die(e.message);
  }
}

/* ---------------------------------------------------------------- 轮次 */

function cmdRound(parsed, root) {
  const sub = parsed.pos[0];
  if (sub !== 'new') die(`round 只支持 new：selfgraft round new --host <id> --card <卡片文件> [--hypothesis "…"]`);
  const hostRef = parsed.opts.host;
  if (!hostRef) die('缺少 --host <项目 id 或目录>');
  const { project } = mustResolve(hostRef, root);

  let cardId = parsed.opts.card || null;
  let op = parsed.opts.op || null;
  if (cardId) {
    // --card 既接受文件路径，也接受卡片 id（去 cards/ 里找），否则 op 会丢，graft 就装不上
    const file = exists(cardId) ? cardId : path.join(HOME, 'cards', `${cardId}.md`);
    if (exists(file)) {
      const { card } = loadCard(file);
      cardId = card.id;
      op = op || card.op;
    } else if (!exists(cardId)) {
      die(`找不到卡片：${cardId}（既不是文件，也不在 ${path.join(HOME, 'cards')} 里）`);
    }
  }
  if (!cardId) die('缺少 --card <卡片文件 或 id>');

  const round = createRound(root, {
    host: project.id,
    donor: parsed.opts.donor || null,
    card: cardId,
    op,
    hypothesis: parsed.opts.hypothesis || '',
  });
  const dir = roundDir(root, round.round);
  console.log(`${C.green}✓ round ${round.round}${C.reset} → ${rel(dir, root)}`);
  console.log(`${C.dim}brief: ${rel(path.join(dir, 'brief.md'), root)}${C.reset}`);
  console.log(`\n${C.dim}接下来：在工作树里只做这一张卡 → selfgraft judge --round ${round.round}${C.reset}`);
  auditRun(root, 'round.new', { round: round.round, host: project.id, card: cardId });
  return 0;
}

/* 退出循环：只打标记，不删文件。项目可能被用户废弃，但历史轮次与教训要留下来。 */
function cmdDrop(parsed, root) {
  const ref = parsed.pos[0];
  if (!ref) die('drop 需要项目 id 或目录');
  const { project, dir } = mustResolve(ref, root);
  if (project.dropped && !parsed.flags.force) {
    die(`${project.id} 已经在循环外了（dropped）；确实要再执行加 --force`);
  }
  const open = listRounds(root).filter((r) =>
    r.host === project.id && ['draft', 'grafted', 'evaluated'].includes(r.status));

  project.dropped = true;
  project.droppedAt = nowIso();
  if (parsed.opts.reason) project.dropReason = parsed.opts.reason;
  saveProject(project);
  upsertIndex(root, project);
  auditRun(root, 'drop', {
    project: project.id, reason: parsed.opts.reason || null, openRounds: open.map((r) => r.round),
  });

  console.log(`${C.yellow}已退出循环：${project.id}${C.reset}`);
  console.log(`  ${C.dim}项目文件一个没动，只写了 .selfgraft/project.json 的 dropped 标记。要恢复就删掉这个字段。${C.reset}`);
  if (open.length) {
    console.log(`  ${C.dim}还有 ${open.length} 个未了结的轮次：${open.map((r) => `#${r.round}(${r.status})`).join(', ')}`)
    console.log(`  建议收尾：selfgraft decide <N> abandon --note "项目作废"${C.reset}`);
  }
  return 0;
}

/* 「装上评价器」是唯一可以自动完成的一类移植：只往项目里加文件，不碰产品代码。 */
const AUTOGRAFT = {
  'op.regression-harness': ['layout-collision.mjs'],
  'op.type-contract': ['typecheck.mjs'],
};

function cmdGraft(parsed, root) {
  const n = Number(parsed.opts.round || parsed.pos[0]);
  if (!Number.isInteger(n) || n <= 0) die('缺少 --round <编号>');
  const round = readRound(root, n);
  if (round.status !== 'draft') {
    die(`round ${n} 当前状态是 ${round.status}，只有 draft 可以 graft`);
  }

  const { project, dir } = mustResolve(round.host, root);
  let op = parsed.opts.op || round.op || null;
  let cardMeta = null;
  if (round.card) {
    const f = path.join(HOME, 'cards', `${round.card}.md`);
    if (exists(f)) {
      cardMeta = loadCard(f).card;
      if (!op) op = cardMeta.op || null;
    }
  }
  // 卡片可声明 install: ["suite.mjs"]；否则回落到算子默认模板表
  const plan = Array.isArray(cardMeta?.install) && cardMeta.install.length
    ? cardMeta.install
    : AUTOGRAFT[op];

  // 给了 --worktree 就是在宣告「这一轮要动产品代码」：改造模式优先于装评价器。
  // 否则像 round 003 这种「同一个 op 第二次施加、评价器已装好」的轮次会被误判成重复安装。
  const wt = parsed.opts.worktree ? path.resolve(parsed.opts.worktree) : null;

  if (wt) {
    if (!isDir(wt)) die(`工作树不存在：${wt}`);
    let diff = [];
    try {
      diff = worktreeChanges(wt).map((e) => ({
        kind: e.kind, rel: e.rel, from: e.from || undefined,
      }));
    } catch (e) {
      console.log(`${C.yellow}! 读不到工作树 diff：${e.message}${C.reset}`);
    }
    round.status = 'grafted';
    round.worktree = wt;
    round.graft = {
      at: nowIso(),
      op,
      mode: 'worktree',
      worktree: wt,
      files: diff.map((d) => d.rel),
      diff,
      diffCount: diff.length,
    };
    saveRound(root, round);
    console.log(`${C.green}✓ round ${n} → grafted${C.reset}（工作树 ${rel(wt, root)}）`);
    if (diff.length) {
      console.log(table(['改动', '路径'], diff.slice(0, 40).map((d) => [d.kind, d.rel])));
      if (diff.length > 40) console.log(`  ${C.dim}… 另有 ${diff.length - 40} 条${C.reset}`);
    } else {
      console.log(`${C.dim}工作树相对快照暂无改动（先改再 graft，或 judge 时会再采一次）${C.reset}`);
    }
    console.log(`${C.dim}下一步：selfgraft judge --round ${n} --worktree ${rel(wt, root)}${C.reset}`);
    auditRun(root, 'graft', { round: n, op, mode: 'worktree', diffCount: diff.length });
    return 0;
  }

  if (!plan) {
    die(`算子 ${op || '（未指定）'} 需要人工改造，不能自动 graft。\n` +
        `  做法：准备一个工作树 → 里面实现这一张卡 → selfgraft judge --round ${n} --worktree <工作树> → decide\n` +
        `  目前能自动装的只有：${Object.keys(AUTOGRAFT).join(', ')}`);
  }

  ensureDir(evalsDir(dir));
  const installed = [];
  const skipped = [];
  for (const t of plan) {
    const src = path.join(TEMPLATES, 'evals', t);
    if (!exists(src)) die(`模板缺失：${src}`);
    const dst = path.join(evalsDir(dir), t);
    if (exists(dst) && !parsed.flags.force) { skipped.push(t); continue; }
    fs.copyFileSync(src, dst);
    installed.push(t);
  }
  if (installed.length === 0 && skipped.length) {
    die(`评价器已存在（${skipped.join(', ')}）；要覆盖加 --force`);
  }

  project.evals = Array.from(new Set([...(project.evals || []), ...installed]));
  const before = project.level;
  if (project.level === 'L0' || project.level === 'L1') {
    project.level = 'L2';
    project.levelReason = `已装入评价器（${op}），待 doctor 复核`;
  }
  saveProject(project);
  upsertIndex(root, project);

  round.status = 'grafted';
  round.graft = {
    at: nowIso(),
    op,
    mode: 'evaluator',
    evaluator: installed,
    files: installed.map((t) => rel(path.join(evalsDir(dir), t), dir)),
  };
  saveRound(root, round);

  console.log(`${C.green}✓ round ${n} → grafted${C.reset}  ${project.id} ← ${op}`);
  console.log(table(['字段', '值'], [
    ['装入评价器', installed.join(', ')],
    ['已存在（跳过）', skipped.join(', ') || '-'],
    ['level', `${before} → ${project.level}（推断，待 doctor 复核）`],
    ['改动文件', round.graft.files.join(', ')],
  ]));
  console.log(`\n${C.dim}下一步：selfgraft judge --round ${n}${C.reset}`);
  auditRun(root, 'graft', { round: n, op, mode: 'evaluator', installed });
  return 0;
}

function cmdJudge(parsed, root) {
  const n = Number(parsed.opts.round || parsed.pos[0]);
  if (!Number.isInteger(n) || n <= 0) die('缺少 --round <编号>');
  const round = readRound(root, n);
  const { project, dir } = mustResolve(round.host, root);

  const worktree = parsed.opts.worktree ? path.resolve(parsed.opts.worktree) : null;
  if (worktree && !isDir(worktree)) die(`工作树不存在：${worktree}`);
  if (!worktree) {
    console.log(`${C.yellow}${t('judgeNoWorktree')}${C.reset}`);
  }

  try {
    return withProjectLock(dir, () => {
      const view = {
        ...project,
        root: worktree || dir,
        target: resolveTarget(project, worktree || dir),
      };
      const outDir = path.join(roundDir(root, n), 'eval');
      // SELFGRAFT_PROJECT 必须跟着工作树走：否则评价器量的是主目录（未改造），
      // 工作树里改得再对也判不过——P12。但评价脚本仍从项目主目录发现（工作树里没有 .selfgraft）。
      const result = runAll(view, worktree || dir, outDir, { evalSourceDir: dir });
      const cmp = compareBaseline(result, readJson(baselinePath(dir)));

      // 改造轮次在 judge 时再采一次 diff：允许「先 graft 占位、后改代码」的顺序
      if (worktree) {
        try {
          const diff = worktreeChanges(worktree).map((e) => ({
            kind: e.kind, rel: e.rel, from: e.from || undefined,
          }));
          round.graft = {
            ...(round.graft || {}),
            worktree,
            mode: round.graft?.mode || 'worktree',
            files: diff.map((d) => d.rel),
            diff,
            diffCount: diff.length,
            diffAt: nowIso(),
          };
        } catch (e) {
          console.log(`${C.yellow}! judge 采 diff 失败：${e.message}${C.reset}`);
        }
      }

      const record = { ...result, round: n, worktree, inPlace: !worktree, compare: cmp };
      writeJson(path.join(roundDir(root, n), 'result.json'), record);

      round.status = 'evaluated';
      round.result = {
        pass: result.pass,
        conclusive: result.conclusive,
        envErrors: result.envErrors,
        gates: result.gates.map((g) => ({ name: g.name, pass: g.pass !== false })),
        metrics: result.metrics,
        at: result.at,
        inPlace: !worktree,
        artifacts: result.artifacts.length,
      };
      saveRound(root, round);

      console.log(`${C.bold}judge round ${n}${C.reset}  ${project.name} ← ${round.card}${C.dim}${worktree ? ' @ ' + rel(worktree, root) : ' (in-place)'}${C.reset}\n`);
      printEval(result, cmp);
      console.log('');
      const ok = result.pass && result.conclusive;
      if (!result.conclusive) {
        console.log(`${C.yellow}${t('judgeInconclusive', result.envErrors)}${C.reset}`);
      } else if (result.pass) {
        console.log(`${C.green}${t('judgePass', n)}${C.reset}`);
      } else {
        console.log(`${C.red}${t('judgeFail', n)}${C.reset}`);
      }
      auditRun(root, 'judge', { round: n, pass: ok, envErrors: result.envErrors, inPlace: !worktree });
      return result.evaluatorCount === 0 ? 2 : (ok ? 0 : 1);
    }, { cmd: 'judge' });
  } catch (e) {
    die(e.message);
  }
}

function cmdDecide(parsed, root) {
  const n = Number(parsed.pos[0] || parsed.opts.round);
  const verdict = String(parsed.pos[1] || parsed.opts.verdict || '').toLowerCase();
  if (!Number.isInteger(n) || n <= 0) die('缺少轮次编号：selfgraft decide <N> keep|revert|abandon');
  if (!['keep', 'revert', 'abandon'].includes(verdict)) die('裁决只能是 keep / revert / abandon');

  const round = readRound(root, n);
  const note = parsed.opts.note || '';

  // draft / grafted 允许直接 abandon（误开的轮次不必先 judge）
  if (round.status === 'draft' || round.status === 'grafted') {
    if (verdict !== 'abandon') {
      die(`round ${n} 还是 ${round.status}，只能 abandon；要 keep/revert 请先 judge 到 evaluated`);
    }
    const fromStatus = round.status;
    round.status = 'abandoned';
    round.decision = { verdict: 'abandon', note, at: nowIso(), fromStatus };
    saveRound(root, round);
    const line = `round ${String(n).padStart(3, '0')} · ${round.card || '-'} → ${round.host} · abandon${note ? ` · ${note}` : ''}`;
    appendDecision(root, line);
    appendLesson(root, line);
    writeText(path.join(roundDir(root, n), 'decision.md'), [
      `# Round ${n} — abandon`,
      '',
      `- 卡片：${round.card || '-'}`,
      `- 宿主：${round.host}`,
      `- 供体：${round.donor || '-'}`,
      `- 假设：${round.hypothesis || '-'}`,
      `- 裁决：**abandon**（自 ${fromStatus}，未 evaluate）`,
      `- 理由：${note || '（没写）'}`,
      `- 时间：${nowIso()}`,
      '',
    ].join('\n'));
    console.log(`${C.green}✓ round ${n} → abandoned${C.reset}  ${C.dim}（未评价，自 ${fromStatus}）${C.reset}`);
    console.log(`${C.dim}教训与裁决已写入 .selfgraft/lessons.md / decisions.md${C.reset}`);
    auditRun(root, 'decide', { round: n, verdict: 'abandon', note, fromStatus });
    return 0;
  }

  if (round.status !== 'evaluated') {
    die(`round ${n} 当前状态是 ${round.status}，只有 evaluated 才能裁决（draft/grafted 仅可 abandon）`);
  }

  const { project, dir } = mustResolve(round.host, root);
  const result = readJson(path.join(roundDir(root, n), 'result.json'));
  if (!result) die(`round ${n} 没有 result.json，先跑 judge`);
  if (verdict === 'keep' && !result.pass) die(`round ${n} 评价没通过，不能 keep；要记教训请用 revert`);
  if (verdict === 'keep' && result.conclusive === false) {
    die(`round ${n} 有 ${result.envErrors} 个评价器环境错误，结论不可用，不能 keep；修好环境再 judge 一次`);
  }
  if (verdict === 'keep' && result.inPlace) {
    console.log(`${C.yellow}! 这一轮是 in-place 评价，没有独立工作树：baseline 会更新，但你无法用 git 回滚${C.reset}`);
  }

  if (verdict === 'keep') {
    const bl = {
      schema: 1,
      at: nowIso(),
      round: n,
      level: project.level,
      metrics: result.metrics,
      gates: Object.fromEntries((result.gates || []).map((g) => [g.name || g.evaluator, g.pass !== false])),
    };
    writeJson(baselinePath(dir), bl);
    round.status = 'accepted';
    project.level = 'L3';
    project.lastKeptRound = n;
    saveProject(project);
    upsertIndex(root, project);
  } else if (verdict === 'revert') {
    round.status = 'rejected';
  } else {
    round.status = 'abandoned';
  }
  round.decision = { verdict, note, at: nowIso() };
  saveRound(root, round);

  const line = `round ${String(n).padStart(3, '0')} · ${round.card || '-'} → ${round.host} · ${verdict}${note ? ` · ${note}` : ''}`;
  appendDecision(root, line);
  appendLesson(root, line);

  const md = [
    `# Round ${n} — ${verdict}`,
    '',
    `- 卡片：${round.card || '-'}`,
    `- 宿主：${round.host}`,
    `- 供体：${round.donor || '-'}`,
    `- 假设：${round.hypothesis || '-'}`,
    `- 裁决：**${verdict}**`,
    `- 理由：${note || '（没写）'}`,
    `- 时间：${nowIso()}`,
    '',
    '## 指标',
    '',
    '```json',
    JSON.stringify(result.metrics, null, 2),
    '```',
    '',
  ].join('\n');
  writeText(path.join(roundDir(root, n), 'decision.md'), md);

  console.log(`${C.green}✓ round ${n} → ${round.status}${C.reset}`);
  console.log(`${C.dim}教训与裁决已写入 .selfgraft/lessons.md / decisions.md${C.reset}`);
  auditRun(root, 'decide', { round: n, verdict, note });
  return 0;
}

/* ---------------------------------------------------------------- resume */

/**
 * 闭环的最后一步：把 accepted 轮次的工作树改动合回项目。
 * 不信任旧结论：合完在项目目录上重跑评价器，闸门过不去就整体还原。
 */
/** 从 resume 记录 + 备份目录重建 restoreBackup 所需的 manifest */
function manifestFromResume(resume, backupDirAbs) {
  if (Array.isArray(resume.manifest) && resume.manifest.length) return resume.manifest;
  const out = [];
  const seen = new Set();
  for (const rel of resume.applied || []) {
    if (seen.has(rel)) continue;
    seen.add(rel);
    out.push({ rel, existed: exists(path.join(backupDirAbs, rel)) });
  }
  for (const rel of resume.deleted || []) {
    if (seen.has(rel)) continue;
    seen.add(rel);
    out.push({ rel, existed: true });
  }
  return out;
}

function cmdResume(parsed, root) {
  const n = Number(parsed.pos[0] || parsed.opts.round);
  if (!Number.isInteger(n) || n <= 0) {
    die('用法：selfgraft resume <轮次> [--from <工作树>] [--dry-run] [--keep-worktree]\n       selfgraft resume <轮次> --undo');
  }
  const round = readRound(root, n);

  // —— undo：按备份把合回去的改动撤掉 ——
  if (parsed.flags.undo) {
    if (!round.resume || !round.resume.at) die(`round ${n} 还没有 resume 过，没什么可 undo`);
    if (round.resume.undone) die(`round ${n} 已经 undo 过（${round.resume.undone.at}）`);
    const { project, dir } = mustResolve(round.host, root);
    const backupRel = round.resume.backup;
    if (!backupRel) die(`round ${n} 的 resume 记录里没有 backup 路径`);
    const backupDir = path.resolve(root, backupRel);
    if (!isDir(backupDir)) die(`找不到备份目录：${backupDir}`);
    const manifest = manifestFromResume(round.resume, backupDir);
    if (!manifest.length) die(`round ${n} 没有可还原的清单（applied/deleted/manifest 皆空）`);

    if (parsed.flags['dry-run']) {
      console.log(`${C.bold}resume --undo round ${n}${C.reset}  ${C.dim}（dry-run）${C.reset}`);
      console.log(table(['动作', '路径'], manifest.map((m) => [
        m.existed ? '还原备份' : '删除（当时新建）',
        m.rel,
      ])));
      return 0;
    }

    restoreBackup(dir, backupDir, manifest);
    if (round.resume.baselineBefore) {
      writeJson(baselinePath(dir), round.resume.baselineBefore);
    }
    round.resume.undone = {
      at: nowIso(),
      restored: manifest.filter((m) => m.existed).map((m) => m.rel),
      removed: manifest.filter((m) => !m.existed).map((m) => m.rel),
    };
    round.resume.verified = false;
    saveRound(root, round);
    appendLesson(root, `round ${String(n).padStart(3, '0')} · resume --undo · 撤回合回 ${project.id}（${manifest.length} 项）`);
    auditRun(root, 'resume-undo', { round: n, items: manifest.length });
    console.log(`${C.green}✓ round ${n} resume 已撤回${C.reset}  ${project.id}`);
    console.log(table(['动作', '路径'], [
      ...round.resume.undone.restored.map((f) => [`${C.green}还原${C.reset}`, f]),
      ...round.resume.undone.removed.map((f) => [`${C.red}删除${C.reset}`, f]),
    ]));
    console.log(`${C.dim}轮次仍是 accepted；要重新合回需先清掉 round.resume（或新开一轮）。备份仍留在 ${backupRel}${C.reset}`);
    return 0;
  }

  if (round.status !== 'accepted') {
    die(`round ${n} 的状态是 ${round.status}；只有 accepted 的轮次可以 resume（先 decide ${n} keep）`);
  }
  if (round.resume && !round.resume.undone) {
    die(`round ${n} 已经 resume 过（${round.resume.at}），不重复合并；要撤回用 resume ${n} --undo`);
  }
  if (round.resume?.undone) {
    die(`round ${n} 已 undo 过；请新开一轮再 graft，而不是对同一份旧工作树再 resume`);
  }

  const { project, dir } = mustResolve(round.host, root);
  const result = readJson(path.join(roundDir(root, n), 'result.json'));
  if (!result) die(`round ${n} 没有 result.json，先 judge`);
  if (result.inPlace) die(`round ${n} 是 in-place 评价：改动本来就在项目目录里，没有工作树可以合并`);

  const wtRaw = parsed.opts.from || round.worktree || result.worktree;
  if (!wtRaw) die(`round ${n} 没有记录工作树；用 --from <目录> 指定`);
  const wt = path.resolve(String(wtRaw));
  if (!isDir(wt)) die(`工作树不存在：${wt}`);

  const dry = Boolean(parsed.flags['dry-run']);
  const base = path.join(centralDir(root), 'resumes', String(n).padStart(3, '0'));
  const backupDir = path.join(base, 'backup');
  const baselineBefore = readJson(baselinePath(dir));

  let merged;
  try {
    merged = mergeWorktree(dir, wt, { dryRun: dry, backupDir });
  } catch (e) { die(e.message); }
  if (!merged.applied.length && !merged.deleted.length) {
    die(`工作树没有可合并的改动：${wt}（仍与快照一致，或者改完忘了保存）`);
  }

  console.log(`${C.bold}resume round ${n}${C.reset}  ${project.name} ← ${round.card || '-'}${C.dim}${dry ? '（dry-run，不写盘）' : ''}${C.reset}\n`);
  const rows = [
    ...merged.applied.map((f) => [`${C.green}写入${C.reset}`, f]),
    ...merged.deleted.map((f) => [`${C.red}删除${C.reset}`, f]),
    ...merged.skipped.map((f) => [`${C.dim}跳过${C.reset}`, f]),
  ];
  console.log(table(['动作', '文件'], rows.length ? rows : [['-', '（没有）']]));

  if (dry) {
    console.log(`\n${C.dim}dry-run 结束：没有写入任何文件。去掉 --dry-run 才是真合并。${C.reset}`);
    return 0;
  }

  // 复核：工作树里的结论是上一轮的证据，不是这一轮的保证——在项目目录上重跑一遍闸门。
  const view = { ...project, root: dir, target: resolveTarget(project, dir) };
  console.log(`\n${C.dim}复核：在项目目录上重跑评价器（闸门要能重复通过，才算真的合回去了）…${C.reset}`);
  const verify = runAll(view, dir, path.join(base, 'eval'), { evalSourceDir: dir });
  printEval(verify, compareBaseline(verify, baselineBefore));

  const wasPassing = new Set((result.gates || []).filter((g) => g.pass !== false).map((g) => g.name || g.evaluator));
  const regressed = verify.gates.filter((g) => g.pass === false && wasPassing.has(g.name || g.evaluator));
  const ok = verify.pass && verify.conclusive && regressed.length === 0;
  if (!ok) {
    restoreBackup(dir, backupDir, merged.manifest);
    const why = !verify.conclusive
      ? `${verify.envErrors} 个评价器是环境错误，结论不可用`
      : regressed.length
        ? `这些闸门在看守轮次里是过的、合回来之后挂了：${regressed.map((g) => g.name || g.evaluator).join(', ')}`
        : '复核没通过';
    die(`resume 复核失败：${why}\n  项目目录已还原到 resume 之前；备份留在 ${rel(backupDir, root)}，可以自己比对`);
  }

  const bl = {
    schema: 1,
    at: nowIso(),
    round: n,
    level: project.level,
    metrics: verify.metrics,
    gates: Object.fromEntries((verify.gates || []).map((g) => [g.name || g.evaluator, g.pass !== false])),
  };
  writeJson(baselinePath(dir), bl);
  project.level = 'L3';
  project.lastKeptRound = n;
  saveProject(project);
  upsertIndex(root, project);

  round.resume = {
    at: nowIso(),
    from: wt,
    backup: rel(backupDir, root),
    applied: merged.applied,
    deleted: merged.deleted,
    skipped: merged.skipped,
    manifest: merged.manifest,
    baselineBefore: baselineBefore || null,
    verified: true,
    metrics: verify.metrics,
  };
  saveRound(root, round);
  appendLesson(root, `round ${String(n).padStart(3, '0')} · resume · ${merged.applied.length} 个文件合回 ${project.id}，复核通过`);

  if (!parsed.flags['keep-worktree']) {
    try {
      removeWorktree(dir, wt);
      console.log(`${C.dim}工作树已移除：${rel(wt, root)}（要留着加 --keep-worktree）${C.reset}`);
    } catch (e) {
      console.log(`${C.yellow}! 工作树没能自动移除（${String(e.message || e).trim().slice(0, 120)}）；手动删或加 --keep-worktree 忽略${C.reset}`);
    }
  }
  auditRun(root, 'resume', { round: n, applied: merged.applied.length, deleted: merged.deleted.length, from: wt });

  console.log(`\n${C.green}✓ round ${n} 已合回 ${project.id}：${merged.applied.length} 写 / ${merged.deleted.length} 删${C.reset}`);
  console.log(`${C.dim}baseline 已按复核结果刷新；要撤回：selfgraft resume ${n} --undo；备份在 .selfgraft/resumes/${String(n).padStart(3, '0')}/${C.reset}`);
  return 0;
}

/* ---------------------------------------------------------------- 卡片 / 算子 */

function cmdCard(parsed) {
  const sub = parsed.pos[0];
  const ops = loadOpsLib().ops || [];
  const schema = readJson(path.join(SCHEMAS, 'card.schema.json'));

  if (sub === 'validate') {
    const file = parsed.pos[1] || parsed.opts.file;
    if (!file) die('用法：selfgraft card validate <卡片文件>');
    let loaded;
    try { loaded = loadCard(file); } catch (e) { die(e.message); }
    const res = validateCard(loaded.card, { ops, schema });
    if (res.ok) {
      console.log(`${C.green}✓ 卡片合法${C.reset} ${loaded.card.id}  «${loaded.card.title}»  ${C.dim}skeleton ${res.skeletonLines} 行${C.reset}`);
      return 0;
    }
    console.error(`${C.red}✗ ${res.errors.length} 处问题${C.reset}`);
    for (const e of res.errors) console.error(`  - ${e}`);
    return 1;
  }

  if (sub === 'new') {
    const id = parsed.opts.id;
    if (!id) die('用法：selfgraft card new --id t-xxx --title "…" --donor <项目> --op op.xxx');
    if (!/^t-[a-z0-9][a-z0-9-]*$/.test(id)) die('卡片 id 必须形如 t-lower-kebab');
    const out = parsed.opts.out || path.join(HOME, 'cards', `${id}.md`);
    if (exists(out) && !parsed.flags.force) die(`已存在 ${out}`);
    const body = renderTemplate('card.md', {
      ID: id,
      TITLE: parsed.opts.title || '<一句话说清这个机制>',
      DONOR: parsed.opts.donor || '<供体项目 id>',
      DONOR_PATH: parsed.opts['donor-path'] || '',
      OP: parsed.opts.op || (ops[0]?.id || 'op.regression-harness'),
      ROUND: String(parsed.opts.round || 0),
      LICENSE: parsed.opts.license || 'unknown',
    });
    writeText(out, body);
    console.log(`${C.green}✓${C.reset} ${out}`);
    console.log(`${C.dim}填完后 selfgraft card validate ${out}${C.reset}`);
    return 0;
  }

  if (sub === 'list' || sub === undefined) {
    const dir = path.join(HOME, 'cards');
    const files = listFiles(dir, (n) => n.endsWith('.md'));
    if (!files.length) { console.log('还没有卡片。selfgraft card new --id t-… 开始吧'); return 0; }
    const rows = [];
    for (const f of files) {
      try {
        const { card } = loadCard(path.join(dir, f));
        const res = validateCard(card, { ops, schema });
        rows.push([res.ok ? `${C.green}ok${C.reset}` : `${C.red}${res.errors.length} err${C.reset}`, card.id, card.op, card.donor, card.license, card.title]);
      } catch (e) {
        rows.push([`${C.red}✗${C.reset}`, f, '', '', '', e.message.slice(0, 40)]);
      }
    }
    console.log(table(['', 'id', 'op', '供体', 'license', '标题'], rows));
    return 0;
  }
  die(`未知 card 子命令 ${sub}`);
}

function cmdOps(parsed) {
  const lib = loadOpsLib();
  const ops = lib.ops || [];
  if (parsed.flags.json) { console.log(JSON.stringify(lib, null, 2)); return 0; }
  console.log(`${C.bold}算子库${C.reset} ${C.dim}${lib.note || ''}${C.reset}\n`);
  console.log(table(['id', '名字', '层', '典型 diff', '风险'], ops.map((o) => [o.id, o.title, o.layer, o.typicalDiff, o.risk])));
  console.log(`\n${C.dim}算子决定「允许改什么形状」。新算子要新文件，别改老的。${C.reset}`);
  return 0;
}

/* ---------------------------------------------------------------- 外部供体 */

function cmdDonor(parsed, root) {
  const sub = parsed.pos[0];
  if (!sub || sub === 'list') {
    const reg = loadDonorRegistry(root);
    if (parsed.flags.json) {
      console.log(JSON.stringify(reg, null, 2));
      return 0;
    }
    if (!reg.donors.length) {
      console.log(`${C.dim}还没有外部供体。登记：selfgraft donor add --id <id> --url <git> --license mit${C.reset}`);
      return 0;
    }
    console.log(`${C.bold}外部供体${C.reset}  ${C.dim}${reg.donors.length} 个 · ${donorRegistryPath(root)}${C.reset}\n`);
    console.log(table(
      ['id', 'license', 'mode', '来源', '缓存'],
      reg.donors.map((d) => [
        d.id,
        d.license,
        d.mode,
        d.url || d.path || '-',
        d.cache?.dir || '-',
      ]),
    ));
    console.log(`\n${C.dim}产出是机制卡，不是整库拷贝。未知/GPL 系 → idea-only。无 --auto。${C.reset}`);
    return 0;
  }

  if (sub === 'add') {
    const id = parsed.opts.id;
    const url = parsed.opts.url;
    const mirrorPath = parsed.opts.path;
    const license = parsed.opts.license;
    const note = parsed.opts.note || '';
    try {
      const { entry, policy } = registerDonor(root, {
        id,
        url,
        mirrorPath,
        license,
        note,
        fetch: Boolean(parsed.flags.fetch),
        force: Boolean(parsed.flags.force),
      });
      console.log(`${C.green}✓ 已登记外部供体${C.reset} ${entry.id}`);
      console.log(table(['字段', '值'], [
        ['license', entry.license],
        ['mode', `${entry.mode}（出卡许可 → ${entry.cardLicense}）`],
        ['策略', policy.reason],
        ['url', entry.url || '-'],
        ['path', entry.path || '-'],
        ['cache', entry.cache?.dir || '-'],
      ]));
      console.log(`\n${C.dim}下一步：selfgraft donor card --donor ${entry.id} --id t-… --title "…"${C.reset}`);
      auditRun(root, 'donor.add', { id: entry.id, license: entry.license, mode: entry.mode, fetch: Boolean(parsed.flags.fetch) });
      return 0;
    } catch (e) {
      die(e.message);
    }
  }

  if (sub === 'fetch') {
    const id = parsed.pos[1] || parsed.opts.id;
    const donor = findDonor(root, id);
    if (!donor) die(`未登记供体：${id}`);
    if (!donor.url) die(`供体 ${id} 没有 url，无法 fetch`);
    try {
      const cache = shallowFetchDonor(root, id, donor.url);
      const reg = loadDonorRegistry(root);
      const i = reg.donors.findIndex((d) => d.id === id);
      reg.donors[i] = { ...reg.donors[i], cache, updatedAt: nowIso() };
      saveDonorRegistry(root, reg);
      console.log(`${C.green}✓ 已浅克隆${C.reset} ${cache.dir}  （约 ${cache.files} 个文件）`);
      auditRun(root, 'donor.fetch', { id, files: cache.files });
      return 0;
    } catch (e) {
      die(e.message);
    }
  }

  if (sub === 'show') {
    const id = parsed.pos[1] || parsed.opts.id;
    const donor = findDonor(root, id);
    if (!donor) die(`未登记供体：${id}`);
    const resolved = resolveDonorPath(root, donor);
    if (parsed.flags.json) {
      console.log(JSON.stringify({ ...donor, resolvedPath: resolved }, null, 2));
      return 0;
    }
    console.log(table(['字段', '值'], Object.entries({
      id: donor.id,
      license: donor.license,
      mode: donor.mode,
      cardLicense: donor.cardLicense,
      url: donor.url || '-',
      path: donor.path || '-',
      cache: donor.cache?.dir || '-',
      resolved: resolved ? rel(resolved, root) : '-',
      note: donor.note || '-',
      policy: donor.policyReason || '-',
    })));
    return 0;
  }

  if (sub === 'card') {
    const d = findDonor(root, parsed.opts.donor);
    if (!d) die('用法：selfgraft donor card --donor <供体id> --id t-xxx --title "…" [--op op.xxx]');
    const cid = parsed.opts.id || parsed.opts['card-id'];
    if (!cid) die('需要卡片 --id t-xxx');
    try {
      const { card, policy } = draftCardFromDonor(d, {
        id: cid,
        title: parsed.opts.title,
        op: parsed.opts.op || 'op.regression-harness',
        problem: parsed.opts.problem,
        mechanism: parsed.opts.mechanism,
        skeleton: parsed.opts.skeleton || '',
        donorMetric: parsed.opts.metric,
        round: Number(parsed.opts.round || 0),
      });
      if (parsed.flags['idea-only'] || policy.mode === 'idea-only') {
        card.license = 'idea-only';
        card.skeleton = '';
      }
      const out = parsed.opts.out || path.join(HOME, 'cards', `${card.id}.md`);
      if (exists(out) && !parsed.flags.force) die(`已存在 ${out}；覆盖加 --force`);
      writeText(out, renderCardMarkdown(card));
      const ops = loadOpsLib().ops || [];
      const schema = readJson(path.join(SCHEMAS, 'card.schema.json'));
      const res = validateCard(card, { ops, schema });
      if (!res.ok) {
        console.log(`${C.yellow}! 已写入但校验未过${C.reset} ${out}`);
        for (const e of res.errors) console.log(`  - ${e}`);
        return 1;
      }
      console.log(`${C.green}✓ 已从外部供体抽卡${C.reset} ${card.id}  «${card.title}»`);
      console.log(table(['字段', '值'], [
        ['donor', d.id],
        ['license', card.license],
        ['mode', policy.mode],
        ['op', card.op],
        ['骨架', card.skeleton?.trim() ? `${res.skeletonLines} 行` : '（空 / idea-only）'],
        ['文件', rel(out, HOME)],
      ]));
      console.log(`\n${C.dim}校验：selfgraft card validate ${out}${C.reset}`);
      auditRun(root, 'donor.card', { donor: d.id, card: card.id, license: card.license });
      return 0;
    } catch (e) {
      die(e.message);
    }
  }

  die('donor 子命令：list | add | show | fetch | card');
}

/* ---------------------------------------------------------------- 报告 / 日志 */

function cmdWorktree(parsed, root) {
  const ref = parsed.pos[0];
  if (!ref) die('用法：selfgraft worktree <项目> [--dir <路径>] [--round <N>] [--force] [--remove]');
  const { project, dir } = mustResolve(ref, root);

  if (parsed.flags.remove) {
    const target = parsed.opts.dir ? path.resolve(parsed.opts.dir) : null;
    if (!target) die('--remove 需要 --dir <工作树路径>');
    try {
      removeWorktree(dir, target);
    } catch (e) {
      die(String(e.message || e));
    }
    console.log(`${C.green}✓ 已删工作树${C.reset} ${target}`);
    auditRun(root, 'worktree', { project: project.id, dir: target, removed: true });
    return 0;
  }

  const n = parsed.opts.round ? Number(parsed.opts.round) : null;
  const target = parsed.opts.dir
    ? path.resolve(parsed.opts.dir)
    : path.join(centralDir(root), 'worktrees', `${project.id}${n ? `-r${String(n).padStart(3, '0')}` : ''}-${stamp()}`);

  let wt;
  try {
    wt = createWorktree(dir, target, { force: parsed.flags.force });
  } catch (e) {
    die(String(e.message || e));
  }
  console.log(`${C.green}✓ 工作树${C.reset} ${rel(wt.dir, root)}`);
  console.log(`  ${C.dim}快照 ${wt.sha.slice(0, 8)}（${wt.source === 'working-tree' ? '含未提交改动' : 'HEAD，工作区干净'}）；补拷 untracked ${wt.copied.length} 个；node_modules ${wt.link.linked ? '已链接' : `未链接（${wt.link.reason}）`}${C.reset}`);
  if (wt.skipped.length) {
    console.log(`  ${C.dim}跳过 ${wt.skipped.length} 个非源码文件：${wt.skipped.slice(0, 3).join('、')}${wt.skipped.length > 3 ? ' …' : ''}${C.reset}`);
  }
  if (n) console.log(`\n下一步：selfgraft graft --round ${n} --worktree ${rel(wt.dir, root)}`);
  auditRun(root, 'worktree', { project: project.id, dir: wt.dir, sha: wt.sha, source: wt.source, copied: wt.copied.length });
  return 0;
}

function cmdReport(parsed, root) {
  const idx = readJson(path.join(centralDir(root), 'index.json'));
  const adopted = listAdopted(root);
  const rounds = listRounds(root);
  const cardsDir = path.join(HOME, 'cards');
  const cards = listFiles(cardsDir, (n) => n.endsWith('.md'));

  console.log(`${C.bold}SelfGraft 工作区${C.reset}  ${root}`);
  console.log(`${C.dim}扫描 ${idx?.count ?? 0} 个目录 / adopt ${adopted.length} / 卡片 ${cards.length} / 轮次 ${rounds.length}${C.reset}\n`);

  if (adopted.length) {
    console.log(table(['level', 'id', 'kind', '评价', 'baseline', '上轮', 'license'], adopted.map((p) => [
      p.level, p.id, p.kind, (p.evals || []).length,
      exists(baselinePath(p.root)) ? 'yes' : '-', p.lastKeptRound ?? '-', p.license,
    ])));
  } else {
    console.log('还没有 adopt 的项目。selfgraft init → selfgraft adopt <目录>');
  }

  if (rounds.length) {
    console.log(`\n${C.bold}轮次${C.reset}`);
    console.log(table(['#', '状态', '宿主', '卡片', '通过', '裁决'], rounds.slice(-12).map((r) => [
      String(r.round).padStart(3, '0'), r.status, r.host, r.card || '-',
      r.result ? (r.result.pass ? 'pass' : 'fail') : '-',
      r.decision?.verdict || '-',
    ])));
  }

  const lessons = path.join(centralDir(root), 'lessons.md');
  if (exists(lessons)) {
    const lines = readText(lessons).trim().split(/\r?\n/).filter((l) => l.startsWith('- '));
    if (lines.length) {
      console.log(`\n${C.bold}最近教训${C.reset}  ${C.dim}(${rel(lessons, root)})${C.reset}`);
      for (const l of lines.slice(-8)) console.log(`  ${l}`);
    }
  }

  const wt = path.join(centralDir(root), 'worktrees');
  if (exists(wt)) {
    const dirs = fs.readdirSync(wt, { withFileTypes: true }).filter((d) => d.isDirectory());
    if (dirs.length) {
      console.log(`\n${C.yellow}遗留工作树 ${dirs.length} 个${C.reset} ${C.dim}${rel(wt, root)}（裁决后应清理，否则占空间且会腐坏）${C.reset}`);
    }
  }
  auditRun(root, 'report');
  return 0;
}

function cmdLog(parsed, root) {
  const msg = parsed.pos.join(' ').trim();
  if (!msg) die('用法：selfgraft log "一句话" [--kind note|try|dead-end|decision]');
  const kind = parsed.opts.kind || 'note';
  auditRun(root, 'log', { kind, message: msg });
  console.log(`${C.dim}[${kind}]${C.reset} ${msg}`);
  return 0;
}

/* ---------------------------------------------------------------- help */

function cmdMigrate(parsed, root) {
  if (parsed.flags.plan || parsed.flags.dry || parsed.flags['dry-run']) {
    const plan = planMigrate(root);
    console.log(`${C.bold}migrate 预览${C.reset}  ${root}`);
    console.log(table(['范围', '动作'], [
      ['中央目录', plan.central],
      ...plan.projects.map((p) => [`项目 ${p.id}`, p.action]),
    ]));
    console.log(`${C.dim}真正执行：selfgraft migrate --root <工作区> [--force]${C.reset}`);
    return 0;
  }
  const force = Boolean(parsed.flags.force);
  const result = migrateWorkspace(root, { force });
  const rows = [
    ['中央', result.central?.action || '-', result.central?.detail || result.central?.archive || ''],
  ];
  for (const p of result.projects) {
    rows.push([p.project, p.action, p.detail || (p.rewritten?.length ? `改写 ${p.rewritten.length} 文件` : '')]);
  }
  console.log(`${C.bold}migrate${C.reset}  ${root}${force ? '  --force' : ''}`);
  console.log(table(['对象', '动作', '备注'], rows));
  if (result.centralRewritten?.length) {
    console.log(`${C.dim}中央文本改写 ${result.centralRewritten.length} 个文件（SELFLOOP_→SELFGRAFT_ / .selfloop→.selfgraft）${C.reset}`);
  }
  const blocked = [result.central, ...result.projects].filter((x) => x?.action === 'conflict');
  if (blocked.length) {
    console.log(`${C.yellow}! ${blocked.length} 处冲突：加 --force 合并（不覆盖已有文件），或先手工处理${C.reset}`);
    return 2;
  }
  auditRun(root, 'migrate', {
    force,
    central: result.central?.action,
    projects: result.projects.map((p) => ({ id: p.project, action: p.action })),
  });
  console.log(`${C.green}✓ 迁移完成${C.reset}  下一步：selfgraft init && selfgraft report`);
  return 0;
}

function usage() {
  console.log(usageText(VERSION));
}

/* ---------------------------------------------------------------- main */

function main(argv) {
  const parsed = parseArgs(argv);
  resolveLang(parsed);
  const cmd = parsed.pos.shift();
  const root = home(parsed);

  if (!cmd || cmd === 'help' || parsed.flags.help || parsed.flags.h) { usage(); return 0; }
  if (cmd === 'version' || parsed.flags.version) { console.log(VERSION); return 0; }

  ensureDir(centralDir(root));

  switch (cmd) {
    case 'init': return cmdInit(parsed, root);
    case 'adopt': return cmdAdopt(parsed, root);
    case 'migrate': return cmdMigrate(parsed, root);
    case 'doctor': return cmdDoctor(parsed, root);
    case 'eval': return cmdEval(parsed, root);
    case 'round': return cmdRound(parsed, root);
    case 'graft': return cmdGraft(parsed, root);
    case 'judge': return cmdJudge(parsed, root);
    case 'decide': return cmdDecide(parsed, root);
    case 'resume': return cmdResume(parsed, root);
    case 'drop': return cmdDrop(parsed, root);
    case 'worktree': return cmdWorktree(parsed, root);
    case 'card': return cmdCard(parsed);
    case 'donor': return cmdDonor(parsed, root);
    case 'ops': return cmdOps(parsed);
    case 'report': return cmdReport(parsed, root);
    case 'log': return cmdLog(parsed, root);
    default:
      console.error(t('unknownCmd', cmd));
      usage();
      return 2;
  }
}

process.exitCode = main(process.argv.slice(2));
