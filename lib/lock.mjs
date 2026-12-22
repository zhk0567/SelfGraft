import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ensureDir, exists, nowIso, readJson } from './util.mjs';

/** 项目侧互斥锁路径（防双进程同判覆盖 result / baseline） */
export function projectLockPath(projectDir) {
  return path.join(projectDir, '.selfgraft', 'judge.lock');
}

function formatLocked(meta) {
  const pid = meta?.pid != null ? meta.pid : '?';
  const cmd = meta?.cmd || '?';
  const at = meta?.at || '?';
  return `项目评价锁被占用（pid=${pid}, cmd=${cmd}, at=${at}）。等对方结束，或确认无活进程后删除 .selfgraft/judge.lock`;
}

/**
 * 粗判 pid 是否仍存活。Windows 用 tasklist；其它平台用 kill(pid, 0)。
 * 查不到时当作「可能存活」，不擅自抢锁。
 */
export function isPidAlive(pid) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return false;
  if (process.platform === 'win32') {
    try {
      const r = spawnSync('tasklist', ['/FI', `PID eq ${n}`, '/NH'], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 5000,
      });
      const out = `${r.stdout || ''}${r.stderr || ''}`;
      return new RegExp(`\\b${n}\\b`).test(out);
    } catch {
      return true;
    }
  }
  try {
    process.kill(n, 0);
    return true;
  } catch (e) {
    return Boolean(e && e.code === 'EPERM');
  }
}

/**
 * 尝试获取锁。成功返回 { lockFile, release }；失败抛错。
 * staleMs：锁过期且持有者 pid 已死（或无 pid）时可抢占。
 */
export function acquireProjectLock(projectDir, { cmd = 'eval', staleMs = 30 * 60 * 1000 } = {}) {
  const lockFile = projectLockPath(projectDir);
  ensureDir(path.dirname(lockFile));

  const tryCreate = () => {
    const fd = fs.openSync(lockFile, 'wx');
    const payload = `${JSON.stringify({ pid: process.pid, at: nowIso(), cmd }, null, 2)}\n`;
    fs.writeFileSync(fd, payload, 'utf8');
    return fd;
  };

  let fd;
  try {
    fd = tryCreate();
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    const meta = readJson(lockFile) || {};
    const age = meta.at ? Date.now() - Date.parse(meta.at) : Number.POSITIVE_INFINITY;
    const dead = meta.pid != null ? !isPidAlive(meta.pid) : true;
    const stale = Number.isFinite(age) && age > staleMs && dead;
    if (!stale) throw new Error(formatLocked(meta));
    try { fs.unlinkSync(lockFile); } catch { /* 竞态留给下一次 wx */ }
    try {
      fd = tryCreate();
    } catch (e2) {
      if (e2.code === 'EEXIST') throw new Error(formatLocked(readJson(lockFile) || {}));
      throw e2;
    }
  }

  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    try { fs.closeSync(fd); } catch { /* ignore */ }
    try {
      if (exists(lockFile)) fs.unlinkSync(lockFile);
    } catch { /* ignore */ }
  };

  return { lockFile, release };
}

/** 在锁内执行同步函数；无论成败都释放 */
export function withProjectLock(projectDir, fn, opts = {}) {
  const { release } = acquireProjectLock(projectDir, opts);
  try {
    return fn();
  } finally {
    release();
  }
}
