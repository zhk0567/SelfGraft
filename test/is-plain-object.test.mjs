import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPlainObject } from '../lib/is-plain-object.mjs';

test('isPlainObject：只认朴素对象', () => {
  assert.equal(isPlainObject({ a: 1 }), true);
  assert.equal(isPlainObject(Object.create(null)), true);
  assert.equal(isPlainObject(null), false);
  assert.equal(isPlainObject([1]), false);
  assert.equal(isPlainObject(new Date()), false);
});
