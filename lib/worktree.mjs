import fs from 'node:fs';
import path from 'node:path';
import { run, exists, ensureDir } from './util.mjs';

/**
 * 工作树 = 「把当前工作区（含未提交改动）复制一份，在副本里改造」。
 *
 * 两个坑（见 DEVELOPMENT.md P12）：
 *  1. `git worktree add` 只带提交，不带未提交改动 → 用 `git stash create` 造一个临时快照提交。
 *  2. 快照只含 tracked 文件，新建的源码会丢 → 补拷 untracked（但要过滤，否则把安装包拷进来）。
 */

const SKIP_SEGMENTS = new Set(['node_modules', '.git', '.selfgraft']);
const MAX_COPY_BYTES = 5 * 1024 * 1024;
const COPYABLE = /\.(mjs|cjs|js|jsx|ts|tsx|json|css|scss|sass|less|html?|md|txt|yml|yaml|toml|svg|png|jpe?g|webp|gif|ico|woff2?|ttf|otf|mp3|wav|glsl|frag|vert)$/i;

export function git(dir, args, opts = {}) {
  return run(`git ${args}`, { cwd: dir, timeout: opts.timeout ?? 60000 });
}

export function isGitRepo(dir) {
  const r = git(dir, 'rev-parse --is-inside-work-tree');
  return r.code === 0 && /true/i.test(r.stdout || '');
}

/** 当前工作区的快照提交（不动工作区、不动 stash 列表）；没有改动时退回 HEAD */
export function snapshotCommit(dir) {
  const head = git(dir, 'rev-parse HEAD');
  if (head.code !== 0) throw new Error(`不是 git 仓库或没有提交：${dir}`);
  const r = git(dir, 'stash create');
  const sha = String(r.stdout || '').trim();
  if (r.code === 0 && /^[0-9a-f]{7,40}$/.test(sha)) return { sha, source: 'working-tree' };
  return { sha: head.stdout.trim(), source: 'HEAD' };
}

export function untrackedFiles(dir) {
  const r = git(dir, 'ls-files --others --exclude-standard');
  if (r.code !== 0) return [];
  return String(r.stdout || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

function shouldCopy(rel) {
  const segs = rel.split('/');
  if (segs.some((s) => SKIP_SEGMENTS.has(s))) return false;
  return COPYABLE.test(rel);
}

/** 把 untracked 的源码/资源补进工作树；返回 { copied, skipped } */
export function copyUntracked(srcDir, dstDir, { maxBytes = MAX_COPY_BYTES } = {}) {
  const copied = [];
  const skipped = [];
  for (const rel of untrackedFiles(srcDir)) {
    if (!shouldCopy(rel)) { skipped.push(`${rel}（类型）`); continue; }
    const from = path.join(srcDir, rel);
    let st;
    try { st = fs.statSync(from); } catch { continue; }
    if (!st.isFile()) continue;
    if (st.size > maxBytes) { skipped.push(`${rel}（${(st.size / 1048576).toFixed(1)} MB）`); continue; }
    const to = path.join(dstDir, rel);
    ensureDir(path.dirname(to));
    fs.copyFileSync(from, to);
    copied.push(rel);
  }
  return { copied, skipped };
}

/** 依赖目录不复制，链接过去（Windows 用目录联接，无需管理员） */
export function linkNodeModules(srcDir, dstDir) {
  const from = path.join(srcDir, 'node_modules');
  const to = path.join(dstDir, 'node_modules');
  if (!exists(from) || exists(to)) return { linked: false, reason: exists(to) ? '已存在' : '主目录没有 node_modules' };
  if (process.platform === 'win32') {
    const r = run(`cmd /c mklink /J "${to}" "${from}"`);
    return { linked: r.code === 0, reason: r.code === 0 ? 'junction' : (r.stderr || '').trim().slice(0, 200) };
  }
  try {
    fs.symlinkSync(from, to, 'dir');
    return { linked: true, reason: 'symlink' };
  } catch (e) {
    return { linked: false, reason: String(e.message || e) };
  }
}

export function createWorktree(projectDir, dir, { force = false } = {}) {
  if (!isGitRepo(projectDir)) throw new Error(`不是 git 仓库，无法建工作树：${projectDir}`);
  if (exists(dir)) {
    if (!force) throw new Error(`工作树目录已存在：${dir}（要覆盖加 --force）`);
    removeWorktree(projectDir, dir);
  }
  const { sha, source } = snapshotCommit(projectDir);
  ensureDir(path.dirname(dir));
  const add = git(projectDir, `worktree add "${dir}" ${sha} --detach`);
  if (add.code !== 0) throw new Error(`git worktree add 失败：${(add.stderr || '').trim()}`);
  const copies = copyUntracked(projectDir, dir);
  const link = linkNodeModules(projectDir, dir);
  return { dir, sha, source, ...copies, link };
}

export function removeWorktree(projectDir, dir) {
  const nm = path.join(dir, 'node_modules');
  if (exists(nm)) {
    // 只删联接本身，别顺着它删主目录的依赖
    if (process.platform === 'win32') run(`cmd /c rmdir "${nm}"`);
    else fs.rmSync(nm, { force: true });
  }
  git(projectDir, `worktree remove "${dir}" --force`);
  git(projectDir, 'worktree prune');
}
