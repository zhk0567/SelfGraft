/**
 * 极简 CLI 语言包。默认 zh；`--lang en` 或 SELFGRAFT_LANG=en。
 * 只覆盖 usage / 未知命令 / 少量高频提示——不是全量翻译。
 */

const STRINGS = {
  zh: {
    unknownCmd: (cmd) => `未知命令 ${cmd}\n`,
    usageTitle: (v) => `SelfGraft v${v} —— 跨项目自迭代工作台`,
    usageBody: `用法：selfgraft <命令> [参数]

  init   [--root <工作区>] [--json]             只读扫描全部目录，产出 index.json / scan.md
  adopt  <目录> [--id <id>] [--license <l>] [--target <文件>] [--init-git] [--force] [--size-budget]
                                               建 .selfgraft；画像只存相对 entry；--size-budget 给非静态种硬体积闸
  migrate [--root <工作区>] [--force] [--plan]  把旧版 .selfloop 状态迁到 .selfgraft
                                               （中央目录 + 项目画像；改写评价脚本环境变量）
  doctor <项目> [--with-build] [--skip-build]        复核 level：跑全部评价（构建默认跳过，会写产物）
  eval   <项目> [--save-baseline] [--json]     只跑评价，可选更新 baseline
  round  new --host <项目> --card <卡片> [--donor <项目>] [--hypothesis "…"]
                                               开一轮（写 round.json + brief.md）
  worktree <项目> [--dir <路径>] [--round <N>] [--force] [--remove]
                                               从当前工作区（含未提交改动）建可回滚工作树
  graft  --round <N> [--worktree <目录>] [--force]  执行这一轮的移植
                                               给了 --worktree 走改造模式并记录 diff 摘要；
                                               否则 op.regression-harness / op.type-contract 可自动装评价器
  judge  --round <N> [--worktree <目录>]       评价这一轮，写 result.json（工作树会再采 diff）
  decide <N> keep|revert|abandon [--note "…"]  裁决：keep 更新 baseline；draft/grafted 也可 abandon
  resume <N> [--from <工作树>] [--dry-run] [--keep-worktree]
                                               把 accepted 轮次的工作树改动合回项目，
                                               合完重跑评价器复核，不过就整体还原
  resume <N> --undo [--dry-run]                按备份撤回一次成功的 resume（含 baselineBefore）
  card   validate <文件> | new --id <id> ... | list   机制卡片
  donor  list | add | show | fetch | card     外部供体登记（中央 .selfgraft/donors/）
  ops    list                                  算子库
  report                                       工作区总览（level / 轮次 / 教训）
  drop   <项目> [--force]                     退出循环（只标记，不删任何文件）
  log    "一句话" [--kind try|dead-end|note]    往审计日志追加一条过程记录

约定：
  - 项目 = 有 .selfgraft/project.json 的目录；其余目录只能被 init 只读扫描。
  - 评价脚本 = .selfgraft/evals/*.mjs；exit 0 pass / 1 fail / 2 环境错误。
  - 只有 L2+ 的项目才允许进自动循环；L1 的第一件事是补评价，不是改代码。
  - 轮次 / 教训 / 裁决 / runs 只写在工作区中央 .selfgraft/，不进工具源码仓库。
  - 外部供体登记在中央 donors/；未知/GPL 许可 → idea-only；禁止整库拷进受体；无 --auto。
  - --lang en | SELFGRAFT_LANG=en 可切换英文帮助与未知命令提示。`,

    judgeNoWorktree: '! 没有 --worktree：在项目原目录上评价（无回滚，diff 也没法单独收集）。正式轮次应该用工作树。',
    judgePass: (n) => `✓ 通过，可裁决：selfgraft decide ${n} keep --note "…"`,
    judgeFail: (n) => `✗ 未通过，建议：selfgraft decide ${n} revert --note "…"`,
    judgeInconclusive: (n) => `⚠ 结论不可用：${n} 个评价器是环境错误（exit 2），跑不起来的闸门不能算通过。`,
  },
  en: {
    unknownCmd: (cmd) => `Unknown command ${cmd}\n`,
    usageTitle: (v) => `SelfGraft v${v} — cross-project self-iteration workbench`,
    usageBody: `Usage: selfgraft <command> [options]

  init   [--root <workspace>] [--json]             Read-only scan; write index.json / scan.md
  adopt  <dir> [--id <id>] [--license <l>] [--target <file>] [--init-git] [--force] [--size-budget]
                                               Create .selfgraft; profile stores relative entry only
  migrate [--root <workspace>] [--force] [--plan]  Migrate legacy .selfloop → .selfgraft
  doctor <project> [--with-build] [--skip-build]   Recompute level (build skipped by default)
  eval   <project> [--save-baseline] [--json]      Run evaluators; optionally refresh baseline
  round  new --host <project> --card <card> [--donor <project>] [--hypothesis "…"]
  worktree <project> [--dir <path>] [--round <N>] [--force] [--remove]
  graft  --round <N> [--worktree <dir>] [--force]  Apply card (worktree mode records diff)
  judge  --round <N> [--worktree <dir>]            Evaluate round → result.json
  decide <N> keep|revert|abandon [--note "…"]      Human verdict (draft/grafted may abandon)
  resume <N> [--from <worktree>] [--dry-run] [--keep-worktree]
  resume <N> --undo [--dry-run]                    Undo a successful resume
  card   validate <file> | new --id <id> ... | list
  donor  list | add | show | fetch | card          External donor registry (central .selfgraft/donors/)
  ops    list
  report                                           Workspace overview
  drop   <project> [--force]                       Mark dropped (does not delete files)
  log    "message" [--kind try|dead-end|note]

Notes:
  - A project is a directory with .selfgraft/project.json; others are scan-only.
  - Evaluators: .selfgraft/evals/*.mjs; exit 0 pass / 1 fail / 2 env error.
  - Only L2+ projects enter the loop; L1 must add evaluators first.
  - Rounds / lessons / decisions / runs live in the workspace central .selfgraft/, not the tool repo.
  - External donors: register only; unknown/GPL → idea-only; never whole-repo copy; no --auto.
  - --lang en | SELFGRAFT_LANG=en switches help and a few high-traffic prompts.`,

    judgeNoWorktree: '! No --worktree: evaluating in the project directory (no rollback). Prefer a worktree for formal rounds.',
    judgePass: (n) => `✓ Passed — decide with: selfgraft decide ${n} keep --note "…"`,
    judgeFail: (n) => `✗ Failed — suggest: selfgraft decide ${n} revert --note "…"`,
    judgeInconclusive: (n) => `⚠ Inconclusive: ${n} evaluator(s) exited 2 (env). Fix the environment, then judge again.`,
  },
};

let currentLang = 'zh';

export function resolveLang(parsed) {
  const raw = String(parsed?.opts?.lang || process.env.SELFGRAFT_LANG || 'zh').toLowerCase();
  currentLang = raw === 'en' || raw === 'en-us' ? 'en' : 'zh';
  return currentLang;
}

export function getLang() {
  return currentLang;
}

export function t(key, ...args) {
  const pack = STRINGS[currentLang] || STRINGS.zh;
  const fallback = STRINGS.zh[key];
  const v = pack[key] ?? fallback;
  if (typeof v === 'function') return v(...args);
  return v ?? key;
}

export function usageText(version) {
  return `${t('usageTitle', version)}\n${t('usageBody')}`;
}
