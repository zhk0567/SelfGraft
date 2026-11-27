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

function repoFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'selfgraft-wt-'));
  const dir = path.join(root, 'app');
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'app', version: '1.0.0' }));
  fs.writeFileSync(path.join(dir, 'src', 'main.ts'), 'export const a = 1;\n');
  fs.writeFileSync(path.join(dir, 'index.html'), '<!DOCTYPE html><html><head><title>fixture</title></head><body><h1>x</h1></body></html>');
  git(dir, ['init', '-q']);
  git(dir, ['-c', 'user.email=t@e', '-c', 'user.name=t', 'add', '.']);
  git(dir, ['-c', 'user.email=t@e', '-c', 'user.name=t', 'commit', '-qm', 'init']);
  return { root, dir };
}

test('worktree：带上未提交改动 + untracked 源码，过滤大文件，依赖用联接', () => {
  const { root, dir } = repoFixture();
  fs.writeFileSync(path.join(dir, 'src', 'main.ts'), 'export const a = 2;\n'); // tracked 改动
  fs.writeFileSync(path.join(dir, 'src', 'extra.ts'), 'export const b = 3;\n'); // untracked 源码
  fs.writeFileSync(path.join(dir, 'big.js'), Buffer.alloc(6 * 1024 * 1024)); // 超大，应跳过
  fs.mkdirSync(path.join(dir, 'node_modules', 'typescript'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'node_modules', 'typescript', 'package.json'), '{}');

  assert.equal(cli(root, 'adopt', dir, '--license', 'own').code, 0);

  const wt = path.join(root, 'wt');
  const r = cli(root, 'worktree', dir, '--dir', wt);
  assert.equal(r.code, 0, r.out);

  assert.equal(fs.readFileSync(path.join(wt, 'src', 'main.ts'), 'utf8'), 'export const a = 2;\n', '未提交改动没带过去');
  assert.ok(fs.existsSync(path.join(wt, 'src', 'extra.ts')), 'untracked 源码没带过去');
  assert.ok(!fs.existsSync(path.join(wt, 'big.js')), '大文件应该被跳过');
  assert.ok(fs.existsSync(path.join(wt, 'node_modules', 'typescript', 'package.json')), 'node_modules 应该链接过去');

  const rm = cli(root, 'worktree', dir, '--remove', '--dir', wt);
  assert.equal(rm.code, 0, rm.out);
  assert.ok(!fs.existsSync(wt), '工作树没删掉');
  assert.ok(fs.existsSync(path.join(dir, 'node_modules', 'typescript', 'package.json')), '删工作树时把主目录依赖删了');
});

test('worktree 对非 git 目录直接拒绝', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'selfgraft-wt-plain-'));
  const dir = path.join(root, 'plain');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), '<!DOCTYPE html><html><head><title>p</title></head><body><h1>p</h1></body></html>');
  assert.equal(cli(root, 'adopt', dir, '--license', 'own').code, 0);
  const r = cli(root, 'worktree', dir, '--dir', path.join(root, 'wt'));
  assert.notEqual(r.code, 0);
  assert.match(r.out, /git/);
});
