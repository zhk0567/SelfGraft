import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { exists, nowIso, readJson, listFiles, ensureDir } from './util.mjs';
import { evalsDir, projectFile, resolveTarget } from './project.mjs';

/**
 * 发现项目的评价脚本：project.evals 优先，否则取 .selfgraft/evals/*.mjs
 */
export function discoverEvals(project, projectDir) {
  const dir = evalsDir(projectDir);
  const names = Array.isArray(project.evals) && project.evals.length
    ? project.evals
    : listFiles(dir, (n) => n.endsWith('.mjs'));
  return names.map((n) => path.join(dir, n)).filter((f) => exists(f));
}

/**
 * 跑一个评价脚本。协议：
 *   node <eval.mjs>，环境变量 SELFGRAFT_ROOT/TARGET/PROJECT/OUT/BUDGETS/BUILD/TEST
 *   exit 0 = pass, 1 = fail, 2 = 环境错误（不计入项目质量）
 *   结果写入 SELFGRAFT_OUT（JSON：evaluator/metrics/gates/artifacts）
 */
export function runEval(file, view, projectDir, outDir, { timeout = 240000, sourceDir } = {}) {
  ensureDir(outDir);
  const name = path.basename(file, '.mjs');
  const out = path.join(outDir, `${name}.json`);
  const target = view.target || resolveTarget(view, projectDir) || '';
  const env = {
    SELFGRAFT_ROOT: view.root || projectDir,
    SELFGRAFT_TARGET: target,
    SELFGRAFT_PROJECT: projectDir,
    SELFGRAFT_PROJECT_FILE: projectFile(projectDir),
    SELFGRAFT_OUT: out,
    SELFGRAFT_BUDGETS: JSON.stringify(view.budgets || {}),
    SELFGRAFT_BUILD: view.build || '',
    SELFGRAFT_TEST: view.test || '',
    SELFGRAFT_LEVEL: view.level || '',
  };
  const t = Date.now();
  const r = spawnSync(process.execPath, [file], {
    cwd: view.root || projectDir,
    shell: false,
    encoding: 'utf8',
    timeout,
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, ...env },
  });
  const ms = Date.now() - t;
  const timedOut = r.error && /ETIMEDOUT|timed out/i.test(String(r.error.message));
  const code = timedOut ? 124 : (r.status ?? (r.error ? 1 : 0));
  const data = readJson(out);
  const gates = Array.isArray(data?.gates) ? data.gates : [];
  const metrics = data?.metrics && typeof data.metrics === 'object' ? data.metrics : {};
  const artifacts = Array.isArray(data?.artifacts) ? data.artifacts : [];

  let verdict;
  if (code === 2) verdict = 'env';
  else if (code === 124) verdict = 'timeout';
  else if (!data) verdict = 'no-output';
  else if (code !== 0 || gates.some((g) => g.pass === false)) verdict = 'fail';
  else verdict = 'pass';

  const tail = (s) => String(s || '').trim().split(/\r?\n/).slice(-8).join('\n');
  return {
    evaluator: data?.evaluator || name,
    file: path.relative(sourceDir || projectDir, file),
    code,
    ms,
    verdict,
    gates,
    metrics,
    artifacts,
    artifactCount: artifacts.length,
    error: tail(r.stderr) || tail(r.stdout) || null,
    out,
  };
}

/**
 * 跑整套评价。
 *  - projectDir：被评价的目录（可能是工作树），会作为 SELFGRAFT_PROJECT 交出去
 *  - opts.evalSourceDir：评价脚本从哪个目录发现（改造轮次里是项目主目录，工作树里没有 .selfgraft）
 */
export function runAll(view, projectDir, outDir, opts = {}) {
  const sourceDir = opts.evalSourceDir || projectDir;
  const files = discoverEvals(view, sourceDir);
  const results = files.map((f) => runEval(f, view, projectDir, outDir, { ...opts, sourceDir }));
  const gates = [];
  for (const r of results) {
    for (const g of r.gates) gates.push({ ...g, evaluator: r.evaluator });
  }
  const envErrors = results.filter((r) => r.verdict === 'env').length;
  const failures = results.filter((r) => r.verdict !== 'pass' && r.verdict !== 'env');
  const pass = results.length > 0 && failures.length === 0 && gates.every((g) => g.pass !== false);
  const metrics = Object.assign({}, ...results.map((r) => r.metrics));
  const artifacts = results.flatMap((r) => r.artifacts);
  return {
    schema: 1,
    at: nowIso(),
    project: view.id,
    root: view.root || projectDir,
    target: view.target || resolveTarget(view, projectDir) || '',
    evaluatorCount: results.length,
    pass,
    envErrors,
    // 环境错误不算项目质量问题，但结论也不能当真：跑不起来的闸门等于没有闸门
    conclusive: results.length > 0 && envErrors === 0,
    failures: failures.map((f) => ({ evaluator: f.evaluator, verdict: f.verdict, error: f.error })),
    gates,
    metrics,
    artifacts,
    results,
  };
}

/** 与 baseline 逐指标比较 */
export function compareBaseline(result, baseline) {
  if (!baseline || !baseline.metrics) return { available: false, rows: [] };
  const rows = [];
  const keys = new Set([...Object.keys(baseline.metrics), ...Object.keys(result.metrics || {})]);
  for (const k of keys) {
    const a = baseline.metrics[k];
    const b = result.metrics?.[k];
    if (typeof a === 'number' && typeof b === 'number') {
      const delta = b - a;
      const pct = a === 0 ? (b === 0 ? 0 : Infinity) : (delta / Math.abs(a)) * 100;
      rows.push({ metric: k, baseline: a, now: b, delta, pct });
    } else if (b !== undefined) {
      rows.push({ metric: k, baseline: a, now: b, delta: null, pct: null });
    }
  }
  return { available: true, at: baseline.at, rows };
}
