import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRound, nextRound, listRounds, readRound, saveRound, roundDir, ROUND_STATUS, appendLesson, appendDecision } from '../lib/round.mjs';
import { readText } from '../lib/util.mjs';

function home() {
  return mkdtempSync(path.join(tmpdir(), 'sl-round-'));
}

test('轮次号从 1 开始递增，目录三位补零', () => {
  const h = home();
  try {
    assert.equal(nextRound(h), 1);
    const r1 = createRound(h, { host: '杂', donor: 'echo', card: 't-demo', op: 'op.visual-material', hypothesis: 'h' });
    assert.equal(r1.round, 1);
    assert.equal(r1.status, 'draft');
    assert.ok(roundDir(h, 1).endsWith(path.join('rounds', '001')), roundDir(h, 1));
    const r2 = createRound(h, { host: '杂', donor: 'echo', card: 't-demo', op: 'op.visual-material', hypothesis: 'h2' });
    assert.equal(r2.round, 2);
    assert.ok(roundDir(h, 2).endsWith(path.join('rounds', '002')));
    assert.equal(listRounds(h).length, 2);
    assert.equal(readRound(h, 2).hypothesis, 'h2');
  } finally {
    rmSync(h, { recursive: true, force: true });
  }
});

test('状态枚举固定为六态', () => {
  assert.deepEqual(ROUND_STATUS, ['draft', 'grafted', 'evaluated', 'accepted', 'rejected', 'abandoned']);
});

test('saveRound 回写 status 后可读回', () => {
  const h = home();
  try {
    const r = createRound(h, { host: 'a', donor: 'b', card: 't-x', hypothesis: 'h' });
    r.status = 'evaluated';
    r.verdict = { pass: true, gates: [] };
    saveRound(h, r);
    const back = readRound(h, r.round);
    assert.equal(back.status, 'evaluated');
    assert.equal(back.verdict.pass, true);
  } finally {
    rmSync(h, { recursive: true, force: true });
  }
});

test('lessons / decisions 追加而不覆盖', () => {
  const h = home();
  try {
    appendLesson(h, '- 第一条经验');
    appendLesson(h, '- 第二条经验');
    const t = readText(path.join(h, '.selfgraft', 'lessons.md'));
    assert.match(t, /第一条经验/);
    assert.match(t, /第二条经验/);
    appendDecision(h, '- 决定：不自动 accept');
    assert.match(readText(path.join(h, '.selfgraft', 'decisions.md')), /不自动 accept/);
  } finally {
    rmSync(h, { recursive: true, force: true });
  }
});
