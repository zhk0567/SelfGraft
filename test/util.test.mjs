import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slug, fmtBytes, stamp, parseFrontmatter, dirSize, walkFiles, writeText } from '../lib/util.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

test('slug 压掉连续连字符（"Ted - Talk" → ted-talk）', () => {
  assert.equal(slug('Ted - Talk'), 'ted-talk');
  assert.equal(slug('Clothing - Classification'), 'clothing-classification');
  assert.equal(slug('qq_bot'), 'qq_bot');
  assert.equal(slug('.hidden'), 'hidden');
});

test('fmtBytes 用 1024 进制且保留两位', () => {
  assert.equal(fmtBytes(0), '0 B');
  assert.equal(fmtBytes(999), '999 B');
  assert.equal(fmtBytes(1024), '1.0 KB');
  assert.equal(fmtBytes(1536), '1.5 KB');
  assert.equal(fmtBytes(1024 * 1024 * 3.25), '3.25 MB');
});

test('stamp 是 YYYYMMDD-HHMMSS', () => {
  assert.match(stamp(new Date('2026-11-24T10:20:16')), /^\d{8}-\d{6}$/);
});

test('parseFrontmatter 解析 JSON frontmatter', () => {
  const md = '---\n{"id":"t-x","n":1}\n---\n\n正文\n第二行\n';
  const { meta, body, isFrontmatter } = parseFrontmatter(md);
  assert.deepEqual(meta, { id: 't-x', n: 1 });
  assert.equal(isFrontmatter, true);
  assert.equal(body.trim(), '正文\n第二行');
});

test('parseFrontmatter 无 frontmatter 时整篇当 JSON 读', () => {
  const { meta, body, isFrontmatter } = parseFrontmatter('{"a":1}');
  assert.deepEqual(meta, { a: 1 });
  assert.equal(body, '');
  assert.equal(isFrontmatter, false);
});

test('dirSize/walkFiles 跳过 node_modules', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'sl-util-'));
  try {
    writeText(path.join(dir, 'a.txt'), 'x'.repeat(100));
    writeText(path.join(dir, 'sub', 'b.txt'), 'y'.repeat(50));
    writeText(path.join(dir, 'node_modules', 'c.txt'), 'z'.repeat(1000));
    const files = walkFiles(dir, { depth: 3 }).map((f) => path.relative(dir, f).split(path.sep).join('/'));
    assert.ok(files.includes('a.txt'));
    assert.ok(files.includes('sub/b.txt'));
    assert.ok(!files.some((f) => f.startsWith('node_modules/')));
    assert.equal(dirSize(dir), 150);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
