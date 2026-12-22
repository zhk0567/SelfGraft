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

function git(dir, args) {
  const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

function page(heading) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>fixture</title></head>
<body><h1>${heading}</h1></body></html>
`;
}

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'selfgraft-resume-'));
  const dir = path.join(root, 'app');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), page('one'));
  git(dir, ['init', '-q']);
  git(dir, ['-c', 'user.email=t@e', '-c', 'user.name=t', 'add', '.']);
  git(dir, ['-c', 'user.email=t@e', '-c', 'user.name=t', 'commit', '-qm', 'init']);
  return { root, dir };
}

/** adopt → doctor → worktree → 改页 → graft → judge → decide keep */
function acceptedRound(root, dir, heading) {
  assert.equal(cli(root, 'adopt', dir, '--license', 'own').code, 0);
  const doc = cli(root, 'doctor', dir);
  assert.equal(doc.code, 0, doc.out);

  const rn = cli(root, 'round', 'new', '--host', 'app', '--card', 't-typecheck-ratchet', '--hypothesis', 'h');
  assert.equal(rn.code, 0, rn.out);

  const wt = path.join(root, 'wt');
  const w = cli(root, 'worktree', dir, '--dir', wt);
  assert.equal(w.code, 0, w.out);
  fs.writeFileSync(path.join(wt, 'index.html'), page(heading));
  assert.equal(cli(root, 'graft', '--round', '1', '--worktree', wt).code, 0);
  const j = cli(root, 'judge', '--round', '1', '--worktree', wt);
  assert.equal(j.code, 0, j.out);
  assert.equal(cli(root, 'decide', '1', 'keep', '--note', 'fixture').code, 0);
  return wt;
}

test('resume：合回工作树改动、复核后刷新 baseline、移除工作树', () => {
  const { root, dir } = fixture();
  const wt = acceptedRound(root, dir, 'two');
  assert.match(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), /one/, 'decide keep 不该动项目文件');

  // dry-run 先看一眼：报告改动但不写盘
  const dry = cli(root, 'resume', '1', '--dry-run');
  assert.equal(dry.code, 0, dry.out);
  assert.match(dry.out, /index\.html/);
  assert.match(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), /one/, 'dry-run 写了文件');

  const r = cli(root, 'resume', '1');
  assert.equal(r.code, 0, r.out);
  assert.match(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), /two/, '工作树的改动没合回来');

  const bl = JSON.parse(fs.readFileSync(path.join(dir, '.selfgraft', 'baseline.json'), 'utf8'));
  assert.equal(bl.round, 1);
  assert.ok(bl.metrics && typeof bl.metrics.bytes === 'number');

  const round = JSON.parse(fs.readFileSync(path.join(root, '.selfgraft', 'rounds', '001', 'round.json'), 'utf8'));
  assert.equal(round.status, 'accepted');
  assert.ok(round.resume && round.resume.verified, 'round.json 应记下 resume');
  assert.ok(round.resume.applied.includes('index.html'));
  assert.ok(fs.existsSync(path.join(root, '.selfgraft', 'resumes', '001', 'backup')), '备份目录应存在');
  assert.ok(!fs.existsSync(wt), '成功后工作树应被移除');

  const again = cli(root, 'resume', '1');
  assert.notEqual(again.code, 0);
  assert.match(again.out, /resume 过/);
});

test('resume --keep-worktree 保留工作树，便于人工比对', () => {
  const { root, dir } = fixture();
  const wt = acceptedRound(root, dir, 'three');

  const r = cli(root, 'resume', '1', '--keep-worktree');
  assert.equal(r.code, 0, r.out);
  assert.ok(fs.existsSync(wt), '--keep-worktree 时不该删工作树');
});

test('resume 拒绝未裁决的轮次', () => {
  const { root, dir } = fixture();
  assert.equal(cli(root, 'adopt', dir, '--license', 'own').code, 0);
  const rn = cli(root, 'round', 'new', '--host', 'app', '--card', 't-typecheck-ratchet', '--hypothesis', 'h');
  assert.equal(rn.code, 0, rn.out);
  const g = cli(root, 'worktree', dir, '--dir', path.join(root, 'wt'));
  assert.equal(g.code, 0, g.out);
  assert.equal(cli(root, 'graft', '--round', '1', '--worktree', path.join(root, 'wt')).code, 0);

  const r = cli(root, 'resume', '1');
  assert.notEqual(r.code, 0);
  assert.match(r.out, /accepted/);
});

test('resume --undo：撤回合回并还原 baselineBefore', () => {
  const { root, dir } = fixture();
  acceptedRound(root, dir, 'undo-me');

  const before = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  assert.match(before, /one/);

  const r = cli(root, 'resume', '1', '--keep-worktree');
  assert.equal(r.code, 0, r.out);
  assert.match(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), /undo-me/);

  const dry = cli(root, 'resume', '1', '--undo', '--dry-run');
  assert.equal(dry.code, 0, dry.out);
  assert.match(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), /undo-me/, 'dry-run 不该撤回');

  const u = cli(root, 'resume', '1', '--undo');
  assert.equal(u.code, 0, u.out);
  assert.match(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), /one/, 'undo 后应回到合回前');

  const round = JSON.parse(fs.readFileSync(path.join(root, '.selfgraft', 'rounds', '001', 'round.json'), 'utf8'));
  assert.ok(round.resume?.undone?.at, '应记下 undone');
  assert.equal(round.resume.verified, false);

  const again = cli(root, 'resume', '1', '--undo');
  assert.notEqual(again.code, 0);
  assert.match(again.out, /undo 过/);
});

test('resume 复核失败时整体还原项目目录', () => {
  const { root, dir } = fixture();
  acceptedRound(root, dir, 'five');

  // 项目里加一个只看 notes.txt 的闸门并登记：judge 时它还没出生，resume 复核时它必须过
  const evals = path.join(dir, '.selfgraft', 'evals');
  fs.writeFileSync(path.join(evals, 'guard.mjs'), `import fs from 'node:fs';
const ok = fs.existsSync('notes.txt') && fs.readFileSync('notes.txt', 'utf8').includes('ok');
fs.writeFileSync(process.env.SELFGRAFT_OUT, JSON.stringify({
  evaluator: 'guard', metrics: {},
  gates: [{ name: 'guard.notes', pass: ok, detail: ok ? '' : 'notes.txt 不是 ok' }], artifacts: [],
}));
process.exit(ok ? 0 : 1);
`);
  const pf = path.join(dir, '.selfgraft', 'project.json');
  const project = JSON.parse(fs.readFileSync(pf, 'utf8'));
  project.evals = [...project.evals, 'guard.mjs'];
  fs.writeFileSync(pf, JSON.stringify(project, null, 2));

  fs.writeFileSync(path.join(dir, 'notes.txt'), 'bad');  // 复核会挂

  const r = cli(root, 'resume', '1');
  assert.notEqual(r.code, 0);
  assert.match(r.out, /还原/);
  assert.match(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), /one/, '复核失败后项目文件没还原');

  const round = JSON.parse(fs.readFileSync(path.join(root, '.selfgraft', 'rounds', '001', 'round.json'), 'utf8'));
  assert.ok(!round.resume, '失败的 resume 不该记成已合并');
});
