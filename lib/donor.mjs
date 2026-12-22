import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  centralDir, ensureDir, exists, isDir, readJson, writeJson, nowIso, slug,
} from './util.mjs';

/** 中央供体登记：只存元数据；可选浅克隆缓存，禁止整库拷进受体 */
export function donorsDir(root) {
  return path.join(centralDir(root), 'donors');
}

export function donorRegistryPath(root) {
  return path.join(donorsDir(root), 'registry.json');
}

export function donorCacheDir(root, id) {
  return path.join(donorsDir(root), 'cache', id);
}

const CODE_OK = new Set(['mit', 'apache-2.0', 'bsd', 'isc', 'mpl-2.0', 'own']);
const CONTAGIOUS = new Set(['gpl', 'agpl', 'lgpl']);

export function normalizeLicense(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'unknown';
  if (s === 'apache' || s === 'apache2' || s === 'apache-2' || s === 'apache 2.0') return 'apache-2.0';
  if (s === 'bsd-2' || s === 'bsd-3' || s === 'bsd-2-clause' || s === 'bsd-3-clause') return 'bsd';
  if (s === 'mpl' || s === 'mpl2' || s === 'mpl-2') return 'mpl-2.0';
  return s;
}

/**
 * 外部供体许可策略（D25 / D29）：
 * - 缺省 / unknown → idea-only（禁 skeleton）
 * - GPL 系 → idea-only（禁止当代码供体）
 * - mit/apache/bsd/isc/mpl/own → 允许带 skeleton 的机制卡
 */
export function donorCodePolicy(license) {
  const lic = normalizeLicense(license);
  if (!lic || lic === 'unknown') {
    return { license: 'unknown', mode: 'idea-only', cardLicense: 'idea-only', reason: '许可未确认：只学思想，禁止 skeleton' };
  }
  if (CONTAGIOUS.has(lic)) {
    return { license: lic, mode: 'idea-only', cardLicense: 'idea-only', reason: '传染性许可：禁止当代码供体，只可 idea-only' };
  }
  if (CODE_OK.has(lic)) {
    return { license: lic, mode: 'code-ok', cardLicense: lic === 'own' ? 'own' : lic, reason: '许可清晰，允许机制卡携带 ≤40 行 skeleton' };
  }
  if (lic === 'idea-only') {
    return { license: 'idea-only', mode: 'idea-only', cardLicense: 'idea-only', reason: '显式 idea-only' };
  }
  return { license: lic, mode: 'idea-only', cardLicense: 'idea-only', reason: `未识别许可「${lic}」：按 idea-only 处理` };
}

export function loadDonorRegistry(root) {
  const p = donorRegistryPath(root);
  const data = readJson(p);
  if (!data || !Array.isArray(data.donors)) {
    return { schema: 1, updatedAt: null, donors: [] };
  }
  return data;
}

export function saveDonorRegistry(root, reg) {
  reg.schema = 1;
  reg.updatedAt = nowIso();
  ensureDir(donorsDir(root));
  return writeJson(donorRegistryPath(root), reg);
}

export function findDonor(root, id) {
  const reg = loadDonorRegistry(root);
  return reg.donors.find((d) => d.id === id) || null;
}

function assertDonorId(id) {
  if (!id || !/^[a-z][a-z0-9-]{1,48}$/.test(id)) {
    throw new Error('供体 id 须为小写 kebab（字母开头，≤49 字符），例如 is-plain-obj');
  }
}

/**
 * 登记外部供体。license 必填；未知则 mode=idea-only。
 * source: { url? , path? } 二选一；path 可为相对工作区路径。
 */
export function registerDonor(root, {
  id, url, mirrorPath, license, note = '', fetch = false, force = false,
} = {}) {
  assertDonorId(id);
  if (!license || !String(license).trim()) {
    throw new Error('外部供体必须提供 --license（未知请写 unknown，将强制 idea-only）');
  }
  if (!url && !mirrorPath) {
    throw new Error('需要 --url <git> 或 --path <本地 mirror>');
  }

  const policy = donorCodePolicy(license);
  const reg = loadDonorRegistry(root);
  const existing = reg.donors.findIndex((d) => d.id === id);
  if (existing >= 0 && !force) {
    throw new Error(`供体 ${id} 已登记；覆盖加 --force`);
  }

  let pathRel = null;
  let pathAbs = null;
  if (mirrorPath) {
    pathAbs = path.resolve(root, mirrorPath);
    if (!isDir(pathAbs)) throw new Error(`本地 mirror 不存在：${mirrorPath}`);
    const rel = path.relative(root, pathAbs);
    pathRel = rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel.split(path.sep).join('/') : null;
  }

  const entry = {
    id,
    kind: 'external',
    url: url || null,
    path: pathRel,
    // 仅运行时定位用；读卡/文档勿把绝对路径写进工具仓
    pathAbs: pathAbs || null,
    license: policy.license,
    mode: policy.mode,
    cardLicense: policy.cardLicense,
    policyReason: policy.reason,
    note: note || '',
    cache: null,
    registeredAt: existing >= 0 ? reg.donors[existing].registeredAt : nowIso(),
    updatedAt: nowIso(),
  };

  if (fetch) {
    if (!url) throw new Error('--fetch 需要 --url（本地 path 无需拉取）');
    const cache = shallowFetchDonor(root, id, url);
    entry.cache = cache;
  }

  // 登记文件不写本机绝对 pathAbs，避免中央态泄漏到误提交；运行时用 resolveDonorPath
  const stored = { ...entry };
  delete stored.pathAbs;

  if (existing >= 0) reg.donors[existing] = stored;
  else reg.donors.push(stored);
  saveDonorRegistry(root, reg);
  return { entry: stored, policy };
}

