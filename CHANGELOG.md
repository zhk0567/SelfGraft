# CHANGELOG

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)；版本号遵循语义化版本。

## [0.12.0] — 2026-11-29

开始外部供体最小接入（用户宣布本地试点可外扩 / D29）。

### 新增

- **`selfgraft donor`**：`list` / `add` / `show` / `fetch` / `card`
  - 登记 git URL 或本地 mirror；**license 必填**；`unknown` / GPL 系 → `idea-only`（禁 skeleton）
  - 可选 `--fetch` 浅克隆到中央 `.selfgraft/donors/cache/<id>/`（文件数上限，拒绝当整库原料）
  - `donor card` 从登记供体起草机制卡；**禁止整库拷进受体**
- 卡片校验：GPL 系 + skeleton 直接拒绝

### 验收

- `node --test`：donor 许可策略 / 登记 / 抽卡 / CLI 用例通过
- 真实路径：登记公开 MIT 供体 → 出卡 → `card validate` → 开一轮（见中央 lessons）

## [0.11.0] — 2026-11-28

CLI 可选英文输出；类型棘轮第三受体与体积/碰撞卡在更多本地受体上留证。

### 新增

- **`--lang en` / `SELFGRAFT_LANG=en`**：帮助、未知命令、以及 judge 收尾提示可英文化（`lib/i18n.mjs`）。默认仍为中文。

### 修复

- **`resolveProject` / `init`**：`adopt --id` 与扫描 slug 不一致时（如 `nyx-viz` vs `nyxviz`），按画像 id 解析；`init` 把 adopt 画像写回 index，并**保留浅扫描看不到的嵌套 adopt**（如 `examples/demo-site`、`murmur/app`）。

### 验收

- `node --test`：i18n + resolve/init overlay 用例 + 既有套件全绿。
- 本地试点：nyx-viz 类型棘轮 keep；杂 体积/碰撞 keep；selfgraft `--lang en` 狗食。

## [0.10.0] — 2026-11-28

项目级评价锁：同一项目上的 `judge` / `eval` / `doctor` 互斥，避免双进程覆盖 `result.json` / baseline。

### 新增

- **`lib/lock.mjs`**：`.selfgraft/judge.lock`（`wx` 独占创建）；持有者 pid + cmd + at；过期且 pid 已死可抢占。
- **`judge` / `eval` / `doctor`** 进入评价前自动加锁，结束（含失败）释放。

### 验收

- `node --test`：锁互斥 / 释放 / 陈旧抢占用例通过。
- 本地试点轮次：工具狗食 + 体积卡第三受体（见中央 `lessons.md`）。

## [0.9.0] — 2026-11-28

体积硬闸升格为可验收能力；画像入口改为相对 `entry`，公开示例不再依赖绝对 `target`。

### 新增

- **`budgets.files` 硬闸**（与既有 `bytes`/`deps` 一样：写进 budgets 才拦 judge）。
- **`adopt --size-budget`**：非静态 kind 按目录 walk 播种 `budgets.bytes`（15% 余量）。
- **`resolveTarget(project, dir)`**：运行时优先相对 `entry`；`adopt` 不再写入绝对 `target`。
- 机制卡 **`t-size-budget`**。

### 验收

- `node --test`：budget 硬失败 / files 闸 / adopt entry / resolveTarget 用例通过。
- 本地试点：selfgraft 挂体积闸（keep）+ 故意超限（revert）；demo-site 为碰撞卡第三受体。

## [0.8.0] — 2026-11-28

补上 `resume` 的撤回，并让误开的 draft 可以直接放弃；碰撞评价器默认跳过 SVG 装饰字。

### 新增

- **`resume <N> --undo`**：按备份撤回一次成功的合回，并还原 `baselineBefore`（若当时有）。同一轮只能 undo 一次。
- **`decide abandon` 可用于 draft/grafted**（不必先 judge）。
- **碰撞评价器**：默认跳过 SVG 文字、`aria-hidden`、以及 `pointer-events:none` 的绝对/固定层；`SELFGRAFT_INCLUDE_SVG=1` 可打开 SVG 检测。指标增加 `skippedSvg`。

