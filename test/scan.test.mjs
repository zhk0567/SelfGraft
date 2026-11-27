import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { scanProject } from '../lib/scan.mjs';
import { writeText } from '../lib/util.mjs';

function fixture(files) {
  const dir = mkdtempSync(path.join(tmpdir(), 'sl-scan-'));
  for (const [name, content] of Object.entries(files)) writeText(path.join(dir, name), content);
  return dir;
}

test('顶层单个 html → single-file-static，target 指向它', () => {
  const dir = fixture({ 'a.html': '<!doctype html>' });
  try {
    const s = scanProject(dir);
    assert.equal(s.kind, 'single-file-static');
    assert.equal(path.basename(s.target), 'a.html');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('多个 html → static-site，target 指向最大的那个（不受 readdir 顺序影响）', () => {
  const dir = fixture({ 'small.html': 'x'.repeat(10), 'big.html': 'y'.repeat(200), 'mid.html': 'z'.repeat(80) });
  try {
    const s = scanProject(dir);
    assert.equal(s.kind, 'static-site');
    assert.equal(path.basename(s.target), 'big.html');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('package.json 带 vite → web-vite', () => {
  const dir = fixture({ 'package.json': JSON.stringify({ name: 'x', devDependencies: { vite: '^5' } }) });
  try {
    assert.equal(scanProject(dir).kind, 'web-vite');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('package.json 带 electron 依赖 → electron', () => {
  const dir = fixture({ 'package.json': JSON.stringify({ name: 'x', devDependencies: { electron: '^30' } }) });
  try {
    assert.equal(scanProject(dir).kind, 'electron');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('代码在子目录里也不能误判成 docs-only', () => {
  const dir = fixture({ 'README.md': '# hi' });
  try {
    writeText(path.join(dir, 'app', 'src', 'main.ts'), 'export const a = 1;\n');
    writeText(path.join(dir, 'app', 'package.json'), JSON.stringify({ name: 'app' }));
    assert.equal(scanProject(dir).kind, 'node');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('只有文档 → docs-only', () => {
  const dir = fixture({ 'README.md': '# hi', 'notes.txt': 'x' });
  try {
    assert.equal(scanProject(dir).kind, 'docs-only');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('python 项目（requirements.txt）→ python', () => {
  const dir = fixture({ 'requirements.txt': 'fastapi\n', 'main.py': 'print(1)\n' });
  try {
    assert.equal(scanProject(dir).kind, 'python');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('空目录 → unknown 且 level 不高于 L1', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'sl-empty-'));
  try {
    const s = scanProject(dir);
    assert.equal(s.kind, 'unknown');
    assert.ok(['L0', 'L1'].includes(s.level));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
