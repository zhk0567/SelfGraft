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

const SKIP_SEGMENTS = new Set(['node_modules', '.git', '.selfgraft', '.selfloop']);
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

/**
 * 工作树相对其快照的改动清单（含未跟踪文件）。
 * `git status --porcelain -z`：条目形如 `XY <path>`，重命名/复制条目后面再跟一个 `<旧路径>`。
 */
export function worktreeChanges(dir) {
  const r = git(dir, 'status --porcelain -z');
  if (r.code !== 0) throw new Error(`读不到工作树状态（不是 git 工作树？）：${dir}`);
  const tokens = String(r.stdout || '').split('\0');
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (!t || t.length < 4) continue;
    const xy = t.slice(0, 2);
    const rel = t.slice(3);
    let from = null;
    if (xy[0] === 'R' || xy[0] === 'C') from = tokens[++i] || null;
    const kind = xy === '??' ? 'add' : (xy.includes('D') ? 'delete' : (from ? 'rename' : 'modify'));
    out.push({ xy, kind, rel, from });
  }
  return out;
}

const MERGE_BLOCK = new Set(['node_modules', '.git', '.selfgraft', '.selfloop']);

/** 只接受项目内的相对路径；越界与忽略目录一律拒绝（工作树里可能有联接） */
function safeRel(rel) {
  const s = String(rel || '').replace(/\\/g, '/');
  if (!s || s.startsWith('/') || /^[A-Za-z]:/.test(s)) return null;
  const segs = s.split('/').filter(Boolean);
  if (!segs.length || segs.some((x) => x === '..' || MERGE_BLOCK.has(x))) return null;
  return segs.join('/');
}

/**
 * 把工作树的改动合进项目目录（resume 的唯一写入口）。
 * 覆盖/删除之前先把项目里的原件备份到 backupDir，失败时 restoreBackup 可以整体还原。
 */
export function mergeWorktree(projectDir, wtDir, { dryRun = false, backupDir = null } = {}) {
  const entries = worktreeChanges(wtDir);
  const applied = [];
  const deleted = [];
  const skipped = [];
  const manifest = [];

  const backup = (rel, to, existed) => {
    manifest.push({ rel, existed });
    if (dryRun || !existed || !backupDir) return;
    const dst = path.join(backupDir, rel);
    ensureDir(path.dirname(dst));
    fs.copyFileSync(to, dst);
  };

  for (const e of entries) {
    const rel = safeRel(e.rel);
    if (!rel) { skipped.push(`${e.rel}（越界或忽略项）`); continue; }
    const from = path.join(wtDir, rel);
    const to = path.join(projectDir, rel);

    if (e.kind === 'delete') {
      if (!exists(to)) { skipped.push(`${rel}（项目里本来就没有）`); continue; }
      backup(rel, to, true);
      if (!dryRun) fs.rmSync(to, { force: true });
      deleted.push(rel);
      continue;
    }
    if (!exists(from)) { skipped.push(`${rel}（工作树里没有这个文件）`); continue; }
    const existed = exists(to);
    backup(rel, to, existed);
    if (!dryRun) {
      ensureDir(path.dirname(to));
      fs.copyFileSync(from, to);
    }
    applied.push(rel);
    if (e.from) {
      const oldRel = safeRel(e.from);
      if (oldRel && oldRel !== rel && exists(path.join(projectDir, oldRel))) {
        backup(oldRel, path.join(projectDir, oldRel), true);
        if (!dryRun) fs.rmSync(path.join(projectDir, oldRel), { force: true });
        deleted.push(oldRel);
      }
    }
  }
  return { applied, deleted, skipped, manifest, entries };
}

/** 按 manifest 还原（倒序，新建的文件直接删掉） */
export function restoreBackup(projectDir, backupDir, manifest) {
  for (const m of [...manifest].reverse()) {
    const to = path.join(projectDir, m.rel);
    if (m.existed) {
      const b = path.join(backupDir, m.rel);
      if (exists(b)) { ensureDir(path.dirname(to)); fs.copyFileSync(b, to); }
    } else if (exists(to)) {
      fs.rmSync(to, { force: true });
    }
  }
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
