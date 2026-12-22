import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  acquireProjectLock, withProjectLock, projectLockPath, isPidAlive,
} from '../lib/lock.mjs';

function tmpProject() {
  const dir = mkdtempSync(path.join(tmpdir(), 'sg-lock-'));
  mkdirSync(path.join(dir, '.selfgraft'), { recursive: true });
  return dir;
}

test('acquireProjectLock 互斥：第二把锁失败', () => {
  const dir = tmpProject();
  try {
    const a = acquireProjectLock(dir, { cmd: 'judge' });
    assert.equal(projectLockPath(dir), path.join(dir, '.selfgraft', 'judge.lock'));
    assert.throws(() => acquireProjectLock(dir, { cmd: 'eval' }), /评价锁被占用/);
    a.release();
    const b = acquireProjectLock(dir, { cmd: 'eval' });
    b.release();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('withProjectLock 结束后释放，可再获取', () => {
  const dir = tmpProject();
  try {
    const n = withProjectLock(dir, () => 42, { cmd: 'doctor' });
    assert.equal(n, 42);
    const again = acquireProjectLock(dir, { cmd: 'judge' });
    again.release();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('陈旧且 pid 已死的锁可被抢占', () => {
  const dir = tmpProject();
  try {
    const lockFile = projectLockPath(dir);
    writeFileSync(lockFile, JSON.stringify({
      pid: 999999991,
      at: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      cmd: 'judge',
    }), 'utf8');
    assert.equal(isPidAlive(999999991), false);
    const got = acquireProjectLock(dir, { cmd: 'judge', staleMs: 1000 });
    got.release();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('未过期的锁即使 pid 假死也不抢（依赖 staleMs）', () => {
  const dir = tmpProject();
  try {
    const lockFile = projectLockPath(dir);
    writeFileSync(lockFile, JSON.stringify({
      pid: 999999992,
      at: new Date().toISOString(),
      cmd: 'judge',
    }), 'utf8');
    assert.throws(
      () => acquireProjectLock(dir, { cmd: 'eval', staleMs: 30 * 60 * 1000 }),
      /评价锁被占用/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
