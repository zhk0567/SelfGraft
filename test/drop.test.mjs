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
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'selfgraft-drop-'));
  const dir = path.join(root, 'dead-project');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'),
    '<!DOCTYPE html><html><head><title>废案</title></head><body>ok</body></html>');
  return { root, dir };
}

test('drop 只打标记，不删任何文件', () => {
  const { root, dir } = fixture();
  assert.equal(cli(root, 'adopt', dir, '--license', 'own').code, 0);
  const r = cli(root, 'drop', dir, '--reason', '用户确认废案');
  assert.equal(r.code, 0, r.out);

  assert.ok(fs.existsSync(path.join(dir, 'index.html')), '项目文件不该被删');
  assert.ok(fs.existsSync(path.join(dir, '.selfgraft', 'project.json')), '.selfgraft 也该留着');

  const p = JSON.parse(fs.readFileSync(path.join(dir, '.selfgraft', 'project.json'), 'utf8'));
  assert.equal(p.dropped, true);
  assert.equal(p.dropReason, '用户确认废案');

  const idx = JSON.parse(fs.readFileSync(path.join(root, '.selfgraft', 'index.json'), 'utf8'));
  const entry = idx.projects.find((x) => x.id === 'dead-project');
  assert.equal(entry.adopted, false, 'index 里应标成未在循环内');
});

test('drop 之后 report 不再把项目算进 adopt 数', () => {
  const { root, dir } = fixture();
  assert.equal(cli(root, 'adopt', dir, '--license', 'own').code, 0);
  assert.equal(cli(root, 'drop', dir).code, 0);
  const r = cli(root, 'report');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /adopt 0/);
});

test('重复 drop 需要 --force', () => {
  const { root, dir } = fixture();
  assert.equal(cli(root, 'adopt', dir, '--license', 'own').code, 0);
  assert.equal(cli(root, 'drop', dir).code, 0);
  const again = cli(root, 'drop', dir);
  assert.notEqual(again.code, 0, '重复 drop 应该被拒');
  assert.match(again.out, /已经在循环外/);
  assert.equal(cli(root, 'drop', dir, '--force').code, 0);
});
