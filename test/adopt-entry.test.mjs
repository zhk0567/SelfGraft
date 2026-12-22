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

test('adopt 静态页只写相对 entry，不写本机绝对 target', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-adopt-entry-'));
  const dir = path.join(root, 'site');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>demo</title></head><body><h1>hi</h1></body></html>');
  const r = cli(root, 'adopt', dir, '--license', 'mit', '--target', 'index.html');
  assert.equal(r.code, 0, r.out);
  const p = JSON.parse(fs.readFileSync(path.join(dir, '.selfgraft', 'project.json'), 'utf8'));
  assert.equal(p.entry, 'index.html');
  assert.equal(p.target, undefined, '不应再写入绝对 target');
  assert.ok(typeof p.budgets.bytes === 'number' && p.budgets.bytes >= 8192);
  // root 仍是本机绝对路径（运行时定位用）；可移植字段是 entry
  assert.match(p.root, /site$/);
});
