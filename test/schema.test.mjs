import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateSchema } from '../lib/schema.mjs';
import { readJson } from '../lib/util.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');

test('required / type / enum', () => {
  const s = { type: 'object', required: ['a'], properties: { a: { type: 'string', enum: ['x'] }, b: { type: 'number' } } };
  assert.deepEqual(validateSchema(s, { a: 'x' }), []);
  assert.ok(validateSchema(s, {}).length > 0, '缺 required 要报错');
  assert.match(validateSchema(s, { a: 'y' }).join('\n'), /枚举|enum|y/);
  assert.ok(validateSchema(s, { a: 'x', b: 'str' }).length > 0, '类型不符要报错');
});

test('pattern / minLength / minItems / additionalProperties', () => {
  const s = {
    type: 'object',
    properties: {
      id: { type: 'string', pattern: '^t-[a-z]+$' },
      title: { type: 'string', minLength: 4 },
      list: { type: 'array', minItems: 1, items: { type: 'string' } },
    },
  };
  assert.deepEqual(validateSchema(s, { id: 't-abc', title: 'abcd', list: ['a'] }), []);
  assert.equal(validateSchema(s, { id: 'nope' }).length, 1);
  assert.equal(validateSchema(s, { title: 'ab' }).length, 1);
  assert.equal(validateSchema(s, { list: [] }).length, 1);
  assert.equal(validateSchema(s, { list: [1] }).length, 1);

  const closed = { type: 'object', properties: { a: {} }, additionalProperties: false };
  assert.deepEqual(validateSchema(closed, { a: 1 }), []);
  assert.equal(validateSchema(closed, { zz: 1 }).length, 1);
});

test('project.schema.json 接受中文 id（"杂"），拒绝非法 kind/level', () => {
  const schema = readJson(path.join(repo, 'schema', 'project.schema.json'));
  const base = {
    schema: 1, id: '杂', name: '杂', root: 'C:\\work\\杂',
    kind: 'static-site', level: 'L2', license: 'own',
  };
  assert.deepEqual(validateSchema(schema, base), [], validateSchema(schema, base).join('\n'));
  assert.ok(validateSchema(schema, { ...base, id: '' }).length > 0);
  assert.ok(validateSchema(schema, { ...base, level: 'L9' }).length > 0);
  assert.ok(validateSchema(schema, { ...base, kind: 'cobol' }).length > 0);
});

test('card.schema.json 的基本约束（problem≥8、mechanism≥20、evidence.donorMetric 是字符串）', () => {
  const schema = readJson(path.join(repo, 'schema', 'card.schema.json'));
  const card = {
    schema: 1, id: 't-demo', title: '示例卡片', donor: 'echo', donorPath: 'C:\\work\\echo',
    op: 'op.visual-material',
    problem: '页面切换时文字互相压住',
    mechanism: '按 y 轴排序后两两判矩形重叠，重叠面积超过阈值即算碰撞',
    assumptions: ['文字节点的 rect 能代表可见区域'],
    antipatterns: ['用截图 diff 代替几何量，阈值很难稳'],
    evidence: { donorMetric: 'collisions=0 / textRects=399' },
    license: 'idea-only', createdRound: 1,
  };
  assert.deepEqual(validateSchema(schema, card), [], validateSchema(schema, card).join('\n'));
  assert.ok(validateSchema(schema, { ...card, assumptions: [] }).length > 0);
  assert.ok(validateSchema(schema, { ...card, id: 'T-Bad' }).length > 0);
  assert.ok(validateSchema(schema, { ...card, mechanism: '太短' }).length > 0);
});
