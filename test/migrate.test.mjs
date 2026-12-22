import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { rewriteLegacyText, migrateWorkspace, planMigrate, LEGACY_DIR, CURRENT_DIR } from '../lib/migrate.mjs';

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'selfgraft-migrate-'));
}

test('rewriteLegacyText 只改环境变量与目录字面量', () => {
  const src = 'SELFLOOP_OUT=.selfloop/evals x; SelfLoop stays';
  const out = rewriteLegacyText(src);
  assert.equal(out, 'SELFGRAFT_OUT=.selfgraft/evals x; SelfLoop stays');
});

test('migrate：中央与项目 .selfloop 一并改名并改写评价脚本', () => {
  const root = tmp();
  const central = path.join(root, LEGACY_DIR);
  fs.mkdirSync(path.join(central, 'rounds', '001'), { recursive: true });
  fs.writeFileSync(path.join(central, 'lessons.md'), '# lessons\n');
  fs.writeFileSync(path.join(central, 'index.json'), '{"schema":1,"projects":[]}\n');

  const proj = path.join(root, 'demo-app');
  fs.mkdirSync(path.join(proj, LEGACY_DIR, 'evals'), { recursive: true });
  fs.writeFileSync(
    path.join(proj, LEGACY_DIR, 'project.json'),
    JSON.stringify({ schema: 1, id: 'demo-app', root: proj, level: 'L2' }, null, 2),
  );
  fs.writeFileSync(
    path.join(proj, LEGACY_DIR, 'evals', 'budget.mjs'),
    'const out = process.env.SELFLOOP_OUT;\nconst skip = /.selfloop/;\n',
  );

  const plan = planMigrate(root);
  assert.equal(plan.central, 'rename');
  assert.equal(plan.projects[0].action, 'rename');

  const result = migrateWorkspace(root, { force: false });
  assert.equal(result.central.action, 'renamed');
  assert.equal(result.projects[0].action, 'renamed');
  assert.ok(fs.existsSync(path.join(root, CURRENT_DIR, 'rounds', '001')));
  assert.ok(!fs.existsSync(path.join(root, LEGACY_DIR)));
  assert.ok(fs.existsSync(path.join(proj, CURRENT_DIR, 'project.json')));
  assert.ok(!fs.existsSync(path.join(proj, LEGACY_DIR)));

  const evalSrc = fs.readFileSync(path.join(proj, CURRENT_DIR, 'evals', 'budget.mjs'), 'utf8');
  assert.match(evalSrc, /SELFGRAFT_OUT/);
  assert.match(evalSrc, /\.selfgraft/);
  assert.doesNotMatch(evalSrc, /SELFLOOP_/);
});

test('migrate --force：中央已有新目录时合并且不覆盖', () => {
  const root = tmp();
  fs.mkdirSync(path.join(root, CURRENT_DIR), { recursive: true });
  fs.writeFileSync(path.join(root, CURRENT_DIR, 'log.jsonl'), '{"cmd":"report"}\n');
  fs.mkdirSync(path.join(root, LEGACY_DIR, 'rounds', '001'), { recursive: true });
  fs.writeFileSync(path.join(root, LEGACY_DIR, 'lessons.md'), '- old\n');
  fs.writeFileSync(path.join(root, LEGACY_DIR, 'log.jsonl'), '{"cmd":"old"}\n');

  const result = migrateWorkspace(root, { force: true });
  assert.equal(result.central.action, 'merged');
  assert.ok(fs.existsSync(path.join(root, CURRENT_DIR, 'rounds', '001')));
  assert.ok(fs.existsSync(path.join(root, CURRENT_DIR, 'lessons.md')));
  // 已有 log.jsonl 不被旧文件覆盖
  assert.equal(fs.readFileSync(path.join(root, CURRENT_DIR, 'log.jsonl'), 'utf8'), '{"cmd":"report"}\n');
});
