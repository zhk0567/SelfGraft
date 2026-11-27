import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.join(HERE, '..', 'bin', 'selfgraft.mjs');

function cli(root, ...args) {
  const r = spawnSync(process.execPath, [BIN, ...args, '--root', root], { encoding: 'utf8' });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'selfgraft-graft-'));
  const dir = path.join(root, 'fake-site');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), [
    '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
    '<title>fixture 页面</title></head><body><h1>只有一行字</h1></body></html>',
  ].join(''));
  return { root, dir };
}

test('adopt 会按 kind 装入评价器并推断 level', () => {
  const { root, dir } = fixture();
  const r = cli(root, 'adopt', dir, '--license', 'own');
  assert.equal(r.code, 0, r.out);
  const p = JSON.parse(fs.readFileSync(path.join(dir, '.selfgraft', 'project.json'), 'utf8'));
  assert.equal(p.kind, 'single-file-static');
  assert.deepEqual(p.evals, ['budget.mjs', 'html-static.mjs']);
  assert.ok(fs.existsSync(path.join(dir, '.selfgraft', 'evals', 'budget.mjs')));
  assert.ok(fs.existsSync(path.join(dir, 'identity.md')));
  // 小页面不该拿到 64 KB 的宽松预算
  assert.ok(p.budgets.bytes <= 16 * 1024, `budgets.bytes=${p.budgets.bytes}`);
});

test('round new + graft 自动装入 op.regression-harness 的评价器', () => {
  const { root, dir } = fixture();
  assert.equal(cli(root, 'adopt', dir, '--license', 'own').code, 0);

  const cardFile = path.join(HERE, '..', 'cards', 't-collision-harness.md');
  const r1 = cli(root, 'round', 'new', '--host', dir, '--card', cardFile, '--donor', 'fixture');
  assert.equal(r1.code, 0, r1.out);

  const r2 = cli(root, 'graft', '--round', '1');
  assert.equal(r2.code, 0, r2.out);

  const evalsFile = path.join(dir, '.selfgraft', 'evals', 'layout-collision.mjs');
  assert.ok(fs.existsSync(evalsFile), '评价器没被装进来');

  const p = JSON.parse(fs.readFileSync(path.join(dir, '.selfgraft', 'project.json'), 'utf8'));
  assert.ok(p.evals.includes('layout-collision.mjs'));
  assert.equal(p.level, 'L2');

  const round = JSON.parse(fs.readFileSync(path.join(root, '.selfgraft', 'rounds', '001', 'round.json'), 'utf8'));
  assert.equal(round.status, 'grafted');
  assert.equal(round.graft.mode, 'evaluator');
  assert.equal(round.graft.op, 'op.regression-harness');
  assert.deepEqual(round.graft.files, [path.join('.selfgraft', 'evals', 'layout-collision.mjs')]);

  // 再 graft 一次应该被拒（已存在，且状态已不是 draft）
  const r3 = cli(root, 'graft', '--round', '1');
  assert.notEqual(r3.code, 0);
  assert.match(r3.out, /draft/);
});

test('未知算子没有工作树时拒绝 graft', () => {  const { root, dir } = fixture();
  assert.equal(cli(root, 'adopt', dir, '--license', 'own').code, 0);
  // 手工把轮次改成另一个算子，模拟"卡片要求改布局"
  const r1 = cli(root, 'round', 'new', '--host', dir, '--card', path.join(HERE, '..', 'cards', 't-collision-harness.md'));
  assert.equal(r1.code, 0, r1.out);
  const f = path.join(root, '.selfgraft', 'rounds', '001', 'round.json');
  const round = JSON.parse(fs.readFileSync(f, 'utf8'));
  round.op = 'op.layout-topology';
  fs.writeFileSync(f, JSON.stringify(round, null, 2));

  const r2 = cli(root, 'graft', '--round', '1');
  assert.notEqual(r2.code, 0);
  assert.match(r2.out, /工作树|人工改造/);
});

test('给了 --worktree 就走改造模式，judge 把工作树交给评价器', () => {
  const { root, dir } = fixture();
  assert.equal(cli(root, 'adopt', dir, '--license', 'own').code, 0);

  // 探针评价器：只报 SELFGRAFT_PROJECT，用来验 judge 把哪个目录交出去
  fs.writeFileSync(path.join(dir, '.selfgraft', 'evals', 'probe.mjs'), [
    "import fs from 'node:fs';",
    "fs.writeFileSync(process.env.SELFGRAFT_OUT, JSON.stringify({",
    "  evaluator: 'probe',",
    "  metrics: { projectDir: process.env.SELFGRAFT_PROJECT },",
    "  gates: [],",
    "}));",
  ].join('\n'));
  const projFile = path.join(dir, '.selfgraft', 'project.json');
  const proj = JSON.parse(fs.readFileSync(projFile, 'utf8'));
  proj.evals = ['probe.mjs'];
  fs.writeFileSync(projFile, JSON.stringify(proj, null, 2));

  const wt = path.join(root, 'wt-001');
  fs.mkdirSync(wt, { recursive: true });

  // op.type-contract 本来会去装 typecheck.mjs；显式 --worktree 必须优先
  const r1 = cli(root, 'round', 'new', '--host', dir, '--card', path.join(HERE, '..', 'cards', 't-typecheck-ratchet.md'));
  assert.equal(r1.code, 0, r1.out);
  const r2 = cli(root, 'graft', '--round', '1', '--worktree', wt);
  assert.equal(r2.code, 0, r2.out);

  const round = JSON.parse(fs.readFileSync(path.join(root, '.selfgraft', 'rounds', '001', 'round.json'), 'utf8'));
  assert.equal(round.graft.mode, 'worktree');
  assert.ok(!fs.existsSync(path.join(dir, '.selfgraft', 'evals', 'typecheck.mjs')), '改造模式不该顺手装评价器');

  const r3 = cli(root, 'judge', '--round', '1', '--worktree', wt);
  assert.equal(r3.code, 0, r3.out);
  const bytes = fs.readFileSync(path.join(root, '.selfgraft', 'rounds', '001', 'result.json'), 'utf8');
  const result = JSON.parse(bytes);
  assert.equal(path.resolve(result.metrics.projectDir), path.resolve(wt), 'judge 必须把工作树路径交给评价器');
});
