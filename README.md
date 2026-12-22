# SelfGraft

**自迭代 — self-iteration.** A loop that turns your own portfolio of projects into each other's teachers: learn a mechanism from one, graft it into another, let a gate judge it, and carry what you learned into the next round.

```
        ┌─────────── baseline · lessons · cards ───────────┐
        │                                                  │
 round N:  learn ──▶ graft ──▶ judge ──▶ verdict ──▶ round N+1
        │                                        │
        └──────── rejected? still recorded ───────┘
```

Zero-dependency Node CLI (≥ 20). No install step, no API keys, no agent in the loop — SelfGraft is the bookkeeping, the gates, and the memory *around* whatever you use to edit code.

## What "self-iteration" means here

A loop only counts as a round when all four beats happened and left a record:

| Beat | 中文 | What actually happens | Where it lands |
| --- | --- | --- | --- |
| **Learn** | 学习 | extract one mechanism from a donor project as a card: problem, mechanism, assumptions, antipatterns, evidence, a ≤ 40-line skeleton | `cards/t-*.md` |
| **Graft** | 进化 | re-implement it inside the recipient's identity contract, in a rollback worktree | `rounds/NNN/brief.md` + the diff |
| **Judge** | 评价 | run the recipient's own gates on that worktree — no prose argument outranks a number | `rounds/NNN/result.json` |
| **Recur** | 循环 | a human verdict; `keep` refreshes the baseline and appends a lesson, and that record is the input of the next round | `decision.md`, `baseline.json`, `lessons.md` |

The important part is what survives a round. **Three things accumulate, and they are why round 5 is not round 1 repeated:**

- a **baseline** — "better" and "worse" become comparable numbers instead of opinions;
- **lessons** — failed hypotheses are recorded, and a dead end that is written down is the cheapest knowledge you will ever buy;
- **cards** — a mechanism that worked becomes portable, so the next recipient can be picked from what the workspace already proved.

That accumulation is the "self" in self-iteration: the workspace learns about itself every turn, so the *next* candidate is chosen with knowledge that did not exist at the start. A rejected round still counts as a turn of the loop — the loop advances on records, not on wins.

**循环往复** is literal: the unit of progress is the round, not the release. Nothing about the loop requires a model, an agent or a cloud service; it requires a donor, a recipient, a card, and a gate.

## One round, end to end

```bash
# 1. learn — open a round with a card, a recipient and a written, falsifiable guess
node bin/selfgraft.mjs round new --host my-app --card cards/t-typecheck-ratchet.md \
     --donor other-app --hypothesis "the ratchet removes 6 pre-existing type errors without runtime change"

# 2. graft — edit inside a rollback worktree, never on the main tree
node bin/selfgraft.mjs worktree my-app --round 1
cd <printed path>            # make the change here
node bin/selfgraft.mjs graft --round 1 --worktree <printed path>

# 3. judge — every evaluator runs with SELFGRAFT_PROJECT pointing at the worktree
node bin/selfgraft.mjs judge --round 1 --worktree <printed path>

# 4. recur — a human, every time; then go around again
node bin/selfgraft.mjs decide 1 keep     # refresh baseline, append a lesson
node bin/selfgraft.mjs decide 1 revert   # keep the record, leave the code untouched

# 5. resume — only after keep: merge the worktree back and re-run the gates on the real tree
node bin/selfgraft.mjs resume 1          # if verification fails, the project tree is restored
```

`decide keep` records the verdict; it does not move your code. `resume` is the step that does: it copies the worktree's changes into the project, re-runs every evaluator **on the project tree** (a gate that only passes inside a worktree did not really pass), refreshes the baseline, and removes the worktree. If verification fails, the project is restored from a backup and the round stays unmerged — a merge is never half-done.

## Why the loop looks like this

- **Learning happens per mechanism, not per project.** Copying a whole project copies its style; copying one mechanism with its assumptions and evidence copies knowledge. That is why the unit of the loop is a card.
- **A gate or it didn't happen.** The loop is only credible if a round can fail for a mechanical reason. Every round ends in metrics, gates and a diff — not in a paragraph.
- **Rollback is part of the loop, not an emergency.** Grafts happen in a worktree built from the current dirty tree, so a rejected round costs nothing but a record.
- **The verdict stays human.** Extraction, grafting and evaluation are mechanical; "should this stay" is not, and every attempt to automate it optimises toward something nobody asked for. There is no `--auto`.

