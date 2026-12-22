import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  donorCodePolicy, registerDonor, loadDonorRegistry, draftCardFromDonor,
  renderCardMarkdown, findDonor,
} from '../lib/donor.mjs';
import { validateCard } from '../lib/card.mjs';
import { readJson } from '../lib/util.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.join(HERE, '..', 'bin', 'selfgraft.mjs');
const SCHEMA = readJson(path.join(HERE, '..', 'schema', 'card.schema.json'));
const OPS = readJson(path.join(HERE, '..', 'ops', 'ops.json'), { ops: [] }).ops;

function cli(root, ...args) {
  const r = spawnSync(process.execPath, [BIN, ...args, '--root', root], {
    encoding: 'utf8', windowsHide: true,
  });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

test('donorCodePolicy：unknown / GPL → idea-only；MIT → code-ok', () => {
  assert.equal(donorCodePolicy('unknown').mode, 'idea-only');
  assert.equal(donorCodePolicy('').mode, 'idea-only');
  assert.equal(donorCodePolicy('gpl').mode, 'idea-only');
  assert.equal(donorCodePolicy('agpl').cardLicense, 'idea-only');
  assert.equal(donorCodePolicy('mit').mode, 'code-ok');
  assert.equal(donorCodePolicy('Apache-2.0').license, 'apache-2.0');
});

test('registerDonor：缺 license 拒绝；unknown 强制 idea-only', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-donor-'));
  try {
    const mirror = path.join(root, 'mirror-lib');
    fs.mkdirSync(mirror);
    fs.writeFileSync(path.join(mirror, 'README.md'), '# x\n');
    assert.throws(() => registerDonor(root, { id: 'x-lib', mirrorPath: 'mirror-lib' }), /license/);
    const { entry } = registerDonor(root, {
      id: 'x-lib', mirrorPath: 'mirror-lib', license: 'unknown', note: 'test',
    });
    assert.equal(entry.mode, 'idea-only');
    assert.equal(entry.cardLicense, 'idea-only');
    const reg = loadDonorRegistry(root);
    assert.equal(reg.donors.length, 1);
    assert.equal(reg.donors[0].id, 'x-lib');
    assert.equal(reg.donors[0].pathAbs, undefined, '登记文件不应持久化绝对路径');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('draftCardFromDonor：idea-only 清空 skeleton；MIT 可保留', () => {
  const ideaDonor = {
    id: 'secret-sauce', url: 'https://example.com/x.git', license: 'unknown', mode: 'idea-only',
  };
  const { card: c1 } = draftCardFromDonor(ideaDonor, {
    id: 't-secret-idea',
    title: '只学思想的闸门隐喻',
    skeleton: 'function steal() { return 1 }\n',
    problem: '外部许可不明时不能粘代码。',
    mechanism: '把外部作品的约束收成可复述规则，整库拷贝一律禁止，只留文字机制。',
  });
  assert.equal(c1.license, 'idea-only');
  assert.equal(c1.skeleton, '');
  const v1 = validateCard(c1, { ops: OPS, schema: SCHEMA });
  assert.ok(v1.ok, v1.errors?.join('; '));

  const mitDonor = {
    id: 'tiny-mit', url: 'https://example.com/tiny.git', license: 'mit', mode: 'code-ok',
  };
  const skel = 'function isPlain(v) {\n  return v !== null && typeof v === "object";\n}\n';
  const { card: c2 } = draftCardFromDonor(mitDonor, {
    id: 't-plain-check',
    title: '朴素对象谓词作前置闸',
    skeleton: skel,
    problem: '配置对象形状不明时容易 silently 走错分支。',
    mechanism: '在读写之前用短谓词确认是 plain object，失败则硬停，而不是整库引入工具包。',
  });
  assert.equal(c2.license, 'mit');
  assert.ok(c2.skeleton.includes('isPlain'));
  const v2 = validateCard(c2, { ops: OPS, schema: SCHEMA });
  assert.ok(v2.ok, v2.errors?.join('; '));
  assert.match(renderCardMarkdown(c2), /t-plain-check/);
});

test('validateCard：GPL + skeleton 拒绝', () => {
  const bad = {
    schema: 1, id: 't-gpl-steal', title: '不该带骨架', donor: 'gpl-thing',
    op: 'op.regression-harness',
    problem: 'GPL 供体不该出可编译骨架。',
    mechanism: '传染性许可只能 idea-only，骨架必须清空，否则合规闸门应拒绝。',
    skeleton: 'export const x = 1\n',
    assumptions: ['许可已标注为 gpl'],
    antipatterns: ['把 GPL 代码粘进 MIT 受体'],
    evidence: { donorMetric: 'gpl donor' },
    license: 'gpl', createdRound: 0,
  };
  const res = validateCard(bad, { ops: OPS, schema: SCHEMA });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => /GPL|skeleton/i.test(e)));
});

test('CLI donor add / list / card（本地 mirror，不联网）', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-donor-cli-'));
  try {
    const mirror = path.join(root, 'vendor', 'mini');
    fs.mkdirSync(mirror, { recursive: true });
    fs.writeFileSync(path.join(mirror, 'readme.txt'), 'mini mit lib\n');
    const add = cli(root, 'donor', 'add',
      '--id', 'mini-mit',
      '--path', path.join('vendor', 'mini'),
      '--license', 'mit',
      '--note', 'fixture');
    assert.equal(add.code, 0, add.out);
    const list = cli(root, 'donor', 'list');
    assert.equal(list.code, 0, list.out);
    assert.match(list.out, /mini-mit/);
    const card = cli(root, 'donor', 'card',
      '--donor', 'mini-mit',
      '--id', 't-mini-predicate',
      '--title', '迷你谓词闸门',
      '--op', 'op.regression-harness',
      '--problem', '外部小库的「先判断再动手」值得做成卡。',
      '--mechanism', '把单一谓词收成可移植机制：先确认输入形状，再继续处理，而不是拷整库。',
      '--out', path.join(root, 't-mini-predicate.md'));
    assert.equal(card.code, 0, card.out);
    assert.ok(fs.existsSync(path.join(root, 't-mini-predicate.md')));
    const d = findDonor(root, 'mini-mit');
    assert.equal(d.license, 'mit');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
