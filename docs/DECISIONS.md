# 决策记录（ADR 风格）

> 每条只回答三件事：**当时在选什么**、**选了什么**、**代价是什么**。
> 只记"会被人质问"的决策，不记显而易见的实现细节。

---

## D1 进化单位是「机制卡片」，不是「项目」

**背景**：用户最初的设想是"项目 A 和项目 B 互相学习，各自进化"。

**决定**：把"互相学习"拆成可移植的**机制卡片**（problem / mechanism / assumptions / antipatterns / evidence / skeleton ≤ 40 行 / license），
一轮只允许移植**一张卡**的机制。

**理由**：项目级别的"互相学习"不可操作——没人知道"学什么"具体指哪一行代码，评价也无从下手。
卡片把"学什么"变成一个可评审、可拒绝、可复用的对象。

**代价**：提取卡片本身要花人力（scout）。短期看比"让 AI 直接改"慢。

---

## D2 取舍不能自动化，人必须在环里

**决定**：CLI 负责"提取 → 移植 → 评价 → 记账"，**`decide` 只能由人调用**；没有 `--auto` 开关。

**理由**：评价函数能判断"有没有变差"，不能判断"变好了没有"。把接受权交给模型，等于让它自己给自己打分。

**代价**：无法全自动跑一夜。但"一夜生成 40 个半成品"本来就是设计里明确要避免的风险。

---

## D3 `init` 只读，`adopt` 才写

**决定**：`init` 扫描整个工作区，**不写任何项目目录**；只有显式 `adopt <dir>` 才在项目里创建 `.selfgraft/`。

**理由**：工作区里有 26 个目录、几十 GB（Echo 325 MB、Clothing 217 MB）。一次误扫误写，代价远高于多点一次命令。

**代价**：新项目要两步（`init` 看全貌 → `adopt` 挑一个进循环）。

---

## D4 内置评价器是「模板脚本」，不是 CLI 里的魔法

**决定**：六类评价器以 `.mjs` 模板形式放在 `templates/evals/`，`adopt` 时复制进项目 `.selfgraft/evals/`，用户可读可改。

**理由**：评价逻辑是这个工具最关键、也最不通用的一层。把它藏进 CLI，用户就只能祈祷；摊开成脚本，用户可以改阈值、加 gate。

**代价**：升级模板不会自动更新已 adopt 的项目（故意的：评价标准变更是破坏性变更，必须显式）。

---

## D5 评价结果放中央 `runs/`，baseline 落项目