### 验收

- `node --test`：既有用例 + `resume --undo` + draft `abandon` 全绿。

## [0.7.0] — 2026-11-28

改名后的落地轮：迁移旧状态、补齐卡片、让改造轮次留下 diff 摘要，并让卡片能声明要装哪几个评价器。

### 新增

- **`selfgraft migrate [--force] [--plan]`**：把工作区中央与项目侧的 `.selfloop` 迁到 `.selfgraft`，并改写评价脚本里的 `SELFLOOP_*` / `.selfloop` 字面量。Windows 上 `rename` 遇 `EPERM` 时退化为复制后删除。两边都在时 `--force` 合并且**不覆盖**已有文件。
- **`graft --worktree` / `judge --worktree` 记录 diff 摘要**：写入 `round.graft.diff`（kind/rel），裁决时有据可依。
- **卡片可选 `install: ["suite.mjs", …]`**：覆盖算子默认的 AUTOGRAFT 模板表；用于「同一 `op.regression-harness` 要装 suite 而不是 layout-collision」这类情况。
- **补全通用机制卡**：`t-collision-harness`、`t-typecheck-ratchet`（去本机路径）；新增 `t-suite-gate`。
- 工作树跳过/合并拦截同时认 `.selfloop` 与 `.selfgraft`。

### 边界（有意保留）

- 轮次 / 教训 / 裁决 / runs 只写在**工作区中央** `.selfgraft/`，不进工具源码包。
- 卡片 `verifiedIn` 只记项目 id，不绑本机绝对路径。

### 验收

- `node --test`：既有用例 + migrate 3 例全绿。
- `card validate`：三张卡均合法。

## [0.6.0] — 2026-11-28

闭环的最后一步：`resume`。`decide keep` 之前只写裁决、不动代码，accept 之后还得人把文件拷回主树——链路里唯一的手工环节。

### 新增

- **`selfgraft resume <N>`**：把 accepted 轮次的工作树改动合回项目目录。改动清单取自工作树相对快照的
  `git status --porcelain -z`（含未跟踪文件），越界路径与 `node_modules` / `.selfgraft` / `.git` 一律拒绝；
  覆盖或删除之前，先把主树里的原件按相对路径备份到 `<workspace>/.selfgraft/resumes/NNN/backup/`。
- **复核是硬条件**：合并后在**主树**上重跑全部评价器，而不是相信工作树里的旧结论。
  出现「看守轮次里通过、现在失败」的闸门，或环境错误（`conclusive: false`），就按备份整体还原，
  并拒绝记录合并——合并没有半成品。
- `--dry-run` 只列出将要写入 / 删除的文件；`--keep-worktree` 合完保留工作树（默认移除）。
- 合并成功会：用复核结果刷新 `baseline.json`、把项目推到 L3、往 `lessons.md` 追一行、
  在 `round.json` 记下 `resume`（备份路径 / 清单 / 复核指标）、记一条 audit。
- 新增 4 个测试（合回 / 保留工作树 / 拒绝未裁决轮次 / 复核失败还原），测试总数 36 → 40。

### 已知边界

- 只支持 `accepted` 轮次，且每轮只能 resume 一次；in-place 轮次没有工作树，直接拒绝。
- 复核比对的是闸门结论，不是指标逐字节一致——工作树与主树的体积指标本来就不可比。
- 备份保留、不自动清理：`resumes/NNN/backup/` 是事后比对的证据；`resume --undo` 在 roadmap 上。

## [0.5.0] — 2026-11-27

首个公开发布版本（此前只是本机私有工具）。功能面与 0.4.1 一致，改动集中在「能不能给别人用」。

### 变更

- **改名**：SelfLoop → **SelfGraft**。CLI 命令 `selfloop` → `selfgraft`，环境变量前缀 `SELFLOOP_` → `SELFGRAFT_`，
  中央状态目录与项目侧画像目录 `.selfloop/` → `.selfgraft/`。
