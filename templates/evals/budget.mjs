/**
 * 预算适配器（模板，adopt 时复制进项目 .selfgraft/evals/）
 * 体积 / 依赖数。gate 只在 project.json 的 budgets 里设了对应项时才生效。
 *
 * 环境变量：SELFGRAFT_ROOT / SELFGRAFT_TARGET / SELFGRAFT_OUT / SELFGRAFT_BUDGETS
 * exit: 0 pass / 1 fail / 2 环境错误
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.env.SELFGRAFT_ROOT;
const target = process.env.SELFGRAFT_TARGET || '';
const out = process.env.SELFGRAFT_OUT;
const budgets = JSON.parse(process.env.SELFGRAFT_BUDGETS || '{}');

if (!root) { console.error('缺少 SELFGRAFT_ROOT'); process.exit(2); }
if (!out) { console.error('缺少 SELFGRAFT_OUT'); process.exit(2); }

const SKIP = /^(node_modules|\.git|dist|build|out|release|target|\.gradle|\.dart_tool|\.selfgraft)$/i;

function walk(dir, depth) {
  let bytes = 0;
  let files = 0;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return { bytes, files }; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (depth > 0 && !SKIP.test(e.name)) {
        const sub = walk(p, depth - 1);
        bytes += sub.bytes;
        files += sub.files;
      }
    } else if (e.isFile()) {
      try { bytes += fs.statSync(p).size; files += 1; } catch { /* 忽略 */ }
    }
  }
  return { bytes, files };
}

function countDeps() {
  let n = 0;
  const pkg = path.join(root, 'package.json');
  if (fs.existsSync(pkg)) {
    try {
      const j = JSON.parse(fs.readFileSync(pkg, 'utf8'));
      n += Object.keys(j.dependencies || {}).length + Object.keys(j.devDependencies || {}).length;
    } catch { /* 坏 package.json 交给 build 评价去报 */ }
  }
  const req = path.join(root, 'requirements.txt');
  if (fs.existsSync(req)) {
    n += fs.readFileSync(req, 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith('#')).length;
  }
  return n;
}

const targetIsFile = target && fs.existsSync(target) && fs.statSync(target).isFile();
const size = targetIsFile ? fs.statSync(target).size : walk(root, 2).bytes;
const files = targetIsFile ? 1 : walk(root, 2).files;
const deps = countDeps();

const gates = [];
if (typeof budgets.bytes === 'number') {
  gates.push({ name: 'budget.bytes', pass: size <= budgets.bytes, detail: `${size} / ${budgets.bytes} B` });
}
if (typeof budgets.files === 'number') {
  gates.push({ name: 'budget.files', pass: files <= budgets.files, detail: `${files} / ${budgets.files}` });
}
if (typeof budgets.deps === 'number') {
  gates.push({ name: 'budget.deps', pass: deps <= budgets.deps, detail: `${deps} / ${budgets.deps}` });
}

const pass = gates.every((g) => g.pass);
fs.writeFileSync(out, JSON.stringify({
  evaluator: 'budget',
  metrics: { bytes: size, deps, files },
  gates,
  artifacts: [],
  notes: gates.length
    ? ['budgets 里出现的字段才是硬闸；没写的字段只进 metrics，不拦 judge。']
    : ['未配置 budgets.bytes / files / deps：本评价器只记账，不设硬闸。'],
}, null, 2));

if (!pass) {
  const failed = gates.filter((g) => !g.pass).map((g) => `${g.name}: ${g.detail}`).join('; ');
  console.error(`budget fail — ${failed}`);
}
process.exit(pass ? 0 : 1);