**决定**：`eval` 的产物（result.json、evaluator 输出、截图）写到 `<workspace>\.selfgraft\runs\<id>\<stamp>\`；
只有 `baseline.json` 与 `doctor.json` 写进项目 `.selfgraft/`。

**理由**：评价产物体积不稳（截图可能几 MB），写进项目会污染仓库、也可能撞上 Windows 长路径；baseline 是"项目当前水平"，必须跟着项目走。

**代价**：项目复制到别处就丢了历史运行记录。

---

## D6 `--target` 必填于多入口目录

**决定**：`adopt` 新增 `--target <文件>`；当 `static-site` 有多个 HTML 且未指定时，取体积最大的并**打印警告与候选列表**。

**理由**：「杂」目录里有三个页面，`readdir` 顺序不可依赖。评价测错对象会给出"通过"的假信号——比不评价更糟。

**代价**：多入口项目要多打一个参数。

---

## D7 项目 id 允许中文，卡片 id 强制 ascii

**决定**：`project.schema.json` 的 id 模式含 `\u4e00-\u9fa5`；`card.schema.json` 的 id 仍为 `^t-[a-z0-9][a-z0-9-]*$`。

**理由**：项目 id 是本地标识，跟着用户的语言走（`selfgraft doctor 杂` 比 `doctor za-kaoyan` 直观）；
卡片 id 是会被复制、提交、检索的传播标识，必须文件名安全、跨平台安全。

**代价**：两套命名规则，新用户可能疑惑——已在 README 里写明。

---

## D8 `judge` 不带 `--worktree` 时只警告、不拦

**决定**：允许 in-place 评价，打印醒目警告；`decide keep` 在 in-place 情况下也允许，同样警告。

**理由**：工作区有一半项目没有 `.git`，硬拦会导致新用户完全无法开始。先让流程跑通，再逐步收紧。

**代价**：可能污染 baseline（已知局限 #3）。后续版本应改为"in-place 的轮次永远不能被确认为 baseline"。

---

## D9 分类器用「有界 BFS 探测」而不是递归全扫

**决定**：`probe(dir, maxDepth=2, maxEntries=400)`，`stack.shift()` 广度优先，跳过 `node_modules/.git/dist/target/...`。

**理由**：第一版用 DFS，结果 `杂/_audit` 这种大目录把 400 条目的预算吃光，深层标志物（`build.gradle`、`package.json`）永远探不到，
导致 ComfyUI、Ted - Talk、Clothing - Classification 全被误判成 docs-only。

**代价**：深度 > 2 的标志物仍会漏（例如 `apps/mobile/android/build.gradle`）。当前判断是可接受的：漏判的后果是"多做一次 adopt"。

---

## D10 评价器失败分三态：fail / env / timeout，不合并

**决定**：evaluator 的 exit code `0=pass`、`1=fail`、`2=env error`；超时单列；没有 JSON 输出也算 `no-output`。
level 的升降只认 `pass`/`fail`，全 env 时不降级只是"未知"。

**理由**：把"项目变差了"和"环境缺依赖"混在一起，循环就会去修不存在的问题。
一个人为的证据：`layout-collision` 在没有 Chrome 的机器上返回 exit 2，若算作 fail，整个项目会被误降级。

**代价**：评价脚本作者必须严格遵守约定，否则结果会被判成 `no-output`。

---

## D11 过程本身要被记录（`log` + `lessons.md` + 本目录文档）

**决定**：每条命令 append 一行到 `.selfgraft/log.jsonl`；`decide` 同时写 `lessons.md`、`decisions.md` 与 `rounds/NNN/decision.md`；
开发过程写 `DEVELOPMENT.md`、决策写 `docs/DECISIONS.md`。

**理由**：用户明确要求"试错、过程都要记录"。对这个项目而言更是刚需：它卖的就是"过程变成资产"。

**代价**：写文档的时间是写代码的两倍——但这一次的两次事故（P4 分类器、P8 编码）都证明：不记下来，一周后就会重犯。

---

## D12 零依赖

**决定**：不引入任何 npm 依赖；`layout-collision` 需要的 `playwright-core` 通过**运行时探测**（`require` 失败则尝试 `SELFGRAFT_PLAYWRIGHT`，再尝试 `%USERPROFILE%\.dsh\tmp\mapcheck\node_modules\playwright-core`）。

**理由**：这个工具要在别人的机器上跑，`npm install` 是最常见的失败点（网络、代理、原生模块）。

**代价**：有些事做不了（比如真正的图像 diff）。当前用"几何量"（文字矩形重叠）替代，效果反而更稳、更快、更可解释。

---

## D13 `graft` 只自动化「装评价器」，其余移植必须有人

**背景**：设计稿里 `graft` 是"建工作树 + smith 改造"，落地时发现这两件事的成本完全不同。

**决定**：`graft` 分两种模式：

- `mode: evaluator`——当算子是 `op.regression-harness` 时，把评价器模板复制进 `.selfgraft/evals/` 并登记，**自动完成**；
- `mode: worktree`——其余算子必须由人指定 `--worktree`，`graft` 只写轮次记录、提示下一步，不代替人改代码。

**理由**：装评价器是**纯增量、不碰产品代码**的改动，回滚 = 删一个文件，没有风险；
改布局/换材质是语义改动，能不能回滚完全取决于工作树，而工作区一半项目没有 `.git`。
把它们塞进同一台机器，等于让"低风险动作"给"高风险动作"背书。

**代价**：L1 项目升级到 L2 很快（一条命令），但 L2 → 更好的 L2 仍然慢（靠人）。

---

## D14 评价器的"没检查到"必须显式计数

**背景**：round 001 首跑报了 18 处 `layout.text-collision`，人工看截图发现页面完全正常——
假阳性来自两处几何误差：`Range.getClientRects()` 返回**未裁剪**的矩形（省略号、跑马灯），
以及 `transform: rotate()` 的贴纸元素（轴对齐包围盒必然大于字形）。

**决定**：修掉假阳性之后，**不**把跳过的部分悄悄丢掉，而是加两个指标 `skippedRotated` / `skippedClipped` 一并输出。

**理由**：评价器最大的危险不是漏报，是**让人以为已经检查过了**。
"53 段旋转文字被跳过"这句话本身就是信息——它说明这个页面有大量贴纸式排版，覆盖率天然比普通页面低。

**代价**：报告更啰嗦；指标体系要求每个评价器都想清楚"我跳过了什么、为什么"。D10 的三态分法同理。

---

## D15 老项目用「棘轮预算」而不是零容忍

**背景**：Echo（Electron + React）想加类型闸门。`tsc --noEmit` 只读、1.3 秒，但一跑就是 12 处既存错误
（`AnalyticsPage.tsx` TS2339 ×5、`Sidebar.tsx` 的 `inert` TS2322、`useCustomOverlayScrollbar.ts` 的
React `MouseEvent` 遮蔽 DOM `MouseEvent` TS2769 ×6）。若闸门要求 0，round 002 第一天就是 fail，
结论只能是 revert——用户看到的不是"工具在守门"，是"工具在骂人"。

**决定**：把**当前错误数**写进 `budgets.typeErrors` 当上限，闸门只拦"变多"，每修一批就把数字往下调一档。
数字进 baseline，所以"棘轮松了没有"本身也是可比较的。

**理由**：闸门的第一属性是**被信任**。永远红的闸门会被无视（等同于没有闸门）；永远绿的闸门是装饰。
棘轮是唯一同时满足"第一天是绿的"和"确实在收紧"的形态。它把「绝对质量」换成「单调不变差」，这正是老项目
现实里能做到的事。

**代价**：有人（或后续轮次）必须真的把预算往下调，否则棘轮退化成"不许变坏"，一年后还是 12 处。
另外预算是个**会撒谎的数字**：它允许把这 12 处永远留着，所以它不能当质量报告用。

---

## D16 环境错误不能算通过，哪怕它"不是项目质量问题"

**背景**：round 002 首跑，`typecheck` 因为读不到 `tsconfig.json` 而 exit 2，`judge` 却打印「✓ 通过，可裁决」。
根因有两层：① `lib/eval-runner.mjs` 的 `SELFGRAFT_PROJECT` 传成了 `project.json` 的**文件路径**，而不是项目目录；
② `runAll` 的 `pass` 只要求"没有 fail"，env 错误被排除在 `failures` 之外——D10 定的三态在裁决路径上被合并了。

**决定**：`runAll` 增加 `conclusive = evaluatorCount > 0 && envErrors === 0`；`judge` 在 `!conclusive` 时
打印「结论不可用：N 个评价器是环境错误」并返回非零；`decide keep` 拒绝 `conclusive === false` 的轮次。

**理由**：三态分开统计的本意是"env 不该扣项目分"，但它绝不等于"env 等于通过"。评价器跑不起来时，
这一轮**什么也没证明**，把它记成 keep 会直接污染 baseline 和 level——比 fail 更糟，因为 fail 至少是信息。
"跑不起来的闸门等于没有闸门"和 D15 是同一句话的两面。

**代价**：环境缺依赖时轮次要卡住，必须先修环境（装 typescript、补 tsconfig）。这正是想要的摩擦。

---

## D17 `doctor` 默认不跑构建，构建要显式 `--with-build`

**背景**：`doctor echo` 卡了 2 分多钟被我杀掉——因为 `project.build = npm run build`，而 Echo 的构建经
`vite-plugin-electron` 重写 `dist/`、`dist-electron/`，并一路跑 electron-builder 产出 383 MB 的
`release2/`，最后还因为插件留着进程而不退出。

**决定**：`doctor` 只有显式 `--with-build` 才执行 `project.build`；默认打印一行"跳过（会写产物）"。

**理由**：评价器必须**可重复、无副作用、必退出**。构建三条全不满足（写文件、可能起 watch、耗时可到分钟级），
它不适合当每轮评价的默认项，适合当"发版前体检"。这和 D4（评价器是模板脚本不是魔法）一致：
副作用要让人**主动选择**，而不是替人决定。

**代价**：默认状态下构建坏了没人知道。补法是让真正的构建闸门进 CI（murmur 的做法，`release-build.yml`），
而不是塞进本地每轮循环。

---

## D18 给了 `--worktree` 就走改造模式，装评价器让位

**背景**：round 003 把同一张类型契约卡第二次施加到 Echo（预算 12 → 6）。`graft --round 3 --worktree <树>`
直接报「重复安装」，因为 `AUTOGRAFT` 命中 `op.type-contract`，而 `typecheck.mjs` 已经在 `.selfgraft/evals/` 里。
但这一轮根本不需要装评价器，它需要的是**在工作树里改代码**。

**决定**：`cmdGraft` 里 `--worktree` 显式给出时，改造模式优先于装评价器，也不再检查 `AUTOGRAFT` 里的文件是否已存在。

**理由**：`--worktree` 是用户表达「这一拍我要改代码」的唯一信号。信号在了还去装评价器，是把"同一张卡能用两次"
这个最基本的使用方式挡住了。自动装评价器只是**省一步**的便利，不能反过来限制主流程。

**代价**：`graft --round N --worktree X` 永远不装评价器。想装就得单独跑一次不带 `--worktree` 的 graft
（或者之前已经装过）——文档里写清楚，别让人以为它忘了。

---

## D19 被评价的目录与发现评价脚本的目录必须分开

**背景**：round 003 在工作树里修掉 6 处 `MouseEvent` 遮蔽后，`judge --worktree` 仍然报 12 处错误。
根因是 `cmdJudge` 把项目**主目录**传给了 `runAll`，于是 `SELFGRAFT_PROJECT` 指向未改造的主树——
评价的是被改之前的代码。修成"被评价目录 = 工作树"之后又暴露第二层：工作树里没有 `.selfgraft/evals`，
评价器发现为空，直接报「没有评价脚本」。

**决定**：`runAll(view, worktree || dir, outDir, { evalSourceDir: dir })`；`runEval` 增加 `sourceDir`
用于把 `file` 归一化成相对评价脚本目录的路径。`SELFGRAFT_PROJECT` 永远等于**被评价的那个目录**。

**理由**：这两件事天然不是同一个目录。评价脚本属于项目（跟着一起提交、一起评审），工作树只装被测代码。
把它们混成一个路径，就会出现"改了 A、量了 B"——这比报错危险得多，因为它返回的是**一个看起来正常的数字**。
P10（env 错误被当通过）和这一条是同一类病：结论有效性的前提条件没被显式建模。

**代价**：多一个参数、多一层理解成本；工作树里 `.selfgraft/` 缺失意味着 baseline 对比不可用
（`bytes`/`files` 这类大小指标与主树不可比），读数时要记得。

---

## D20 未提交改动用 `git stash create` 快照，untracked 按白名单补拷

**背景**：用户工作区通常有几十个未提交改动（Echo 是 54 个）。直接 `git worktree add HEAD` 会丢掉这些改动，
于是"改前"和"改后"的对比不再是同一个起点。另外 `git stash create` **不含 untracked**，
漏拷新建组件导致首测多出一条 `TS2307: Cannot find module './SyncSettingsContent'`；
而无脑补拷全部 untracked 又把 `Echo-USB-portable`、`release-win7-v2`、`android` 等塞进树里，
工作树从 0.9 MB 涨到 1517 MB。

**决定**：用 `git stash create` 取一个快照提交（不改动、不清理主工作区），`git worktree add <sha> --detach`；
untracked 用 `git ls-files --others --exclude-standard` 列出后，只拷扩展名在白名单内（源码/配置/样式/字体/图片）
且 ≤5 MB 的文件；`node_modules` 用 junction（Windows）或 symlink 链接。

**理由**：快照让"未提交的工作"成为可复现的起点；白名单 + 体积上限是**在真实事故之后**才加的——
1517 MB 的工作树会把"回滚"变成另一种破坏。链接而不是复制依赖，是因为 325 MB 的项目复制一次就够贵的了。
被跳过的文件数要打印出来（Echo 跳过 1208 个），沉默地少拷文件会让评价结果莫名其妙。

**代价**：大二进制 / 发布目录过不去，需要时得自己拷；白名单是启发式，新增语言（比如 `.vue`、`.svelte`）要记得加。
`git stash create` 在有冲突的中间状态下可能失败，这时退回 HEAD 并打印来源（读数前要看那一行）。

---

## D21 棘轮可以收到 0；收到 0 之后它就是一个零容忍硬闸门

**背景**：round 002 把 Echo 的既存 12 处类型错误写成预算（D15），round 003 修到 6、预算同步收到 6，
round 004 修到 0、预算收到 0。此时"棘轮"这个词已经名不副实——没有更低的档位了。

**决定**：不再为 0 造新机制。`budgets.typeErrors: 0` 就是普通的"不许有任何类型错误"，
和 0.1.0 的默认语义一致；棘轮只是**通往硬闸门的桥**，走到了就该拆桥。

**理由**：棘轮存在的唯一理由是"老项目第一天做不到 0"。做到了 0，再包一层"棘轮"只会让人以为还有余地。
保留同一套字段（`budgets.typeErrors`）而不是新增 `strictTypes: true`，也让读数与历史轮次可比
（`allowed 6 → 0` 是一条能画出来的下降曲线）。

**代价**：0 之后没有缓冲。升级 React 19、换 bundler、加一个库导致既有类型不兼容时，`eval` 会直接红，
而这一轮可能根本不是奔着修类型去的。应对方式是**临时把预算调回一个数再调回 0**（每个动作都进 log），
而不是给闸门加 always-pass 开关——后者一旦存在，就会在某个赶时间的晚上被打开。
