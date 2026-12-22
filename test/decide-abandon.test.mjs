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

test('decide abandon：draft 轮次可直接放弃，不必先 judge', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'selfgraft-abandon-'));
  const dir = path.join(root, 'app');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><title>x</title><meta name="viewport" content="width=device-width">');
  assert.equal(cli(root, 'adopt', dir, '--license', 'own').code, 0);
  assert.equal(cli(root, 'round', 'new', '--host', 'app', '--card', 't-suite-gate', '--hypothesis', '误开').code, 0);

  const keep = cli(root, 'decide', '1', 'keep');
  assert.notEqual(keep.code, 0);
  assert.match(keep.out, /只能 abandon/);

  const ab = cli(root, 'decide', '1', 'abandon', '--note', '误开');
  assert.equal(ab.code, 0, ab.out);

  const round = JSON.parse(fs.readFileSync(path.join(root, '.selfgraft', 'rounds', '001', 'round.json'), 'utf8'));
  assert.equal(round.status, 'abandoned');
  assert.equal(round.decision.fromStatus, 'draft');
  assert.match(fs.readFileSync(path.join(root, '.selfgraft', 'lessons.md'), 'utf8'), /abandon/);
});
