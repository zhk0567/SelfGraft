/**
 * 测试适配器（模板）
 * 环境变量：SELFGRAFT_TEST（命令）、SELFGRAFT_ROOT、SELFGRAFT_OUT
 * 没配 test 命令 = 环境错误（exit 2）。测试存在但失败 = exit 1。
 */
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

const root = process.env.SELFGRAFT_ROOT;
const cmd = process.env.SELFGRAFT_TEST || '';
const out = process.env.SELFGRAFT_OUT;

if (!out) { console.error('缺少 SELFGRAFT_OUT'); process.exit(2); }
if (!cmd) { console.error('project.json 里没有 test 命令'); process.exit(2); }

const t = Date.now();
const r = spawnSync(cmd, {
  cwd: root,
  shell: true,
  encoding: 'utf8',
  timeout: 600000,
  windowsHide: true,
  maxBuffer: 16 * 1024 * 1024,
});
const ms = Date.now() - t;
const timedOut = Boolean(r.error && /ETIMEDOUT|timed out/i.test(String(r.error.message)));
const code = timedOut ? 124 : (r.status ?? (r.error ? 1 : 0));

const gates = [{
  name: 'test.exit',
  pass: code === 0,
  detail: code === 0 ? `${cmd} ok` : `${cmd} → ${timedOut ? '超时' : 'exit ' + code}`,
}];

fs.writeFileSync(out, JSON.stringify({
  evaluator: 'test',
  metrics: { testMs: ms, testExit: code },
  gates,
  artifacts: [],
}, null, 2));

if (code !== 0) {
  console.error(String(r.stderr || r.stdout || '').trim().split(/\r?\n/).slice(-15).join('\n'));
}
process.exit(gates.every((g) => g.pass) ? 0 : 1);