export function resolveDonorPath(root, donor) {
  if (!donor) return null;
  if (donor.cache?.dir) {
    const c = path.join(root, donor.cache.dir);
    if (isDir(c)) return c;
  }
  if (donor.path) {
    const p = path.resolve(root, donor.path);
    if (isDir(p)) return p;
  }
  return null;
}

/**
 * 浅克隆到中央缓存。失败抛错；成功返回相对 workspace 的 cache 记录。
 * 体积闸：拒绝明显过大的 clone（用 --depth 1；clone 后文件数粗检）。
 */
export function shallowFetchDonor(root, id, url, { maxFiles = 5000 } = {}) {
  const dest = donorCacheDir(root, id);
  ensureDir(path.dirname(dest));
  if (isDir(dest)) {
    // 已有缓存则更新
    const pull = spawnSync('git', ['-C', dest, 'fetch', '--depth', '1', 'origin'], {
      encoding: 'utf8', windowsHide: true, timeout: 120000,
    });
    if (pull.status === 0) {
      spawnSync('git', ['-C', dest, 'reset', '--hard', 'FETCH_HEAD'], {
        encoding: 'utf8', windowsHide: true, timeout: 60000,
      });
    }
  } else {
    const r = spawnSync(
      'git',
      ['clone', '--depth', '1', '--single-branch', url, dest],
      { encoding: 'utf8', windowsHide: true, timeout: 180000 },
    );
    if (r.status !== 0) {
      throw new Error(`git clone 失败：${(r.stderr || r.stdout || '').trim().slice(0, 400)}`);
    }
  }

  let fileCount = 0;
  const walk = (dir, depth = 0) => {
    if (fileCount > maxFiles || depth > 8) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.name === '.git' || e.name === 'node_modules') continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full, depth + 1);
      else {
        fileCount += 1;
        if (fileCount > maxFiles) break;
      }
    }
  };
  walk(dest);
  if (fileCount > maxFiles) {
    fs.rmSync(dest, { recursive: true, force: true });
    throw new Error(`供体缓存文件数 ${fileCount} 超过上限 ${maxFiles}：拒绝整库当供体，请换小仓库或本地精选 mirror`);
  }

  const rel = path.relative(root, dest).split(path.sep).join('/');
  return { dir: rel, fetchedAt: nowIso(), files: fileCount, depth: 1 };
}

/**
 * 从登记供体起草机制卡正文（不自动写入工具仓 cards/，由调用方决定路径）。
 * idea-only 时 skeleton 强制为空。
 */
export function draftCardFromDonor(donor, {
  id, title, op = 'op.regression-harness', problem, mechanism, skeleton = '',
  assumptions, antipatterns, donorMetric, round = 0, tags = ['external'],
} = {}) {
  if (!donor) throw new Error('缺少供体登记');
  if (!id || !/^t-[a-z0-9][a-z0-9-]*$/.test(id)) {
    throw new Error('卡片 id 必须形如 t-lower-kebab');
  }
  const policy = donorCodePolicy(donor.license);
  const cardLicense = policy.cardLicense;
  let skel = String(skeleton || '');
  if (cardLicense === 'idea-only') skel = '';

  const card = {
    schema: 1,
    id,
    title: title || `机制摘自 ${donor.id}`,
    donor: donor.id,
    donorPath: '',
    op,
    problem: problem || `从外部供体 ${donor.id} 学到的可移植机制（待补全问题陈述）。`,
    mechanism: mechanism || `外部供体 ${donor.id}（${donor.url || donor.path || 'mirror'}）中的做法：把关键约束收成可复述、可闸门化的规则，而不是整库拷贝。`,
    skeleton: skel,
    portability: { stack: [], deps: [], coupling: 'low' },
    assumptions: assumptions || [
      '受体只吸收机制，不吸收供体目录树',
      '许可与 mode 以中央 donors/registry.json 为准',
    ],
    antipatterns: antipatterns || [
      '把外部仓库整棵拷进受体当「嫁接」',
      '许可 unknown / GPL 系仍粘贴可编译骨架',
    ],
    evidence: {
      donorMetric: donorMetric || `登记供体 ${donor.id}；license=${donor.license}；mode=${donor.mode}`,
      portCost: '登记 + 抽卡；代码路径仅允许 ≤40 行 skeleton',
      verifiedIn: [],
    },
    license: cardLicense,
    createdRound: round,
    tags: [...new Set(['external', ...tags])],
  };
  return { card, policy };
}

export function renderCardMarkdown(card) {
  const body = [
    '## 机制',
    '',
    card.mechanism,
    '',
    '## 移植笔记',
    '',
    '1. 确认中央 `donors/registry.json` 中该供体的 license / mode',
    '2. idea-only 不得带 skeleton；code-ok 骨架 ≤40 行',
    '3. 禁止把供体缓存目录拷进受体项目',
    '',
    '## 反例',
    '',
    ...(card.antipatterns || []).map((a) => `- ${a}`),
    '',
  ].join('\n');
  return `---\n${JSON.stringify(card, null, 2)}\n---\n${body}`;
}

export { slug };
