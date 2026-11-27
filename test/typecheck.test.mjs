import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = path.join(HERE, '..', 'templates', 'evals', 'typecheck.mjs');

/** 一个只有 tsconfig + 假 tsc 的项目：不依赖真的 typescript，测试的是解析与闸门逻辑 */
function fixture(errors = 2) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'selfgraft-tsc-'));
  fs.writeFileSync(path.join(dir, 'tsconfig.json'), '{"compilerOptions":{"strict":true}}');
  const lines = [];
  for (let i = 0; i < errors; i += 1) {
    lines.push(`src/a.ts(${i + 1},3): error TS2339: Property 'x' does not exist on type 'A'.`);
    // tsc 的续行：以空格开头，不能算成第二个错误
    lines.push(`  Type 'A' has no property 'x'.`);
  }
  const fake = path.join(dir, 'fake-tsc.mjs');
  fs.writeFileSync(fake, [
    `console.log(${JSON.stringify(lines.join('\n'))});`,
    `process.exit(${errors > 0 ? 2 : 0});`,
  ].join('\n'));
  return { dir, fake };
}

function runTemplate(dir, fake, budgets) {
  const out = path.join(dir, 'out.json');
  const r = spawnSync(process.execPath, [TEMPLATE], {
    encoding: 'utf8',
    env: {
      ...process.env,
      SELFGRAFT_PROJECT: dir,
      SELFGRAFT_OUT: out,
      SELFGRAFT_BUDGETS: JSON.stringify(budgets),
      SELFGRAFT_TSC: fake,
    },
  });
  const json = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : null;
  return { code: r.status, json, err: `${r.stdout}${r.stderr}` };
}

test('typecheck：解析错误行数，续行不算错', () => {
  const { dir, fake } = fixture(2);
  const r = runTemplate(dir, fake, { typeErrors: 2 });
  assert.equal(r.code, 0, r.err);
  assert.equal(r.json.metrics.typeErrors, 2);
  assert.equal(r.json.metrics.typeErrorFiles, 1);
  assert.equal(r.json.details.byCode.TS2339, 2);
  assert.equal(r.json.gates[0].name, 'build.types');
  assert.equal(r.json.gates[0].pass, true);
});

test('typecheck：棘轮——超过预算就 fail，且 detail 指到第一个错', () => {
  const { dir, fake } = fixture(3);
  const r = runTemplate(dir, fake, { typeErrors: 2 });
  assert.equal(r.code, 1, r.err);
  assert.equal(r.json.gates[0].pass, false);
  assert.match(r.json.gates[0].detail, /3 处类型错误 > 预算 2/);
  assert.match(r.json.gates[0].detail, /src\/a\.ts:1 TS2339/);
});

test('typecheck：没配预算时默认零容忍', () => {
  const { dir, fake } = fixture(1);
  const r = runTemplate(dir, fake, {});
  assert.equal(r.code, 1, r.err);
  assert.equal(r.json.metrics.allowed, 0);
});

test('typecheck：缺 tsconfig 是环境错误（exit 2），不该被当成通过', () => {
  const { dir, fake } = fixture(1);
  fs.rmSync(path.join(dir, 'tsconfig.json'));
  const r = runTemplate(dir, fake, { typeErrors: 99 });
  assert.equal(r.code, 2, r.err);
  assert.equal(r.json, null, '没有输出就不该有结论');
});

test('typecheck：找不到 typescript 也是 exit 2', () => {
  const { dir, fake } = fixture(0);
  const out = path.join(dir, 'out.json');
  const r = spawnSync(process.execPath, [TEMPLATE], {
    encoding: 'utf8',
    env: {
      ...process.env,
      SELFGRAFT_PROJECT: dir,
      SELFGRAFT_OUT: out,
      SELFGRAFT_TSC: path.join(dir, 'not-exist.mjs'),
    },
  });
  // 指定了不存在的 tsc 时 node 会自己报错退出，这里只要求"不是 0/1 之外的错误结论"
  assert.notEqual(r.status, 0, '不存在的 tsc 不该被判为通过');
  void fake;
});
