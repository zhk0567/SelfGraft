import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveTarget } from '../lib/project.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BUDGET = path.join(HERE, '..', 'templates', 'evals', 'budget.mjs');

function runBudget(dir, target, budgets) {
  const out = path.join(dir, 'out.json');
  const r = spawnSync(process.execPath, [BUDGET], {
    encoding: 'utf8',
    env: {
      ...process.env,
      SELFGRAFT_ROOT: dir,
      SELFGRAFT_TARGET: target || '',
      SELFGRAFT_OUT: out,
      SELFGRAFT_BUDGETS: JSON.stringify(budgets),
    },
  });
  return { code: r.status, out: `${r.stdout}${r.stderr}`, json: fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : null };
}

test('budget.bytes 超限时硬失败', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-budget-'));
  const html = path.join(dir, 'index.html');
  fs.writeFileSync(html, '<!doctype html><title>x</title>'.padEnd(2000, 'x'));
  const pass = runBudget(dir, html, { bytes: 100000 });
  assert.equal(pass.code, 0, pass.out);
  const fail = runBudget(dir, html, { bytes: 100 });
  assert.equal(fail.code, 1, fail.out);
  assert.match(fail.out, /budget\.bytes/);
  assert.equal(fail.json.gates.find((g) => g.name === 'budget.bytes').pass, false);
});

test('budget.files 可作硬闸', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-budget-files-'));
  fs.writeFileSync(path.join(dir, 'a.txt'), 'a');
  fs.writeFileSync(path.join(dir, 'b.txt'), 'b');
  const fail = runBudget(dir, '', { files: 1 });
  assert.equal(fail.code, 1, fail.out);
  assert.equal(fail.json.gates.find((g) => g.name === 'budget.files').pass, false);
});

test('resolveTarget 优先相对 entry，不依赖绝对 target', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-entry-'));
  const html = path.join(dir, 'page.html');
  fs.writeFileSync(html, '<!doctype html><title>t</title>');
  const abs = resolveTarget({ entry: 'page.html', root: dir }, dir);
  assert.equal(abs, html);
  const viaAbs = resolveTarget({ target: html, root: dir }, dir);
  assert.equal(viaAbs, html);
});
