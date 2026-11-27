# 案例研究：自迭代的前四圈（一手工作记录）

> 时间：2026-11-23 晚讨论方案 → 2026-11-24 落地并跑完四个真实轮次。
> 范围：`<repo>`（本工具）与 `<workspace>` 下被卷入的三个项目。
> 本文只陈述事实：写了哪些文件、跑了哪些命令、数字多少、踩了哪些坑、哪些还没做。
> 这四圈不是四次独立改造：每一圈都留下基线、教训与卡片，下一圈从它们开始——第 4 圈用的正是第 3 圈学到的「棘轮要能收紧」。

---

## 1. 最初的题目，与据此定下的判断

最初的要求（原文）：「我现在要开启项目自迭代计划，旨在将当前文件中的几个项目进行迭代，方案为使其相互学习，学习对方优秀的方面，进而来补足自己。总结为『学习-进化』两个步骤，一次为一轮，循环往复。另外，我打算从中开启一个项目，旨在将这个自迭代的过程整理为一个可供大家所有人使用的工具。」

讨论后定下的三个前提，后面所有实现都服从它们：

| 判断 | 含义 | 落到实现上 |
| --- | --- | --- |
| 进化单位不是「项目」，是**机制卡片** | 一个项目是一堆机制的组合，整项目互相"学"只会变成风格混剪；能搬运、能评价、能回滚的最小单位是一张带证据的机制卡 | `schema/card.schema.json` + `cards/t-*.md`（problem / mechanism / assumptions / antipatterns / evidence / skeleton ≤40 行 / license） |
| **取舍不能自动化** | 能自动化的是"提取—移植—评价"，"这一改要不要留"必须人裁决 | 没有 `--auto`；每个轮次必须 `decide keep/revert/abandon` |
| 先分级，再决定谁能进循环 | 没有评价函数的项目，"进化"无从谈起 | L0 只读 / L1 能构建 / L2 有机械评价 / L3 有 baseline + 预算；只有 L2+ 进循环 |

后来追加的两条指令也改了节奏：
- 「先按照你的选择，但注意，这些所有的试错、尝试、过程都要进行记录、总结，形成文档、代码等重要东西」→ 所有坑、决策、验收数字都写进了 `DEVELOPMENT.md` / `docs/DECISIONS.md` / 中央 `log.jsonl` / `lessons.md`。
- 「deep-arcade 这个项目已经是废案……不用管它；下一轮，你自行决策就好」→ deep-arcade 用 `drop` 标记退出循环（没删一个文件），下一轮我选了给 Echo 装类型棘轮。

---

## 2. 交付物：36 个文件、5133 行、零依赖

工具本体在 `<repo>`，`node --test` 可跑、`node bin/selfgraft.mjs help` 可用，**不需要 `npm install`**。

### 2.1 代码

| 文件 | 行数 | 作用 |
| --- | ---: | --- |
| `bin\selfgraft.mjs` | 927 | 单文件 CLI：14 个子命令 + help/version、参数解析、CJK 对齐表格输出、审计日志 |
| `lib\util.mjs` | 157 | 路径/JSON/时间戳/`spawnSync` 包装/frontmatter 解析/文件遍历 |
| `lib\schema.mjs` | 79 | 零依赖 JSON Schema 子集校验器（type/required/enum/pattern/长度/数组/多余字段） |
| `lib\scan.mjs` | 219 | 只读扫描 + 项目分类（BFS 有界探测 400 条目 / 深度 2） |
| `lib\project.mjs` | 98 | 项目画像读写、按 id 或目录解析、中央 index |
| `lib\card.mjs` | 58 | 卡片加载与四条额外规则（算子必须存在、骨架 ≤40 行、idea-only 禁骨架、假设/反例不能全空） |
| `lib\eval-runner.mjs` | 134 | 评价器发现与执行、三态判定、baseline 对比 |
| `lib\round.mjs` | 109 | 轮次状态机、审计日志、教训与裁决追加 |
| `lib\worktree.mjs` | 109 | 工作树：快照、untracked 白名单补拷、依赖联接、清理 |