## Status

| Capability | State |
| --- | --- |
| Read-only workspace scan with levels L0–L3 | ✅ |
| Adopt a project into the loop (profile / identity contract / evaluator scaffold) | ✅ |
| Evaluators: size budget, static HTML, build, test suite, text-collision, type ratchet | ✅ |
| Baselines and level transitions — the loop's memory | ✅ |
| Mechanism cards (new / validate / pool) | ✅ |
| Round state machine `draft → grafted → evaluated → accepted / rejected` | ✅ |
| `graft` execution | ✅ two ops install evaluators automatically; the rest need a hand-made worktree |
| Leaving the loop (`drop`, marks only, deletes nothing) | ✅ |
| Rollback worktrees (`worktree`, from a dirty tree, `node_modules` linked) | ✅ |
| Automatic `resume` (merge an accepted worktree back) | ✅ 0.6.0 — re-verified on the project tree, restored on failure |

**Maturity: 0.6.0, pre-1.0.** Four real rounds have been run on three real projects (see [docs/CASE_STUDY.md](docs/CASE_STUDY.md)); the API and file formats are still allowed to move.

> CLI output is currently Chinese (the author's working language). Command names, flags, file formats and JSON outputs are ASCII. A `--lang` switch is on the roadmap.

## Requirements

- Node.js ≥ 20 (only the standard library)
- `git` — required for worktrees (`worktree`), optional otherwise
- Optional, per evaluator: a `tsc` in the project, Playwright/Chrome for `layout-collision`

## Quick start (1 minute, no clone of your own code)

```bash
git clone https://github.com/zhk0567/SelfGraft.git
cd SelfGraft

node bin/selfgraft.mjs init   --root examples          # read-only scan → index.json / scan.md
node bin/selfgraft.mjs adopt  examples/demo-site --root examples --license mit
node bin/selfgraft.mjs doctor demo-site --root examples              # run every gate → L1 to L2
node bin/selfgraft.mjs eval   demo-site --root examples --save-baseline
node bin/selfgraft.mjs doctor demo-site --root examples              # baseline present → L2 to L3
node bin/selfgraft.mjs report --root examples
```

`examples/demo-site` is a single static page. `doctor` runs its two evaluators and lifts it from **L1 to L2**; a saved baseline is what turns L2 into **L3** — that baseline is the first piece of loop memory. The generated `examples/.selfgraft/` and `examples/demo-site/.selfgraft/` are git-ignored scratch state.

Then point it at your own workspace:

```bash
cd /path/to/your/workspace
node /path/to/selfgraft/bin/selfgraft.mjs init          # root defaults to the current directory
node /path/to/selfgraft/bin/selfgraft.mjs adopt ./my-app --license mit
```

Adoption is not automatic for everything: a project without an evaluator tops out at L2 and cannot enter the loop. **That is the point** — the first task for an L1 project is to get a gate, not to get refactored.

## Concepts

| Concept | Where | What it is |
| --- | --- | --- |
| Project profile | `<project>/.selfgraft/project.json` | kind / level / license / budgets / evaluator list |
| Identity contract | `<project>/identity.md` | immutable shape, mutable shape, non-goals — any graft must respect it |
| Mechanism card | `cards/t-*.md` | problem / mechanism / assumptions / antipatterns / evidence / skeleton (≤ 40 lines) / license |
| Evaluator | `<project>/.selfgraft/evals/*.mjs` | plain Node script; reads env vars, prints one JSON line |
| Round | `<workspace>/.selfgraft/rounds/NNN/` | brief + graft + result + decision, all four recorded |

### Evaluator protocol

```js
// env: SELFGRAFT_PROJECT (project root being judged), SELFGRAFT_TARGET (entry file),
//      SELFGRAFT_OUT (where to write result JSON), SELFGRAFT_BUDGETS (JSON)
// print one JSON line: { evaluator, metrics, gates, artifacts }
// exit 0 = pass, 1 = fail, 2 = environment missing (does NOT count as the project getting worse)
```

Gate results are tri-state: `pass` / `fail` / `skip`. `env` and `timeout` do not move the level, but they make the round **unusable**: `judge` says so explicitly and `decide keep` refuses. A gate that cannot run is not a gate — and a round without a usable verdict does not advance the loop.

### Levels

| Level | Meaning |
| --- | --- |
| L0 | visible to the scanner only |
| L1 | adoptable, can be inspected, has no gate yet |
| L2 | at least one evaluator runs green on the current tree |
| L3 | L2 **and** a stored baseline, so "better/worse" is measurable |

Only L2+ may enter the loop: a project that cannot be measured cannot be iterated, only rewritten.

## Commands

```bash
selfgraft init   [--root <workspace>] [--json]        # read-only scan → central index.json / scan.md
selfgraft adopt  <dir> [--id] [--license] [--target <file>] [--init-git] [--force]
selfgraft doctor <project> [--with-build]             # run all gates, re-derive level
selfgraft drop   <project> [--reason "…"] [--force]   # leave the loop (mark only, delete nothing)
selfgraft eval   <project> [--save-baseline] [--json] # run gates only, optionally update baseline
selfgraft round  new --host <project> --card <card> [--donor <project>] [--hypothesis "…"]
selfgraft worktree <project> [--dir <path>] [--round <N>] [--remove]
selfgraft graft  --round <N> [--worktree <dir>] [--force]
selfgraft judge  --round <N> [--worktree <dir>]       # evaluate the round → result.json
selfgraft decide <N> keep|revert|abandon [--note "…"]
selfgraft resume <N> [--from <dir>] [--dry-run] [--keep-worktree]  # merge an accepted round back
selfgraft card   validate <file> | new --id <id> … | list
selfgraft ops    list                                 # the 9 graft ops
selfgraft report                                      # workspace overview
selfgraft log    "one line" [--kind try|dead-end|note]
```

Global flags: `--root <workspace>` (default: the current directory) or `SELFGRAFT_HOME`.

## Workspace layout

```
selfgraft/                the tool: bin / lib / ops / templates / schema / cards / test
<project>/.selfgraft/     that project's profile, evaluators, baseline (safe to commit)
<workspace>/.selfgraft/   central state: index, runs, rounds, log, lessons (do not commit)
```

Evaluation artifacts (including screenshots) go to `<workspace>/.selfgraft/runs/<id>/<stamp>/`, never into the project directory. The central directory is the loop's memory: delete it and the projects still work, but the loop forgets.

## Design rules

1. **No `--auto`.** Extraction, grafting and evaluation are mechanical; "should this stay" is a human verdict.
2. **A gate or it didn't happen.** No round is accepted on a prose argument.
3. **Rollback before ambition.** Changes happen in a worktree built from the current dirty tree, so a revert costs nothing.
4. **Licences are part of the mechanism.** Unknown-licence donors are treated as `idea-only`: borrow the idea, ship no code.
5. **Never iterate a project that has no evaluator.** You cannot tell improvement from churn.

## Known limitations

1. `layout-collision` measures the currently visible page only — no tab clicks, no routing; rotated and clipped text is skipped (check `skippedRotated`).
2. Worktrees require a git repository; untracked files are copied only for a whitelist of source/config extensions and only up to 5 MB each.
3. `resume` merges a worktree back only for `accepted` rounds, and only once; verification re-runs the gates, it does not byte-compare metrics (size metrics inside a worktree and on the main tree are not directly comparable).
4. A worktree has no `.selfgraft/`, so baseline comparison is unavailable inside it; size metrics are not comparable with the main tree.
5. Loop memory lives in the central workspace: move the project and its history is lost.
6. `kind` is heuristic — Chinese directory names, or code pretending to be documentation, can fool it.
7. No concurrency protection: two processes judging the same project will overwrite each other's `result.json`.
8. `typecheck` covers types only, not runtime; ratchet budgets must be tightened by hand, otherwise the gate only says "do not get worse".
9. `drop` only marks a project; `report` still lists its past rounds (that is history, not a leak).

## Roadmap

**Endgame:** market-quality works as donors → portable mechanism cards → learn → graft → gate → human verdict. **Local pilot closed (user decision 2026-11-29 / D29):** architecture + multi-host cards + migrate/resume/undo are in place; the local portfolio remains a regression field, not the product boundary. Not a WikiVectors-style knowledge-base API. No `--auto`. Decisions: [D25](docs/DECISIONS.md) (local vs market), [D29](docs/DECISIONS.md) (start external expansion).

**Now shipping (0.12.0 MVP):**

- `selfgraft donor add|list|show|fetch|card` — register git URL or local mirror under central `.selfgraft/donors/`; license required; `unknown`/GPL → `idea-only` (no skeleton); shallow cache optional; **cards only, never whole-repo copy into recipients**

Next:

- more public MIT/Apache donors; accumulate `verifiedIn` on local hosts
- curated case library / release-package registration (still cards-only)
- public examples never bind private absolute paths

Done recently: size hard gates, project judge lock, `--lang en`, adopt-id/`init` overlay, multi-host card evidence.
## Case study

[docs/CASE_STUDY.md](docs/CASE_STUDY.md) records the first four turns of the loop with real numbers: a collision harness that produced 18 false positives before it was fixed, a type ratchet that went 12 → 6 → 0 pre-existing errors, the two rounds of false "rollback" that led to the worktree design, and the 383 MB build accident that made build a non-default gate. Every round left a baseline and a lesson behind; round 4 ran on what round 3 taught.

## Docs

- [DESIGN.md](DESIGN.md) — the design, argued from first principles
- [docs/DECISIONS.md](docs/DECISIONS.md) — decisions with their reasons (incl. D25 local pilot vs market donors)
- [DEVELOPMENT.md](DEVELOPMENT.md) — the build log, including every dead end
- [CHANGELOG.md](CHANGELOG.md) — versions
- [docs/CASE_STUDY.md](docs/CASE_STUDY.md) — four real rounds, measured
- [docs/RELEASE.md](docs/RELEASE.md) — publishing checklist (Chinese)

## Windows note

Do **not** rewrite the tool's source with PowerShell's `Get-Content -Raw` / `Set-Content`: without `-Encoding UTF8` it decodes UTF-8 bytes as cp936 and silently destroys `—`, `→`, `✓`, `✗`. Use an editor, or read/write with explicit `utf8` in Node. The original incident is P8 in [DEVELOPMENT.md](DEVELOPMENT.md).

## 中文简介

**SelfGraft（自嫁接）是一个跨项目「自迭代」工作台。**

自迭代在这里有确切含义：**学习 → 进化 → 一轮 → 循环往复**。一次一轮，每轮四拍：

1. **学习**：从供体项目提取一个机制，落成一张卡（问题、机制、适用假设、反例、证据、≤40 行骨架）；
2. **进化**：在受体的身份契约内重新实现它，改在可回滚的 git 工作树里；
3. **评价**：用受体自己的闸门在同一个工作树上打分——没有数字，就没有结论；
4. **循环**：人裁决 keep/revert/abandon。keep 刷新基线并追加一条教训，**这条记录就是下一轮的输入**。

关键是「循环」不是把同一件事做五遍：**基线**让好坏可比，**教训**让死路只走一次，**卡片**让成立的机制可以再搬一次。三件东西累积下来，工作区每转一圈就更了解自己一点——这才是「自」迭代。

项目分 L0–L3，L3 有基线；只有 L2+（至少有一个能跑的闸门）才允许进循环：**量不出来的项目只能重写，不能迭代。** 没有 `--auto`，取舍永远在人手里。

**终局供体**是市面优秀作品（抽机制卡）。**本地试点已于 2026-11-29 由用户宣布可外扩**（D29）；现用 `donor` 命令登记外部供体。路线图见 [DEVELOPMENT.md §6](DEVELOPMENT.md)，决策见 [D25](docs/DECISIONS.md) / [D29](docs/DECISIONS.md)。

四轮真实记录（含 18 处假阳性、类型棘轮 12→6→0、383 MB 构建事故）见 [docs/CASE_STUDY.md](docs/CASE_STUDY.md)。
当前命令行输出为中文，命令、参数、文件格式与 JSON 为 ASCII。

## License

MIT. See [LICENSE](LICENSE).