- **默认工作区改为当前目录**（原为作者本机的硬编码绝对路径）：`selfgraft init` 在哪跑就扫哪，
  仍可用 `--root` / `SELFGRAFT_HOME` 覆盖。
- **叙事重心改为「自迭代」**：README 以「学习 → 进化 → 一轮 → 循环往复」为主线，
  明确写出循环靠三件跨轮累积的东西成立（基线 / 教训 / 卡片），DESIGN 补 §0.1「自迭代的判据」。
  机制嫁接降为手段，不再当作项目的自我定义。
- 新增 MIT `LICENSE`、英文 `README.md`（含中文简介）、`docs/RELEASE.md` 发布清单、
  `.gitattributes`、GitHub Actions（Node 20/22 × Linux/Windows）。
- 新增 `examples/demo-site`：单文件静态页，配五条命令的快速开始（L1 → L2 → L3，零依赖、可离线跑完）。
- `docs/WORKREPORT.md` → `docs/CASE_STUDY.md`；文档里的本机绝对路径统一换成
  `<workspace>` / `<repo>` / `<home>` 占位。
- `package.json`：去掉 `private`，补 `files` / `keywords` / `repository` / `bugs` / `homepage`
  （`OWNER` 待填）。

### 验收

- `node --test` 36/36（约 2.1 s）。
- `examples/demo-site`：`adopt` 推断 L1 → `doctor` 全绿 L1 → L2（budget 2/2、html-static 3/3）
  → `eval --save-baseline` → 再跑一次 `doctor` → L3（baseline 存在才升 L3，`eval` 本身不动 level）。

## [0.4.1] — 2026-11-24

round 004：**类型棘轮收到 0**（Echo 6 → 0）。这一轮没改工具代码，改的是被迭代项目的类型债；
按 0.4.x 记录，是因为它验证了棘轮的终点形态（预算 0 时棘轮退化为硬闸门）。

### 变更

- `<workspace>\Echo`：`budgets.typeErrors` 6 → **0**；修 `src/components/AnalyticsPage.tsx`（5 处 TS2339）
  与 `src/components/Sidebar.tsx`（1 处 TS2322 `inert`）；baseline 重存为 0。
- 文档新增 `docs/CASE_STUDY.md`（当时叫 WORKREPORT，工作说明）：交付物清单、真实数字、12 个坑、对工作区文件的实际改动。

### 修复（被迭代项目侧）

- `AnalyticsPage.tsx`：`as const` 推断出的联合类型上只有一项带 `date`/`tip`，访问其它项就是 TS2339。
  改成显式 `interface SummaryStat { value: number | string; label: string; tip?: string; date?: string }`，
  5 处错误一次全消；顺带把 `stat.date!` 换成 `const date = stat.date` 收窄。
- `Sidebar.tsx`：React 18 的 `@types/react` 没收录 `inert`（React 19 才有），用展开 + 断言绕开，
  运行时仍是 `inert="true"`，行为不变。

### 验收

- round 004：预算 0 时先判 `build.types FAIL 6 > 0`（闸门在 0 处也会咬）→ 工作树里改两处 → `0 ≤ 0` 通过
  （tsc 0 处错误、exit 0、1497 ms）→ `decide 4 keep` → 回填主树 → `eval echo --save-baseline` 与 `doctor echo` 均 0 处、L3。
- `node --test` 未变（36/36，本轮不改工具代码）。

## [0.4.0] — 2026-11-24

第三个真实轮次（round 003：Echo 类型棘轮 12 → 6），以及**「工作树」这条可回滚链路第一次真跑通**。

### 新增

