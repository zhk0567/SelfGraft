import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveProject } from '../lib/project.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.join(HERE, '..', 'bin', 'selfgraft.mjs');

function cli(root, ...args) {
  const r = spawnSync(process.execPath, [BIN, ...args, '--root', root], {
    encoding: 'utf8', windowsHide: true,
  });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

test('resolveProject：adopt --id 与扫描 slug 不一致时仍可按画像 id 解析', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-resolve-id-'));
  try {
    const dir = path.join(root, 'NyxLike');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({
      name: 'nyx-like', type: 'module', scripts: { test: 'node -e "process.exit(0)"' },
    }));
    const a = cli(root, 'adopt', dir, '--id', 'nyx-viz-like', '--license', 'own');
    assert.equal(a.code, 0, a.out);
    // init 会用 slug(NyxLike)=nyxlike 写 index，但画像 id 仍是 nyx-viz-like
    const i = cli(root, 'init');
    assert.equal(i.code, 0, i.out);
    const { project, dir: resolved } = resolveProject('nyx-viz-like', root);
    assert.equal(project.id, 'nyx-viz-like');
    assert.equal(path.resolve(resolved), path.resolve(dir));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('init 会把 adopt 的 id 写回 index.json', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-init-overlay-'));
  try {
    const dir = path.join(root, 'FooBar');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><title>x</title><body>hi</body>');
    assert.equal(cli(root, 'adopt', dir, '--id', 'custom-foo', '--license', 'mit').code, 0);
    assert.equal(cli(root, 'init').code, 0);
    const idx = JSON.parse(fs.readFileSync(path.join(root, '.selfgraft', 'index.json'), 'utf8'));
    const hit = idx.projects.find((p) => p.root === dir || path.resolve(p.root) === path.resolve(dir));
    assert.ok(hit, 'index 应含该目录');
    assert.equal(hit.id, 'custom-foo');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('init 保留浅扫描看不到的嵌套 adopt', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-init-nested-'));
  try {
    const nested = path.join(root, 'pkg', 'app');
    fs.mkdirSync(nested, { recursive: true });
    fs.writeFileSync(path.join(nested, 'index.html'), '<!doctype html><title>n</title><body>hi</body>');
    assert.equal(cli(root, 'adopt', nested, '--id', 'nested-app', '--license', 'mit').code, 0);
    assert.equal(cli(root, 'init').code, 0);
    const idx = JSON.parse(fs.readFileSync(path.join(root, '.selfgraft', 'index.json'), 'utf8'));
    const hit = idx.projects.find((p) => p.id === 'nested-app');
    assert.ok(hit, '嵌套 adopt 不应被 init 丢掉');
    assert.equal(path.resolve(hit.root), path.resolve(nested));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
