/**
 * 类型契约（模板）：把 `tsc --noEmit` 变成可数的闸门
 *
 * 为什么用"棘轮"而不是"零错误"：
 *   老项目一开 strict 就有几十处既存错误。零容忍的结果是闸门永远红着，
 *   红的闸门等于没有闸门（见 DECISIONS.md D14/D15）。所以默认比 baseline 计数，
 *   只允许"不比上次多"，每修一批就把 budgets.typeErrors 收紧一档。
 *
 * 环境变量：
 *   SELFGRAFT_PROJECT   项目根目录（必给）
 *   SELFGRAFT_OUT       产物文件路径（必给）
 *   SELFGRAFT_BUDGETS   project.budgets 的 JSON（可选，读 typeErrors）
 *   SELFGRAFT_TSCONFIG  相对项目根的 tsconfig 路径，默认 tsconfig.json
 *   SELFGRAFT_TSC_ARGS  额外参数（按空格切分），默认 --noEmit -p <tsconfig>
 *   SELFGRAFT_TSC       直接指定 tsc 入口（js 文件或可执行文件）
 *
 * exit: 0 pass / 1 fail / 2 环境错误（没装 typescript / 没有 tsconfig）
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const out = process.env.SELFGRAFT_OUT;
const project = process.env.SELFGRAFT_PROJECT || process.cwd();
if (!out) { console.error('缺少 SELFGRAFT_OUT'); process.exit(2); }

let budgets = {};
try { budgets = JSON.parse(process.env.SELFGRAFT_BUDGETS || '{}') || {}; } catch { budgets = {}; }
const maxErrors = Number.isInteger(budgets.typeErrors) ? budgets.typeErrors : 0;

const tsconfig = process.env.SELFGRAFT_TSCONFIG || 'tsconfig.json';
if (!fs.existsSync(path.join(project, tsconfig))) {
  console.error(`找不到 ${tsconfig}（SELFGRAFT_TSCONFIG 可指定）`);
  process.exit(2);
}

function resolveTsc() {
  if (process.env.SELFGRAFT_TSC) return { cmd: process.execPath, pre: [process.env.SELFGRAFT_TSC] };
  const local = path.join(project, 'node_modules', 'typescript', 'bin', 'tsc');
  if (fs.existsSync(local)) return { cmd: process.execPath, pre: [local] };
  const probe = spawnSync('tsc --version', { shell: true, encoding: 'utf8' });
  if (probe.status === 0) return { cmd: 'tsc', pre: [] };
  return null;
}

const tsc = resolveTsc();
if (!tsc) {
  console.error('找不到 typescript。装到项目里（npm i -D typescript）或设 SELFGRAFT_TSC=<tsc.js 路径>');
  process.exit(2);
}

const args = process.env.SELFGRAFT_TSC_ARGS
  ? process.env.SELFGRAFT_TSC_ARGS.split(/\s+/).filter(Boolean)
  : ['--noEmit', '-p', tsconfig];
if (args.includes('-p') === false && args.every((a) => !a.startsWith('-p'))) {
  // 用户自定义参数时也保证有项目入口
  if (!args.some((a) => a.startsWith('--project') || a === '-p')) args.push('-p', tsconfig);
}

const t0 = Date.now();
const r = spawnSync(tsc.cmd, [...tsc.pre, ...args], {
  cwd: project, encoding: 'utf8', timeout: 180000, shell: false,
  env: process.env,
});
const ms = Date.now() - t0;
const stdout = r.stdout || '';
const stderr = r.stderr || '';
const raw = `${stdout}${stderr}`;

// tsc 的错误行形如 `src/a.ts(12,5): error TS2339: ...`；续行以空格开头，不算新错误
const errors = [];
const files = new Set();
for (const line of raw.split(/\r?\n/)) {
  const m = line.match(/^(.*?)\((\d+),(\d+)\):\s+error\s+TS(\d+):\s*(.*)$/);
  if (m) {
    files.add(m[1]);
    errors.push({ file: m[1].replace(/\\/g, '/'), line: Number(m[2]), col: Number(m[3]), code: `TS${m[4]}`, message: m[5].slice(0, 300) });
    continue;
  }
  const m2 = line.match(/^error\s+TS(\d+):\s*(.*)$/);
  if (m2) errors.push({ file: '(project)', line: 0, col: 0, code: `TS${m2[1]}`, message: m2[2].slice(0, 300) });
}

if (r.error?.code === 'ETIMEDOUT' || r.signal) {
  fs.writeFileSync(out, JSON.stringify({
    evaluator: 'typecheck',
    metrics: { typeErrors: 0, typeErrorFiles: 0, tscMs: ms },
    gates: [{ name: 'build.types', pass: false, detail: `tsc 超时/被终止（${r.signal || 'timeout'}）` }],
    artifacts: [],
    details: [],
    notes: ['超时无法定位到具体文件，建议先手动跑一次 tsc 看耗时'],
  }, null, 2));
  console.error(JSON.stringify({ typeErrors: 0, timedOut: true }));
  process.exit(1);
}

// tsc 非零退出但一条错误都没解析出来 = tsc 自己崩了（路径错、依赖缺失、版本不兼容），
// 这不是「0 处类型错误」，必须报环境错误，否则闸门会把崩溃读成通过。
if (r.status !== 0 && errors.length === 0 && !/error\s+TS\d+/.test(raw)) {
  fs.writeFileSync(out, JSON.stringify({
    evaluator: 'typecheck',
    metrics: { typeErrors: 0, typeErrorFiles: 0, tscMs: ms },
    gates: [{ name: 'build.types', pass: false, detail: `tsc 异常退出（exit ${r.status}）且没有错误输出，无法判定` }],
    artifacts: [],
    details: [],
    notes: [`stderr: ${(raw || '').trim().split(/\r?\n/).slice(-4).join(' | ').slice(0, 400)}`],
  }, null, 2));
  console.error(JSON.stringify({ envError: true, exit: r.status }));
  process.exit(2);
}

const pass = errors.length <= maxErrors;
const byCode = {};
for (const e of errors) byCode[e.code] = (byCode[e.code] || 0) + 1;

fs.writeFileSync(out, JSON.stringify({
  evaluator: 'typecheck',
  metrics: {
    typeErrors: errors.length,
    typeErrorFiles: files.size,
    allowed: maxErrors,
    tscMs: ms,
  },
  gates: [{
    name: 'build.types',
    pass,
    detail: pass
      ? (maxErrors > 0 ? `${errors.length} ≤ ${maxErrors}（棘轮预算）` : '')
      : `${errors.length} 处类型错误 > 预算 ${maxErrors}；首个：${errors[0]?.file}:${errors[0]?.line} ${errors[0]?.code}`,
  }],
  artifacts: [],
  details: { byCode, samples: errors.slice(0, 12) },
  notes: [
    '棘轮（ratchet）：budgets.typeErrors 是允许的既存错误上限，只该往下调，不该往上调。',
    `本次命令：${tsc.cmd} ${[...tsc.pre, ...args].join(' ')}`,
  ],
}, null, 2));

console.error(JSON.stringify({ typeErrors: errors.length, typeErrorFiles: files.size, allowed: maxErrors, tscMs: ms }));
process.exit(pass ? 0 : 1);