- **`selfgraft worktree <项目> [--dir] [--round N] [--force] [--remove]`**：从工作区当前状态（含未提交改动 +
  untracked 源码）建一个可回滚工作树。用 `git stash create` 取快照提交（不改动、不清理主工作区），
  detach 检出到中央 `.selfgraft/worktrees/`，`node_modules` 用 junction/symlink 链接（不复制依赖）。
  只补拷白名单扩展名（源码/配置/字体/图片）且 ≤5 MB 的 untracked 文件；`--remove` 先删联接再
  `git worktree remove`，**不动主目录依赖**。
- **`lib/worktree.mjs`**：`isGitRepo` / `snapshotCommit` / `untrackedFiles` / `copyUntracked` /
  `linkNodeModules` / `createWorktree` / `removeWorktree`。
- **`graft` 的 `--worktree` 改为「改造模式优先」**：显式给出工作树时，不再尝试自动装评价器
  （否则同一算子第二次施加会被误判成「重复安装」而拒绝）。
- **`judge` 的评价脚本发现与被评价目录分离**：`runAll(view, worktree || dir, outDir, { evalSourceDir: dir })`。
  工作树里没有 `.selfgraft/evals`，评价脚本仍从项目主目录发现，但 `SELFGRAFT_PROJECT` 指向工作树。
- 单测 `test/worktree.test.mjs`（2 例：带未提交改动/untracked、过滤大文件、依赖联接、`--remove` 不删主依赖、
  非 git 目录拒绝），`test/graft.test.mjs` 增加「工作树模式」用例。

### 修复

- **`judge --worktree` 评价了错误的目录**：曾把主目录当 `projectDir` 传给评价器，`SELFGRAFT_PROJECT`
  因此指向未改造的主树——改了工作树里的代码，量出来的却是主树的 12 处错误。这是「假的可回滚」。
- **untracked 文件全部补拷**：`git stash create` 不含 untracked，漏拷新建组件会多出
  `TS2307: Cannot find module './SyncSettingsContent'`；但无脑全拷会把 `Echo-USB-portable`、`release-win7-v2`、
  `android` 等 1517 MB 塞进工作树。现在按扩展名白名单 + 5 MB 上限，Echo 实测补拷 174 个、
  跳过 1208 个非源码文件、工作树 0.9 MB。

### 验收

- round 003：改前 `build.types FAIL 12 > 6`（闸门会咬）→ 工作树里改 `src/lib/useCustomOverlayScrollbar.ts`
  两行 → `build.types OK 6 ≤ 6`（tsc 1337 ms，6 处全 TS2769）→ `decide 3 keep` → 回填主树 →
  主树 `eval echo`/`doctor echo` 仍 6 ≤ 6、L3。
- 工作树命令冒烟：`worktree echo` → 快照 `bd83e0ff`、补拷 174、链接成功，工作树内 `tsc` 实测 6 处错误；
  `--remove` 后主目录 `node_modules/typescript` 完好、`git worktree list` 只剩 main。
- `node --test` → **36 tests / 36 pass**。

## [0.3.0] — 2026-11-24

第二个真实轮次（round 002：Echo ← 类型契约棘轮），以及**「环境错误被当成通过」这个真 bug** 的修复。

### 新增

- **`templates/evals/typecheck.mjs`**：把 `tsc --noEmit` 变成可数闸门。`op.type-contract` 现在可由
  `graft` 自动装入。gate 名 `build.types`，通过条件 `typeErrors <= budgets.typeErrors`（**棘轮**：
  默认零容忍，老项目把既存错误数写进预算，只许降不许升）。
- **`selfgraft drop <项目> [--reason] [--force]`**：把项目移出循环（写 `dropped: true`，**不删任何文件**），
  `report` 与 `listAdopted` 不再把它算进 adopt 数；历史轮次与教训保留。
- 卡片 `cards/t-typecheck-ratchet.md`（供体 murmur 的 CI 构建闸门，移植为类型棘轮）。
- 单测 `test/typecheck.test.mjs`（5 例，含用假 tsc 测解析/棘轮/环境错误）与 `test/drop.test.mjs`（3 例）。

### 修复

