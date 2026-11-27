import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

// 工作区根默认是「当前目录」：在哪跑，就在哪扫描（可用 --root / SELFGRAFT_HOME 覆盖）
export const DEFAULT_ROOT = process.cwd();

export function centralDir(root = DEFAULT_ROOT) {
  return path.join(root, '.selfgraft');
}

export function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
  return p;
}

export function exists(p) {
  try { fs.accessSync(p); return true; } catch { return false; }
}

export function isDir(p) {
  try { return fs.statSync(p).isDirectory(); } catch { return false; }
}

export function readJson(p, fallback = null) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; }
}

export function writeJson(p, obj) {
  ensureDir(path.dirname(p));
  fs.writeFileSync(p, JSON.stringify(obj, null, 2) + '\n', 'utf8');
  return p;
}

export function readText(p, fallback = '') {
  try { return fs.readFileSync(p, 'utf8'); } catch { return fallback; }
}

export function writeText(p, text) {
  ensureDir(path.dirname(p));
  fs.writeFileSync(p, text, 'utf8');
  return p;
}

export function nowIso() {
  return new Date().toISOString();
}

export function stamp(d = new Date()) {
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export function appendJsonl(p, obj) {
  ensureDir(path.dirname(p));
  fs.appendFileSync(p, JSON.stringify({ at: nowIso(), ...obj }) + '\n', 'utf8');
}

export function slug(s) {
  return String(s)
    .toLowerCase()
    .replace(/[^\w\u4e00-\u9fa5.-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 60) || 'item';
}

export function fmtBytes(n) {
  if (!Number.isFinite(n)) return '?';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

/**
 * 跑一条 shell 命令。返回 { code, stdout, stderr, ms, timedOut, error }
 * code: 0 成功；非 0 失败；timedOut 为真时 code 记为 124。
 */
export function run(cmd, { cwd, timeout = 180000, env = {}, encoding = 'utf8' } = {}) {
  const t = Date.now();
  const r = spawnSync(cmd, {
    cwd,
    shell: true,
    encoding,
    timeout,
    windowsHide: true,
    maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, ...env },
  });
  const ms = Date.now() - t;
  const timedOut = r.error && /ETIMEDOUT|timed out/i.test(String(r.error.message));
  return {
    code: timedOut ? 124 : (r.status ?? (r.error ? 1 : 0)),
    stdout: r.stdout || '',
    stderr: r.stderr || '',
    ms,
    timedOut: Boolean(timedOut),
    error: r.error ? String(r.error.message) : null,
  };
}

/**
 * 解析 markdown frontmatter：--- \n {json} \n --- \n body
 * 也接受纯 JSON 文件（body 为空）。
 */
export function parseFrontmatter(text) {
  const t = String(text).replace(/^\uFEFF/, '');
  if (!t.startsWith('---')) {
    return { meta: JSON.parse(t), body: '', isFrontmatter: false };
  }
  const end = t.indexOf('\n---', 3);
  if (end < 0) throw new Error('frontmatter 未闭合：缺少结尾的 --- 行');
  const raw = t.slice(3, end).trim();
  const body = t.slice(end + 4).replace(/^\r?\n/, '');
  let meta;
  try { meta = JSON.parse(raw); } catch (e) {
    throw new Error(`frontmatter 不是合法 JSON：${e.message}`);
  }
  return { meta, body, isFrontmatter: true };
}

/** 目录里满足条件的文件名（不递归） */
export function listFiles(dir, filter = () => true) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isFile() && filter(d.name))
      .map((d) => d.name);
  } catch { return []; }
}

/** 递归列文件，跳过重目录，限深度 */
export function walkFiles(dir, { depth = 3, skip = /^(node_modules|\.git|dist|build|\.gradle|\.dart_tool|target|out|release|_archive)$/i, limit = 200000 } = {}) {
  const out = [];
  const stack = [[dir, 0]];
  while (stack.length && out.length < limit) {
    const [cur, d] = stack.pop();
    let entries;
    try { entries = fs.readdirSync(cur, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const full = path.join(cur, e.name);
      if (e.isDirectory()) {
        if (d < depth && !skip.test(e.name)) stack.push([full, d + 1]);
      } else if (e.isFile()) {
        out.push(full);
      }
    }
  }
  return out;
}

export function dirSize(dir, opts) {
  let n = 0;
  for (const f of walkFiles(dir, opts)) {
    try { n += fs.statSync(f).size; } catch { /* 忽略读不到的文件 */ }
  }
  return n;
}
