import path from 'node:path';
import fs from 'node:fs';
import { centralDir, ensureDir, exists, readJson, writeJson, writeText, appendJsonl, nowIso, readText } from './util.mjs';

export const ROUND_STATUS = ['draft', 'grafted', 'evaluated', 'accepted', 'rejected', 'abandoned'];

export function roundsDir(home) {
  return path.join(centralDir(home), 'rounds');
}

export function roundDir(home, n) {
  return path.join(roundsDir(home), String(n).padStart(3, '0'));
}

export function roundFile(home, n) {
  return path.join(roundDir(home, n), 'round.json');
}

export function listRounds(home) {
  const dir = roundsDir(home);
  if (!exists(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^\d{3}$/.test(d.name))
    .map((d) => {
      const n = Number(d.name);
      const r = readJson(roundFile(home, n));
      return r ? { ...r, dir: roundDir(home, n) } : { round: n, status: 'corrupt', dir: roundDir(home, n) };
    })
    .sort((a, b) => a.round - b.round);
}

export function nextRound(home) {
  const rs = listRounds(home);
  return (rs.length ? Math.max(...rs.map((r) => r.round)) : 0) + 1;
}

export function readRound(home, n) {
  const r = readJson(roundFile(home, n));
  if (!r) throw new Error(`找不到轮次 ${n}（${roundFile(home, n)}）`);
  return r;
}

export function saveRound(home, round) {
  round.updatedAt = nowIso();
  return writeJson(roundFile(home, round.round), round);
}

export function createRound(home, { host, donor, card, op, hypothesis, brief }) {
  const n = nextRound(home);
  const dir = ensureDir(roundDir(home, n));
  const round = {
    schema: 1,
    round: n,
    host,
    donor: donor || null,
    card: card || null,
    op: op || null,
    hypothesis: hypothesis || '',
    status: 'draft',
    createdAt: nowIso(),
    updatedAt: nowIso(),
    result: null,
    decision: null,
  };
  writeJson(path.join(dir, 'round.json'), round);
  writeText(path.join(dir, 'brief.md'), brief || defaultBrief(round));
  return round;
}

export function defaultBrief(round) {
  return `# Round ${String(round.round).padStart(3, '0')} brief

## 任务
把卡片 ${round.card || '<待填>'} 移植到 ${round.host}，只做这一件事。

## 假设（必须可证伪）
${round.hypothesis || '<待填：写成能被评价脚本判定的句子>'}

## 硬约束
- diff ≤ 300 行；新增依赖 ≤ 2 个
- 不改 \`.selfgraft/evals/\`，不改 \`identity.md\`
- 不顺手重构无关代码

## 验收
跑 \`selfgraft judge --round ${round.round}\`，所有 gate 必须通过。

## 禁止
- 为了让指标通过而修改评价脚本
- 超出卡片范围的重构
`;
}

/** 记录一次 console 级操作到中央审计日志 */
export function audit(home, entry) {
  appendJsonl(path.join(centralDir(home), 'log.jsonl'), entry);
}

export function appendLesson(home, line) {
  const p = path.join(centralDir(home), 'lessons.md');
  const head = exists(p) ? readText(p) : '# 教训库\n\n> 每轮一行。被写入这里的东西比代码活得久。\n\n';
  writeText(p, head.replace(/\n*$/, '\n') + `- ${line}\n`);
}

export function appendDecision(home, line) {
  const p = path.join(centralDir(home), 'decisions.md');
  const head = exists(p) ? readText(p) : '# 裁决记录\n\n';
  writeText(p, head.replace(/\n*$/, '\n') + `- ${line}\n`);
}