- **`SELFGRAFT_PROJECT` 传的是 `project.json` 的路径，不是项目目录**（`lib/eval-runner.mjs`）。
  后果：`typecheck` 找不到 `tsconfig.json` → exit 2 → 而 `judge` 仍然打印「✓ 通过」。修法：传目录，
  另加 `SELFGRAFT_PROJECT_FILE` 给需要 JSON 的评价器。
- **环境错误不再算通过**：`runAll` 新增 `conclusive`（`envErrors === 0`）；`judge` 在有 env 错误时
  打印「结论不可用」并返回非零；`decide keep` 直接拒绝。三态（fail / env / timeout）本来就分开，
  但之前只在 level 升降里生效，裁决路径漏了。
- **`tsc` 崩溃被读成「0 处错误」**：非零退出且一条 `error TS` 都解析不出来时（路径错、包装坏），
  现在一律 exit 2，不再 `0 <= 0` 判通过。
- `validateSchema` 把值为 `undefined` 的字段当类型错误（`$.entry: 期望 string，实际 undefined`），
  导致 `adopt` 对 electron 项目直接失败；现在 `undefined` 等同缺失，只有 required 才报。
- `round new --card <id>` 只认文件路径，导致 `op` 丢失、`graft` 报「需要人工改造」；
  现在也接受卡片 id（去 `cards/` 找），`graft` 另有从卡片补 `op` 的兜底。
- **`doctor` 默认不再跑 `project.build`**（改为显式 `--with-build`）：Echo 的 `npm run build`
  会经 `vite-plugin-electron` 重写 `dist/`、`dist-electron/`，还会一路跑 electron-builder
  产出 383 MB 的 `release2/` 且进程不退出。评价器不该有这种副作用。

### 验收

- Echo：`adopt` → L1；`graft` 装 typecheck → L2；`judge` → `build.types 12 ≤ 12 OK`（tsc 1.2 s）；
  `decide keep` → **L3**。把 `budgets.typeErrors` 临时改成 11，`eval echo` 立刻 `✗ 未通过`（exit 1），
  证明闸门双向可达；随后还原 12。
- `node --test` → 33 tests / 33 pass。

## [0.2.0] — 2026-11-24

第一个跑完的真实轮次（round 001：deep-arcade ← 杂 的 `t-collision-harness`），以及它逼出来的三处修订。

### 新增

- **`selfgraft graft --round <N> [--worktree <目录>] [--force]`**：执行一轮的移植。
  `op.regression-harness` 可**自动**装上评价器（只往 `.selfgraft/evals/` 加文件，不碰产品代码）；
  其余算子必须给 `--worktree`，graft 只记账并提示人工改造。
- 轮次记录新增 `graft` 字段（`mode: evaluator | worktree`、装入的评价器、改动文件）。
- `layout-collision` 新增两个指标：`skippedRotated`、`skippedClipped`——让"没检查到"的部分可见。

### 变更

- `layout-collision` 量矩形前先**按祖先 overflow 裁剪**（修跑马灯/省略号造成的假重叠），
  并**跳过旋转/斜切过的文字**（轴对齐矩形对贴纸式元素没有意义）。
- `adopt` 的预算下限从 64 KB 降到 8 KB：小页面（21 KB）拿到 64 KB 预算等于没有门槛。

### 修复

- **首跑 18 处 `layout.text-collision` 假阳性**：`Range.getClientRects()` 返回的是**未裁剪**的矩形，
  被 `overflow:hidden` 截断的文字（省略号、跑马灯）以及 `transform:rotate()` 的贴纸元素都会跟邻居"重叠"。
  裁剪 + 跳过旋转后同一页面复判为 **0 碰撞**（53 段旋转文字、18 段被裁文字被显式跳过）。

### 验收

- `round new --host deep-arcade --card cards/t-collision-harness.md --donor 杂` → `graft` → `judge` → `decide 1 keep`。
- deep-arcade：**L1 → L2（graft）→ L3（keep）**；`collisions 0`、`pageErrors 0`、`skippedRotated 53`、`skippedClipped 18`。
- 杂 装上新版评价器后 `doctor` 仍 L3、3/3 pass（`collisions 0`、`skippedRotated 0`）。
- `node --test`：22 / 22。

