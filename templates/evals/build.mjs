/**
 * 构建适配器（模板）
 * 环境变量：SELFGRAFT_BUILD（命令）、SELFGRAFT_ROOT（cwd）、SELFGRAFT_OUT、SELFGRAFT_BUDGETS
 * 没配 build 命令 = 环境错误（exit 2），不是项目缺陷。
 */
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

const root = process.env.SELFGRAFT_ROOT;
const cmd = process.env.SELFGRAFT_BUILD || '';
const out = process.env.SELFGRAFT_OUT;
const budgets = JSON.parse(process.env.SELFGRAFT_BUDGETS || '{}');

if (!out) { console.error('缺少 SELFGRAFT_OUT'); process.exit(2); }
if (!cmd) { console.error('project.json 里没有 build 命令'); process.exit(2); }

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
  name: 'build.exit',
  pass: code === 0,
  detail: code === 0 ? `${cmd} ok` : `${cmd} → ${timedOut ? '超时' : 'exit ' + code}`,
}];
if (typeof budgets.buildSeconds === 'number') {
  gates.push({
    name: 'budget.buildSeconds',
    pass: ms <= budgets.buildSeconds * 1000,
    detail: `${(ms / 1000).toFixed(1)}s / ${budgets.buildSeconds}s`,
  });
}

fs.writeFileSync(out, JSON.stringify({
  evaluator: 'build',
  metrics: { buildMs: ms, buildExit: code },
  gates,
  artifacts: [],
  notes: timedOut ? ['构建超时'] : [],
}, null, 2));

if (code !== 0) {
  console.error(String(r.stderr || r.stdout || '').trim().split(/\r?\n/).slice(-15).join('\n'));
}
process.exit(gates.every((g) => g.pass) ? 0 : 1);