### 2.2 数据与规则

| 文件 | 行数 | 作用 |
| --- | ---: | --- |
| `schema\project.schema.json` | 44 | 项目画像（kind / level / license / budgets / evals） |
| `schema\card.schema.json` | 48 | 机制卡片约束（`problem` ≥8 字、`mechanism` ≥20 字、`evidence.donorMetric` 必须给） |
| `ops\ops.json` | 79 | 九个算子（回归体检 / 视觉材质 / 布局拓扑 / 状态边界 / 持久化替换 / 类型契约 / 渲染策略 / 可访问性 / 文案语气），带层与风险 |
| `templates\identity.md` | 41 | 身份契约模板（不可变的形状 / 可变的形状 / Non-goals） |
| `templates\card.md` | 40 | 卡片模板（JSON frontmatter + 四节正文） |
| `templates\evals\budget.mjs` | 78 | 体积 / 依赖数 / 文件数闸门 |
| `templates\evals\html-static.mjs` | 57 | 静态页闸门（doctype / title / viewport / 离线引用） |
| `templates\evals\build.mjs` | 55 | 构建闸门（跑项目自己的构建命令） |
| `templates\evals\suite.mjs` | 46 | 测试闸门（跑项目自己的测试命令） |
| `templates\evals\layout-collision.mjs` | 225 | 文字重叠 + 横向溢出 + 页面 JS 报错，三合一（几何量，不靠图像 diff） |
| `templates\evals\typecheck.mjs` | 141 | `tsc --noEmit` 棘轮闸门（错误数只许降不许升） |
| `cards\t-collision-harness.md` | 40 | 卡 001：三合一前端体检（供体：杂 的 `_audit\audit4.mjs`） |
| `cards\t-typecheck-ratchet.md` | 63 | 卡 002：类型契约棘轮（供体：murmur 的 CI 构建闸门） |

### 2.3 测试

| 文件 | 行数 | 覆盖 |
| --- | ---: | --- |
| `test\util.test.mjs` | 57 | slug / fmtBytes / 时间戳 / frontmatter / 体积 |
| `test\schema.test.mjs` | 68 | 校验器行为 + 两个真实 schema（含中文 id） |
| `test\scan.test.mjs` | 94 | 八种项目形态的分类 |
| `test\round.test.mjs` | 64 | 轮次补零、六态、教训追加 |
| `test\graft.test.mjs` | 124 | `adopt` 落盘、`graft` 装评价器、重复安装被拒、工作树模式 |
| `test\typecheck.test.mjs` | 97 | 用假 tsc 测解析/棘轮/环境错误 |
| `test\drop.test.mjs` | 62 | 只打标记不删文件、重复 drop 需 `--force` |
| `test\worktree.test.mjs` | 71 | 快照带改动、大文件过滤、依赖联接、`--remove` 不删主依赖、非 git 拒绝 |

当前 `node --test` → **36 tests / 36 pass / 0 fail**。

### 2.4 文档（约 1300 行）

| 文件 | 行数 | 内容 |
| --- | ---: | --- |
| `DESIGN.md` | 515 | 方案设计：为什么是卡片、四拍、评价协议、算子、许可证闸门、目录与命令、Non-goals、开放问题 |
| `DEVELOPMENT.md` | 523 | 过程档案：T0–T13 时间线、P1–P14 十四个坑（症状/根因/修法/教训）、四个真实轮次的验收记录、已知局限、下一步 |
| `docs\DECISIONS.md` | 276 | D1–D20 决策记录（背景/决定/理由/代价） |
| `README.md` | 155 | 用法：状态表、快速开始、命令、评价器协议、工作树流程、局限 |
| `CHANGELOG.md` | 162 | 0.1.0 → 0.4.0 四个版本的新增/修复/验收 |

---

## 3. 实际跑出来的东西（命令 + 真实数字）

### 3.1 工作区扫描（只读，不写任何项目目录）