## [0.1.0] — 2026-11-24

首个可运行版本：M0（schema / 模板 / 算子库）+ M1（CLI），已用一个真实项目完成端到端验收。

### 新增

- **CLI**（`bin/selfgraft.mjs`，零依赖，单文件）：
  `init` / `adopt` / `doctor` / `eval` / `round new` / `judge` / `decide` / `card` / `ops` / `report` / `log`。
- **库**（`lib/`）：`util`（文件/时间/子进程/frontmatter）、`schema`（零依赖 JSON Schema 子集校验）、
  `scan`（只读扫描与 kind 推断）、`project`（画像读写与中央索引解析）、`card`（卡片校验）、
  `eval-runner`（发现/执行/汇总/与 baseline 比较）、`round`（轮次状态机与记账）。
- **Schema**：`schema/project.schema.json`、`schema/card.schema.json`。
- **模板**：`templates/identity.md`（身份契约）、`templates/card.md`（机制卡片）；
  `templates/evals/` 六类评价适配器：`budget` / `html-static` / `build` / `suite` / `layout-collision`。
- **算子库** `ops/ops.json`：`op.regression-harness` / `op.visual-material` / `op.layout-topology` /
  `op.state-boundary` / `op.persistence-swap` / `op.type-contract` / `op.render-strategy` /
  `op.a11y-baseline` / `op.copy-voice`，各带层、风险、典型 diff。
- **卡池** `cards/`：首个卡片 `t-collision-harness`（供体：杂；几何碰撞 + 横向溢出 + 页面错误三合一检测）。
- **测试** `test/`：22 个用例（`node --test`），覆盖 slug / fmtBytes / frontmatter / schema / 扫描分类 / 轮次。
- **文档**：`DESIGN.md`（设计，§8 已对齐实现）、`DEVELOPMENT.md`（过程档案与 8 个踩坑）、
  `docs/DECISIONS.md`（D1–D12）、本文件、`README.md`。

### 变更

- `adopt` 新增 `--target <文件>`：多入口目录必须点名，未指定时取最大并打印警告（D6）。
- `project.schema.json` 的 `id` 允许 CJK，以匹配真实中文目录名；卡片 `id` 仍强制 ascii（D7）。
- `templates/evals/test.mjs` 改名 `suite.mjs`，避免与 `node --test` 的自动发现撞名（gate 名仍为 `test.exit`）。
- `init` 的 kind 推断改为有界 **BFS** 标志物探测（`maxDepth=2`、`maxEntries=400`），修复大目录吃满预算、
  导致 ComfyUI / `Ted - Talk` / `Clothing - Classification` 被误判为 `docs-only` 的问题（D9）。
- `package.json` 的 `test` 脚本改为 `node --test`（Node 24 下 `node --test test/` 会报 Cannot find module）。

### 验收记录

- `init`：26 个目录 / 109 ms / L2+ 13 个。
- `adopt 杂`：三个评价脚本 + `budgets={bytes:462848,deps:0}`。
- `doctor 杂`：L2（3/3 pass）→ `eval --save-baseline` → **L3**；`collisions 0`、`pageErrors 0`。
- `node --test`：22 / 22 通过。

### 已知问题

- `judge` 无 `--worktree` 时为 in-place 评价，无回滚；`decide keep` 同样允许（D8）。
- 评价产物落中央 `runs/`，项目搬家丢历史（D5）。
- `kind` 为启发式推断；深度 > 2 的标志物可能漏判。
- 无并发保护。

## 未发布

- `resume`（断点续跑）与 `graft --worktree` 的自动建树/回收——依赖可靠的 git 工作树策略，等 pilot 第 2 轮之后再定。
- `layout-collision` 的 `SELFGRAFT_ROUTES`（点标签页/路由后再量）。
