import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveLang, t, usageText, getLang } from '../lib/i18n.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, '..', 'bin', 'selfgraft.mjs');

test('resolveLang：默认 zh，--lang en / SELFGRAFT_LANG 切英文', () => {
  resolveLang({ opts: {} });
  assert.equal(getLang(), 'zh');
  resolveLang({ opts: { lang: 'en' } });
  assert.equal(getLang(), 'en');
  assert.match(usageText('9.9.9'), /Usage: selfgraft/);
  assert.match(t('unknownCmd', 'nope'), /Unknown command nope/);
  resolveLang({ opts: { lang: 'zh' } });
  assert.match(t('unknownCmd', 'nope'), /未知命令/);
});

test('CLI --lang en：help 与未知命令为英文', () => {
  const help = spawnSync(process.execPath, [CLI, 'help', '--lang', 'en'], {
    encoding: 'utf8', windowsHide: true,
  });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Usage: selfgraft/);
  assert.match(help.stdout, /cross-project self-iteration/);

  const bad = spawnSync(process.execPath, [CLI, 'not-a-cmd', '--lang', 'en'], {
    encoding: 'utf8', windowsHide: true,
  });
  assert.equal(bad.status, 2);
  assert.match(`${bad.stderr}${bad.stdout}`, /Unknown command not-a-cmd/);
});