```text
node bin/selfgraft.mjs init
→ 26 个目录，109 ms，L2+ 共 13 个；写 .selfgraft\index.json + scan.md
```

分类器一开始把 ComfyUI、Ted - Talk、Clothing - Classification 误判成 `docs-only`（真代码在子目录）。
根因是探测用 DFS，`杂\_audit` 之类的大目录先吃满了 400 条目预算。改成 BFS 后修复（P4）。

### 3.2 杂（首个 L3 受体）

```text
node bin/selfgraft.mjs adopt "<workspace>\杂" --license own --target 考研作文模板线网.html
→ budgets {bytes: 462848, deps: 0}（402331 × 1.15 取整到 KB），level L2
node bin/selfgraft.mjs doctor 杂
→ 3/3 pass：budget 67 ms、html-static 65 ms、layout-collision 3103 ms
  bytes 402331 / collisions 0 / textRects 595 / pageErrors 0
node bin/selfgraft.mjs eval 杂 --save-baseline
node bin/selfgraft.mjs doctor 杂
→ L2 → L3
```

### 3.3 round 001：deep-arcade ← 杂（碰撞检测卡）

| 阶段 | 结果 |
| --- | --- |
| adopt + graft | L1 → L2（自动装入 `layout-collision.mjs`） |
| 首判 | **fail：18 处"文字重叠"**（390:3 / 768:9 / 1440:6） |
| 看截图 | 页面完全正常 → 判定为假阳性 |
| 根因 | `Range.getClientRects()` 返回未裁剪矩形（省略号/跑马灯只画一小段却量整行）；`transform:rotate()` 贴纸的轴对齐包围盒必然大于字形 |
| 修法 | `clipByAncestors()` 逐祖先按 overflow 求交；`rotationOf()` >0.5° 整段跳过；新增 `skippedClipped` / `skippedRotated` 让"没检查到"可见 |
| 复判 | **collisions 0**（skippedRotated 53、skippedClipped 18、textRects 224）→ `decide keep` → L3 |

### 3.4 round 002：Echo ← murmur（类型契约棘轮）

先否掉了两个方案：碰撞卡（Echo 的 `dist/index.html` 只有 301 B，内容全靠 `window.echo` IPC，卡片假设"自包含静态页"不成立）、`vite build`（会经 `vite-plugin-electron/simple` 重写 `dist-electron/`）。

最终用 `tsc --noEmit`：只读、1.3 秒、当时暴露 **12 处既存错误 / 3 个文件**。

```text
adopt <workspace>\Echo --license own
→ id echo / kind electron / level L1
round new --host echo --card t-typecheck-ratchet --donor murmur
graft --round 2        → 装入 typecheck.mjs，L1 → L2
judge --round 2        → build.types OK 12 ≤ 12（棘轮预算）
decide 2 keep          → accepted，Echo L3
```

棘轮的双向验证：把预算临时改成 11 → `typeErrors 12 / allowed 11` → `✗ 未通过` exit 1；改回 12 → 通过。

这一轮暴露了两个真 bug（P10、P11，见第 5 节）。

### 3.5 round 003：Echo ← 同一张卡第二次（工作树里 12 → 6）

```text
worktree echo --dir ...\worktrees\echo-003
→ 快照 68f79c6（含 54 个未提交改动）；补拷 untracked 174 个；node_modules 已链接
judge --round 3 --worktree ...   → build.types FAIL 12 > 6   ← 闸门会咬
（改两行）tsc                    → 6 处
judge --round 3 --worktree ...   → build.types OK 6 ≤ 6；typeErrorFiles 2；tscMs 1337
decide 3 keep                    → accepted；回填主树后 eval/doctor 仍 6 ≤ 6、L3
worktree echo --remove --dir ... → 只删联接，主目录依赖完好
```

改的两行（`<workspace>\Echo\src\lib\useCustomOverlayScrollbar.ts`）：import 里去掉遮蔽 DOM `MouseEvent` 的 `type MouseEvent`；`onThumbMouseDown` 的参数显式标 `(e: React.MouseEvent)`。6 处 TS2769 一次全消。

### 3.6 round 004：Echo ← 同一张卡第三次（棘轮 6 → 0）

```text
（budgets.typeErrors 6→0）judge --round 4 --worktree ... → FAIL 6 > 0   ← 0 处也会咬
（改两处）工作树 tsc                                     → 0 处，exit 0
judge --round 4 --worktree ...                           → OK 0 ≤ 0；tscMs 1497
decide 4 keep                                            → accepted（pass/conclusive 均 true）
eval echo --save-baseline                                → ✓ 全部通过；baseline 重存为 0
doctor echo                                              → L3；0 ≤ 0、tscMs 1419
```

改的两处：

- `src/components/AnalyticsPage.tsx`：六个总览统计项原来用 `([...] as const).map()`，被推断成六元联合（只有一项带 `date`、一项带 `tip`），访问 `stat.date`/`stat.tip` 就是 5 处 TS2339。改成显式 `interface SummaryStat { value: number | string; label: string; tip?: string; date?: string }`，数组在 `return` 前声明；`stat.date!` 换成 `const date = stat.date`。
- `src/components/Sidebar.tsx`：`inert` 在 React 18 的 `@types/react` 里不存在（React 19 才有），改成展开 + 断言 `{...(inert ? ({ inert: true } as unknown as React.HTMLAttributes<HTMLElement>) : {})}`，运行时仍渲染 `inert="true"`。

### 3.7 当前总览

```text
node bin/selfgraft.mjs report
→ 扫描 26 个目录 / adopt 2 / 卡片 2 / 轮次 4
  L3  echo  electron     2 个评价器  baseline yes  上轮 3  license own
  L3  杂    static-site  3 个评价器  baseline yes            license own
  001 accepted  deep-arcade  t-collision-harness  pass  keep
  002 accepted  echo         t-typecheck-ratchet  pass  keep
  003 accepted  echo         t-typecheck-ratchet  pass  keep
```

中央工作区 `<workspace>\.selfgraft\` 现有：`index.json`、`scan.md`、`runs\`（每次评价的产物与截图）、`rounds\001–003\`（每轮 brief/result/decision）、`log.jsonl`（**47 条**审计记录）、`lessons.md`（3 条教训）、`decisions.md`、`worktrees\`。

---

## 4. 我对工作区里其他项目文件的实际改动

| 位置 | 改了什么 | 可回滚方式 |
| --- | --- | --- |
| `<workspace>\杂\.selfgraft\project.json` 等 | 新增 `.selfgraft\`（画像 + 3 个评价脚本）、`identity.md`、`baseline.json`、`doctor.json` | 删掉这些新增文件即可，**原有 HTML 一个字节没动** |
| `<workspace>\Echo\.selfgraft\` | 新增画像 + 2 个评价脚本 + `identity.md` + `baseline.json`；`evals` 里删掉 `build.mjs`、`budgets` 设 `typeErrors:0` | 同上 |
| `<workspace>\Echo\src\lib\useCustomOverlayScrollbar.ts` | **改 2 行**（round 003 的成果，已 accepted 并回填主树） | `git diff` 可查；未提交，`git checkout -- <file>` 可还原 |
| `<workspace>\Echo\src\components\AnalyticsPage.tsx`、`Sidebar.tsx` | round 004：加 `SummaryStat` 接口、`inert` 用展开断言（类型层修复，运行时行为不变） | 同上 |
| `<workspace>\deep-arcade\.selfgraft\project.json` | 加 `dropped: true` 标记，未删任何文件 | 删掉该字段即恢复 |
| `<workspace>\.selfgraft\` | 新增中央工作区（索引/轮次/日志/教训/运行产物） | 整目录删除即可，不影响任何项目 |
| `<workspace>\Echo\release2\`（383.2 MB / 77 文件） | **事故产物**：`doctor` 曾默认跑 `npm run build`，触发 electron-builder 打了安装包 | 全在 `.gitignore` 内（`.gitignore:5`）；`Remove-Item -Recurse -Force <workspace>\Echo\release2` 即可，**我未删，等你决定** |
| `<workspace>\Echo\dist\`、`dist-electron\` | 同一事故中被重写（构建产物） | 重新构建即可再生；源码零改动 |

---

## 5. 过程中修掉的 12 个坑（每一条都有真实报错）

| # | 症状 | 根因 | 修法 |
| --- | --- | --- | --- |
| P1 | `SyntaxError: Unexpected token ';'` at `bin/selfgraft.mjs:144` | 生成 Markdown 的数组里一行以 `;` 结尾 | 改回逗号 |
| P2 | `$.id: 不匹配 /^[a-z0-9][a-z0-9._-]*$/` | 项目 id 是中文「杂」 | 项目 id 放宽到含 `\u4e00-\u9fa5`；卡片 id 仍强制 ascii（本地标识 vs 传播标识） |
| P3 | slug 生成 `ted---talk` | 分隔符逐个替换 | 压掉连续连字符并去首尾 |
| P4 | ComfyUI / Ted - Talk / Clothing 被判 `docs-only` | 只看顶层文件 + DFS 探测被大目录吃满预算 | 改 BFS + 基于命中文件分类 + 下探子目录 |
| P5 | 一个目录三个 HTML，默认选错入口 | 未点名入口 | 新增 `--target`；不点名时取最大并打印警告 |
| P6 | `✖ templates\evals\test.mjs` 被当测试跑 | 模板名与 `node --test` 自动发现撞车 | 改名 `suite.mjs`（gate 名仍 `test.exit`） |
| P7 | 断言与实现不符 | 先写断言再猜实现 | 一律先打印真实输出再写断言 |
| P8 | 整个 CLI 变乱码（`- L1 鑳借窇...`） | PowerShell `Get-Content -Raw` 未指定 UTF8，按 cp936 解码后写回 | 反向解码恢复中文；`—` `→` `✓` `✗` 永久丢失的部分整文件重写；**铁律：Windows 上不用 shell 读改写文本，一律 `node -e` + `fs.readFileSync(p,'utf8')`** |
| P9 | 碰撞评价器首跑 18 处假阳性 | 未裁剪矩形 + 旋转包围盒 | 见 3.3 |
| P10 | `judge` 打印「✓ 通过」，但评价器其实是 exit 2 | `SELFGRAFT_PROJECT` 传成了 `project.json` 文件路径；且 env 错误没进 `pass` 判定 | 传目录；新增 `conclusive`，`judge` 遇 env 错误明确说"结论不可用"，`decide keep` 拒绝 |
| P11 | `doctor echo` 卡 2 分钟，打了 383 MB 安装包 | `doctor` 默认跑 `project.build` | 默认跳过构建，要跑加 `--with-build`（D17） |
| P12a | 工作树首测多报一条 `TS2307: Cannot find module './SyncSettingsContent'`；全拷后工作树 1517 MB | `git stash create` 不含 untracked；无脑全拷把 291 MB 的 USB 便携版也带过去 | untracked 按扩展名白名单 + ≤5 MB 补拷；`node_modules` 用 junction |
| P12b | 改完代码，`judge --worktree` 仍报 12 处 | `judge` 把**主目录**当被评价对象，`SELFGRAFT_PROJECT` 指向未改造的主树 | 被评价目录（工作树）与评价脚本源目录（主目录）分开传参（D19） |

`DEVELOPMENT.md` 里每条都有完整因果链，`docs\DECISIONS.md` 里对应 D1–D20 的"决定/理由/代价"。

---

## 6. 现在的工具能做什么

```bash
selfgraft init   [--root <工作区>] [--json]         # 只读扫描 → index.json + scan.md
selfgraft adopt  <目录> [--id] [--license] [--target <文件>] [--init-git] [--force]
selfgraft doctor <项目> [--with-build] [--skip-build]  # 复核 level：跑全部评价
selfgraft eval   <项目> [--save-baseline] [--json]  # 只跑评价
selfgraft drop   <项目> [--reason "…"] [--force]    # 退出循环（只标记，不删文件）
selfgraft round  new --host <项目> --card <卡片或 id> [--donor] [--hypothesis "…"]
selfgraft worktree <项目> [--dir] [--round N] [--force] [--remove]   # 可回滚工作树
selfgraft graft  --round <N> [--worktree <目录>] [--force]   # 移植：装评价器 / 记账改造
selfgraft judge  --round <N> [--worktree <目录>]    # 评价这一轮
selfgraft decide <N> keep|revert|abandon [--note]   # 裁决（keep 要求 pass 且 conclusive）
selfgraft card   validate <文件> | new … | list
selfgraft ops    list
selfgraft report                                    # 工作区总览
selfgraft log    "一句话" [--kind try|dead-end|note]
```

评价器协议（用户可读可改，不是藏在 CLI 里的魔法）：

```js
// 环境变量：SELFGRAFT_PROJECT（被评价目录）SELFGRAFT_TARGET SELFGRAFT_OUT SELFGRAFT_BUDGETS
// 输出一行 JSON：{ evaluator, metrics, gates, artifacts }
// exit 0 = pass，1 = fail，2 = 环境缺失（不算项目变差，但会让本轮结论"不可用"）
```

---

## 7. 我没做 / 故意没做

> 这一节记录的是 0.5.0 时的状态（round 004 之后）。`resume` 已在 0.6.0 补上，其余几条仍是当前限制。

- **没有全自动**。每轮必须人 `decide`；`DESIGN.md` §10 写明不做"AI 帮你写代码"。
- **没给非 git 项目偷偷 `git init`**。工作区一半项目没有 `.git`，强行建仓是替用户改历史；这类项目只能 in-place 评价（会警告）。
- **没删 release2**。它是事故产物，但也可能被你当成发布物；清理命令已给，等你点头。
- **没有 `resume`**（自动合并回主树）。当时 accepted 之后靠人拷文件，这是链路里唯一的手工环节——0.6.0 起由 `resume` 接管：合回、在主树上复核、不过就整体还原。
- **没有并发保护**：两个进程同时对同一项目 `judge` 会互相覆盖 `result.json`。
- **`layout-collision` 不点标签页**：只量当前可见页；对多标签页的页面等于只测了首屏。
- **`typecheck` 只覆盖类型**，不覆盖运行时；预算必须有人往下调，否则棘轮只是"不许变坏"。

---

## 8. 当前状态与下一步

已完成到 round 004：**Echo 的类型棘轮收到 0**（`budgets.typeErrors:0`，5 处 TS2339 + 1 处 `inert` 全部修掉，
主树 tsc exit 0、baseline 重存为 0、doctor L3）。所以原来列在这里的"round 004 做什么"已有答案（选项 A 做完）。

还剩一件要你点头的事：

1. **`<workspace>\Echo\release2\`（383.2 MB）删不删**。全在 `.gitignore` 内、源码零改动。
   清理命令：`Remove-Item -Recurse -Force <workspace>\Echo\release2`

下一轮我建议（按价值排序）：

- **A**：给 Echo 的 `budget.mjs` 补 `budgets.bytes` 闸门——现在体积/文件数只是指标，没有东西拦膨胀。
- **B**：把 `t-typecheck-ratchet` 搬到第二个受体（如 `murmur` 或 `atelier`），证明卡不是"只对 Echo 有效"。
- **C**：做 `resume`，把"accepted 之后人拷文件"自动化。（**0.6.0 已做**）

---

## 附：从零复现一遍

```bash
cd <repo>
node bin/selfgraft.mjs init                        # 26 个目录 → 13 个 L2+
node bin/selfgraft.mjs report
node bin/selfgraft.mjs doctor 杂                   # 3/3 pass、L3
node bin/selfgraft.mjs eval echo                   # build.types OK 0 ≤ 0（棘轮已收到 0）
node --test                                       # 36 pass
```
