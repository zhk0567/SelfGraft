# SelfGraft · 跨项目自迭代工作台 — 设计文档 v0.1

> 状态：草案，待评审。日期：2026-11-23（终局/试点边界补记：2026-11-28）。
> 本文回答三个问题：这件事能不能做、做成什么形状、第一版怎么切。
> 范围：只定义工具本身。是否开跑试点、跑哪一对，另行决定（见 §12）。
> **终局 vs 试点**：终局供体池是市面上的优秀作品（抽可移植机制卡），不是本机文件夹；当前仅本地试点 + 搭架构，本地作品集是第一批可控供体，不是产品边界（见 §0.2、§12.3、[DEVELOPMENT.md §6](DEVELOPMENT.md)）。
---

## 0. 一页纸

**原始设想**：拿手边几十个项目互相学习，A 学 B 的 UI、B 学 A 的健壮性，学习→进化→再学习→再进化，循环往复。

**本设计的修正**：被进化的单位不是"项目"，而是**机制卡片**（一个最小可移植的做法 + 适用条件 + 证据 + 失败模式）。项目只是卡片的产地和落脚点。

**能自动化的**：提取候选机制、生成变异、跑机械评价、出对比证据、记账。
**不能自动化的**：判断"这算不算更好"。选择权必须留在人手里，否则一定优化到你没想要的地方（参考 chaos v3 被否：更花哨，但没有选择压力，只是噪声累积）。

**形态**：半自动工作台。CLI 先行，面板后做（面板本质是一个 review 页：一张卡 + 三张对比图 + 一个 keep/revert 按钮）。

**第一版成功的判据**：跑通一轮真实的"取卡 → 移植 → 评价 → 裁决"，产出可复核的前后证据，而不是产出"更好的项目"。

### 0.1 自迭代的判据

「自迭代」不是修辞，在这个工具里有两个可检验的判据，后面所有设计都服从它们：

**一轮的判据**：四拍齐全且留痕——一张卡（学习）、一棵工作树里的移植（进化）、一次机械评价（数字）、一次人的裁决（keep / revert / abandon）。缺任何一拍都不算一轮，只算一次改动。

**循环的判据**：三件东西跨轮累积，下一轮从它们开始——
**基线**让"更好/更坏"可比；**教训**让死路只走一次；**卡片**让成立的做法可再搬到第三个项目。
没有这三件，所谓自迭代就退化成反复重写；有了它们，第 5 圈才不等于第 1 圈重复。

被否掉的一轮也是循环的一部分：它留下记录，所以循环按"圈"推进，不按"赢"推进。

### 0.2 终局供体与试点边界

| | 终局 | 当前（仅本地） |
|---|---|---|
| **供体池** | 市面上的优秀作品（开源仓库、优秀产品机制） | `<workspace>` 下已 adopt 的本地项目 |
| **产出** | 可移植机制卡 → 自迭代闭环 | 同左；先用本地供体把闭环跑可信 |
| **不是什么** | 不是「整库拷贝」；也不是 WikiVectors 一类外部知识库 API 产品 | 本地作品集 ≠ 产品边界，只是第一批可控供体 |

终局若对接更大作品池或外部源，只借鉴「可溯源、可许可约束的片段 / 机制」抽取；SelfGraft 的闭环仍是机制移植 + 闸门 + 人裁决。扩外部源之前须满足本地试点完成判据（架构稳定、卡在 ≥2 受体验证、工具链可用、无 `--auto`），细则见 [DEVELOPMENT.md §6](DEVELOPMENT.md) 与 [docs/DECISIONS.md D25](docs/DECISIONS.md)。

---

## 1. 概念重构：从"互相学习"到"有界变异"

原设想里有两个隐含假设，需要拆掉：

**假设一：项目之间可以"学习"。**
项目没有权重，不会自己学。所谓学习，实际是三步：从供体提取一个**具体机制** → 在受体里重新实现 → 用受体的评价体系验证它是否成立。所以"学习"的产物必须是可审计的卡，而不是一段被 AI 读过的上下文。

**假设二：项目之间有共同语言。**
`<workspace>` 下的项目横跨 Kotlin/Android（Ted-Talk、Clothing Classification）、Python/FastAPI（atelier、deepwiki-open）、单文件 HTML（杂\考研作文模板线网）、Canvas + ffmpeg 渲染管线（lyric-video）、Flutter（PianoFlow）。没有中间层，"互相学习"只能学到皮毛——配色、圆角、暗色模式。**可迁移层必须先定义，否则这个计划从第一天起就在学皮毛。**

所以三件事同时成立才算"学到"：

1. 有一个**共同语言**（卡的 schema）；
2. 有一个**可证伪的假设**（不是"让它更好看"，而是"换成纸感底与墨色层级后，12 tab × 9 档文字碰撞仍为 0、体积增幅 ≤5%、正文对比度 ≥4.5:1"）；
3. 有一个**不看代码的评价者**（防止改造者自己给自己打分）。

这三条就是整个工具存在的理由。

### 1.1 保留原设想的哪部分

原日记里这句是对的，并且是设计的核心：

> 进化不是单向优化，它带有随机性……但相互学习又提供了边界，避免它朝不确定的方向滑走。

这对应进化算法里的**有界变异 + 选择**。边界必须落成工程实体，否则是空话：

| 边界 | 工程载体 |
|---|---|
| 改多少 | 预算：单轮 diff ≤ 300 行、新增依赖 ≤ 2 个、产物体积增幅 ≤ 5% |
| 能不能改 | 身份契约 `identity.md`：为什么存在 / 给谁用 / 什么调性 / 绝不做的事 |
| 改坏了怎么办 | 每个变异一个 git worktree + 一个 commit，评价不过自动 revert |
| 抄没抄 | 移植后与供体的文本相似度上限（shingle Jaccard ≤ 0.6） |

---

## 2. 核心对象

三张卡，加一份轮次记录。整个工具就是管理这四样东西。

### 2.1 项目画像 `project.json`

```json
{
  "id": "kaoyan-map",
  "name": "考研作文模板线网",
  "path": "<workspace>\\杂\\考研作文模板线网.html",
  "kind": "single-file-static",
  "stack": ["html", "vanilla-js", "css"],
  "level": "L2",
  "entry": "直接打开 html",
  "build": "node <tmp>\\mapcheck\\build_merge.mjs",
  "evals": ["evals/collision.mjs", "evals/budget.mjs"],
  "budgets": { "artifact_bytes": 410000, "deps": 0, "build_seconds": 30 },
  "license": "own",
  "git": false,
  "identity": ".selfgraft/identity.md",
  "known_debt": ["320 下 tabs 横滑余量约 26px", "小作文 compose 有 8 个 <11px 说明小字"],
  "last_round": 7
}
```

`level` 是硬门槛，见 §4.1。`license` 决定这张卡能不能带代码骨架，见 §7.1。

### 2.2 机制卡片 `technique card`

这是**唯一可流通的资产**。没有卡，"互相学习"就没有载体。

```json
{
  "id": "t-paper-ink-depth",
  "title": "纸感底 + 墨色层级：用材质而非字号建立长文阅读秩序",
  "donor": "Echo",
  "donor_path": "<workspace>\\Echo\\src\\styles\\paper.css",
  "op": "op.visual-material",
  "problem": "长文页面只有字号一个层级维度，扫描效率低、久读疲劳",
  "mechanism": "三层：极低对比纸纹（noise ≤ 4% 不透明度）→ 正文墨色分三档（#1b1a17 / #3c3830 / #6b6459）→ 分隔用 1px 墨线而非色块",
  "skeleton_lines": 38,
  "portability": { "stack": ["css"], "deps": [], "coupling": "low" },
  "assumptions": ["浅色主题", "正文以段落为主，不是表格密集型"],
  "antipatterns": ["深色主题下纸纹会显脏，需换为颗粒噪声或直接禁用", "表格密集页面加纸纹会降低数字可读性"],
  "evidence": {
    "donor_metric": "Echo 正文区对比度 12.8:1，日阅读时长中位数 21min（人工记录）",
    "port_cost": "38 行 CSS + 2 个色板变量",
    "verified_in": []
  },
  "license": "own",
  "created_round": 1
}
```

字段约束（写进 schema 校验）：

- `mechanism` 必须具体到能被别人复现——写"用材质建立层级"是废话，写"三层 + 具体色值 + 描边宽度"才算。
- `skeleton_lines ≤ 40`。超过 40 行说明这不是一张卡，是一个模块，应该拆。
- `assumptions` 和 `antipatterns` 至少各一条。**没有反例的卡一律拒收**——这是防止"什么都能套"的空话卡。
- `license` 为 `idea-only` 时，`skeleton` 字段必须为空（见 §7.1）。

### 2.3 轮次记录 `rounds/NNN.md`

```markdown
# Round 007

- 供体 / 受体：Echo → kaoyan-map
- 卡片：t-paper-ink-depth
- 算子：op.visual-material
- 假设：换纸感底与三级墨色后，12 tab × 9 档文字碰撞仍为 0、体积增幅 ≤5%、正文对比度 ≥4.5:1
- 变异：worktree wt/007，diff +61 −14（3 文件）
- 评价：PASS — 碰撞 0 / 溢出 0 / pageerror 0 / bytes +3.1% / 对比度 9.2:1
- 裁决：keep（人工，2026-11-23）
- 教训：纸纹在 390 宽下网格太密，莫尔纹明显；改成 320px tile 后消失
```

最后一行的"教训"是复利资产。它进全局 `lessons.md`，下一轮 brief 只带最相关的 5 条。

---

## 3. 一轮的四拍

保留"学习 / 进化"两个词，但中间切开，因为**没有验证的学习产出的是幻觉**。

```
        ┌──────────── 循环 ────────────┐
        │                              │
  ① 假设 ──► ② 变异 ──► ③ 评价 ──► ④ 裁决
  (选卡+算子)   (worktree)   (脚本+出图)   (keep/revert)
        │                              │
        └──── 教训 / 卡片回填 ─────────┘
```

**① 假设**：从卡池按算子抽 1 张卡，写一句可证伪的假设，绑定 gate 清单。抽不到合适的卡就换供体，不要硬凑。
**② 变异**：建 worktree，只做这一张卡的移植 + 一个算子的微调。预算是硬的，超了当场拒。
**③ 评价**：judge 角色跑脚本，出 `result.json` + 三张对比图（前后各一张 + 差异热区）。judge 不看代码，只跑命令。
**④ 裁决**：人看图和数字，keep 或 revert。keep 之后才由 `resume` 把工作树合回主树并在主树上复核（0.6.0）；revert 也要写轮记录（失败同样是资产）。

### 3.1 状态机

```
draft → grafted → evaluated → accepted | rejected
                  ↘ build_failed → (retry ×1) → abandoned
```

- `build_failed` 允许带错误信息重试一次；二次失败直接 abandoned，不追。
- 时间盒：单轮 90 分钟，超时 abort 并记录卡在哪一步。
- 任何一个 worktree 存活超过 7 天 → 自动清理并在 report 里点名。**这一条是为了不让工具加速腐化你本来就有一堆半成品的目录。**

### 3.2 否决的价值

人工否决是**最强的选择压力**，比任何自动指标都强。所以：

- 否决原因必须写进轮记录，并被解析成两类：一是"指标没抓到的问题"（→ 该加 gate），二是"审美/方向不符"（→ 该回填 identity 或卡片的 antipatterns）。
- chaos v3 那种"更花哨但被否"的情况，应该被系统识别为**指标与偏好脱节**，而不是记一句"用户不满意"就完。

---

## 4. 评价层

### 4.1 分级（进循环的门槛）

| 级别 | 条件 | 允许的动作 |
|---|---|---|
| **L0** | 没有可跑的入口/脚本（纯文档、纯素材） | 只读。禁止改代码 |
| **L1** | 有 build 命令且跑得通 | 只允许"补评价"类改动（bootstrap） |
| **L2** | build + 至少一个机械 gate（无 JS 错误 / 测试通过 / 渲染无错） | 可进自动循环 |
| **L3** | L2 + baseline + 预算 + 视觉回归 | 可进自动循环，且可跨轮比较 |

> **L1 → L2 的升级本身就是最有价值的一种移植。** 把供体的评价脚本搬给受体，等于给受体装上感觉器官。这条路径应该被当成一类特殊的卡（`op.regression-harness`），优先级高于视觉类卡片。

### 4.2 评价适配器协议

每个项目在自己的 `.selfgraft/evals/` 里放脚本，统一契约：

```
node .selfgraft/evals/<name>.mjs --root <project-path> --out <json-path>
exit 0 = pass, 1 = fail, 2 = 环境错误（不计入评价）
```

输出：

```json
{
  "evaluator": "collision",
  "metrics": { "text_collisions": 0, "h_overflow": 0, "pageerrors": 0 },
  "gates": [
    { "name": "no-text-collision", "pass": true, "detail": "12 tabs × 9 sizes" },
    { "name": "no-h-overflow", "pass": true }
  ],
  "artifacts": ["F:\\...\\rounds\\007\\before.png", "F:\\...\\after.png"]
}
```

内置适配器（第一版只需这六个）：

| 适配器 | 作用 | 现成资产 |
|---|---|---|
| `build` | 构建成功 + 耗时 | 各项目自己的 build |
| `test` | 测试全绿 | PianoFlow `test/`、Clone、Aletheia |
| `behavior` | 无 JS 错误 + 关键交互走通 | `_audit\audit4.mjs` 的 pageerror 部分 |
| `visual` | 截图对比 + 文字碰撞/溢出 | `_audit\audit4.mjs`、`rectdump.mjs` + `diffrects.cjs` |
| `render` | 媒体产物全量解码无错 | `lyric-video\export.mjs` + ffmpeg |
| `budget` | 体积 / 依赖数 / 构建时长 | 通用脚本，10 行 |

### 4.3 Tripwire（触发即停的报警项）

每个项目至少配一个"静默坏死"探测器。这不是锦上添花——`build_merge.mjs` 的 `scopeCSS()` 没剥注释，导致小作文四条响应式规则**在合订版里从来没生效过**，就是没有探测器时的典型下场：改动看起来成功，实际上是死的。

可用的 tripwire：几何 diff（元素位移非零即报）、CSS 规则生效性抽查（选择器命中数）、产物 sha 与预期不符、渲染帧数/时长变化。

### 4.4 评价结果的可比较性

- 每轮评价必须和 `baseline.json` 比，不比"上一轮"（否则误差会累积成漂移）。
- baseline 只在 keep 时更新，且保留历史版本。
- 指标缺失（evaluator 没跑起来）视为 **fail**，不视为"无变化"。这条能挡住绝大多数"看起来没坏"。

---

## 5. 多样性与反收敛

原日记里的两个卡点，一个在 §6（上下文），另一个在这里。

> 随机性不够强，项目进化不了多久就到达临界值，无法产生期望的波动。

**诊断**：提高 temperature 只会增加措辞噪声，不会增加设计多样性——模型翻来覆去还是"加载骨架、暗色模式、无障碍"。而且单项目连续变异的改进空间本来就有限，收敛到局部最优不是 bug，是数学必然。

**四处改造**：

**(a) 供体轮换。** 跨领域的供体是免费的多样性来源：A 的交互模式对 B 就是新基因。规则：同一供体不得连续两轮使用；每三轮至少一张跨领域卡（栈不同或领域不同）。

**(b) 算子库显式枚举。** 不给模型自由发挥，从库里抽 1–2 个算子。

| 算子 | 层 | 典型 diff | 风险 |
|---|---|---|---|
| `op.regression-harness` | 工程 | 100–250 | 低（只加检测） |
| `op.visual-material` | 视觉 | 30–80 | 低 |
| `op.layout-topology` | 视觉 | 50–150 | 中 |
| `op.state-boundary` | 工程 | 40–120 | 低 |
| `op.persistence-swap` | 数据 | 80–200 | 高 |
| `op.type-contract` | 工程 | 100–300 | 中 |
| `op.render-strategy` | 性能 | 80–250 | 中 |
| `op.a11y-baseline` | 交互 | 20–60 | 低 |
| `op.copy-voice` | 文案 | 10–40 | 低 |

**(c) 退火。** 接受阈值随轮次收紧：前 10 轮允许总分 −5% 的改动（换探索），之后只接受不下降。这是为了主动跳出局部最优。

**(d) QD 存档（保留"不同的好"，而不只是"最好的"）。** 每张卡按行为特征打分，分格存放：

- 视觉表现力（有/无机械 gate 可测？可用对比度、层级数、碰撞数代理）
- 工程健壮性（gate 数量、测试覆盖、错误边界数）
- 性能（体积、构建时长、首屏）
- 可维护性（模块数、类型覆盖、文档完整度）

每格保留最优者，被淘汰的也留档。这样"进化"不会把 20 个项目都拉成同一个样子——同质化是原设想最大的隐性风险。

---

## 6. 上下文与 Agent 编排

> AI 有上下文长度限制，达到某个值就无法继续。

**诊断**：这不是记忆问题，是工作台问题。状态必须外置成文件，上下文只装"本轮要做的事"。上限从"一次能装多少"变成"硬盘能装多少"。DSH 的交接单机制是同一套思路，直接用。

### 6.1 每轮 brief ≤ 2000 字

```markdown
# Round 007 brief
## 任务
把卡 t-paper-ink-depth 移植到 kaoyan-map，只做这一件事。
## 受体要点（摘要，不要读全文）
单文件 HTML，~400KB，12 个 tab；已有 audit4 碰撞检测；CSS 变量在 :root。
## 硬约束
diff ≤ 300 行；不加依赖；体积 ≤ 430KB；不得动 <svg id="netmap"> 的几何。
## 验收命令
node .selfgraft/evals/collision.mjs --root . --out ../out/col.json
node .selfgraft/evals/budget.mjs --root . --out ../out/bud.json
## 相关教训（top 5）
- 改 svg 必须同时跑 rectdump，否则字压线会静默回归。
- ...
## 禁止
不要改评价脚本；不要改 identity.md；不要顺手重构。
```

### 6.2 三个角色，三个小上下文

| 角色 | 读什么 | 写什么 | 禁止 |
|---|---|---|---|
| **scout**（产卡） | 供体源码 + README + 一张运行截图 | `technique card` | 禁止改任何文件 |
| **smith**（改造） | 受体 + 卡 + brief | 代码 | 禁止改 evals / identity |
| **judge**（评价） | 只读命令与结果 | `result.json` + 对比图 | **禁止看代码** |

judge 不看代码是刻意的：一旦它能看代码，就会开始"为了让指标过而调整指标"。权限隔离比提示词约束可靠。

### 6.3 记忆分层

- `lessons.md`（全局）：每轮一行教训，带项目/栈标签。
- `identity.md`（项目级）：人类手写，几乎不变。
- `baseline.json`（项目级）：机器写，只在 keep 时更新。
- brief 里只带按标签匹配的 top-5 教训，不塞全量历史。

### 6.4 断点与幂等

每拍结束都落盘状态，扫描与评价全部幂等（同一输入同一输出，产物带内容哈希）。崩溃后从最近一次落盘的状态重跑该拍即可，不必从头开始。「从断点自动续跑」本身还没做成命令；`resume` 现在的含义是另一件事：把 accepted 轮次合回主树（§8）。

---

## 7. 安全与合规

### 7.1 许可证闸门（做"给大家用的工具"时的第一个合规问题）

- `init` / `adopt` 阶段读每个项目的 LICENSE / README / package.json 的 license 字段，写入 `project.json`。
- 未确认的一律按 `idea-only` 处理：**只允许抽象思想与做法描述，卡里不得出现可编译代码骨架。**
- 已知第三方仓库在人工确认前全部 `idea-only`。GPL 系传染性许可证的项目禁止作为代码供体。
- 卡片的 `license` 字段随卡走。移植时若 donor 卡是 `idea-only` 而 smith 生成了代码，判为违规，直接 reject。
- **终局外部供体**（登记后）：license **必填**；缺省或未知不得产出带 skeleton 的卡（与 §0.2、D25 一致）。本地试点同样遵守，不因「自己的文件夹」放宽。
### 7.2 身份契约

`identity.md` 三项：为什么存在 / 给谁用 / 绝不做的事。触及"绝不做"的改动需要人工签字，不能由 keep/revert 自动通过。

### 7.3 隔离与回滚

- 所有变异在 `git worktree` 里做。非 git 项目在 `init` 时先 `git init` + baseline commit（**这一步是强制的**，没有它就没有回滚，也就没有安全的随机性）。
- 每个变异一个 commit，message 带 `round=N card=<id>`。
- revert 是 `git worktree remove --force`，不留残骸。

### 7.4 相似度上限

移植后对"新增代码 vs 供体对应片段"算 shingle Jaccard。> 0.6 视为抄而不是学，标 `copy-suspect`，必须人工确认。这一条同时是许可证保护和"学皮毛"的探测器。

### 7.5 别的边界

- 不自动合并到主干。keep 由人按，工具只负责准备好可合并的分支和证据。
- 不碰 L0 项目。
- 不碰有生产流量的项目（QQ_Bot 有阿里云生产环境，属于这一类）。

---

## 8. 目录与命令

### 8.1 布局（v0.4.0 实现现状）

```
<repo>\           # 工具代码（本仓库）
  DESIGN.md  DEVELOPMENT.md  README.md  CHANGELOG.md
  bin\selfgraft.mjs                # 单文件 CLI，零依赖
  lib\                            # util / schema / scan / project / card / eval-runner / round / worktree
  ops\ops.json                    # 九个算子（op.*），带层/风险/典型 diff
  templates\
    identity.md  card.md          # 身份契约、机制卡片
    evals\                        # 六类评价适配器模板（adopt 时复制进项目，用户可改）
      budget.mjs html-static.mjs build.mjs suite.mjs layout-collision.mjs typecheck.mjs
  schema\                         # project.schema.json / card.schema.json
  cards\                          # 卡池：t-*.md（frontmatter JSON + 四节正文）
  test\                           # node --test，36 个用例

<workspace>\<project>\.selfgraft\   # 跟代码走，可随仓库提交
  project.json                    # 画像 + level + budgets + evals 清单
  identity.md                     # 与 .selfgraft 同级（在项目根），身份契约
  evals\*.mjs                     # 该项目的评价脚本
  baseline.json                   # 上一次被接受的指标
  doctor.json                     # 最近一次复核报告

<workspace>\.selfgraft\          # 中央工作区，不进任何仓库
  index.json  scan.md             # init 的只读扫描结果
  runs\<id>\<stamp>\              # 每次 eval 的产物（result.json + evaluator 输出 + 截图）
  rounds\001\{round.json,brief.md,result.json,decision.md}
  log.jsonl                       # 审计轨迹（每条命令一行）
  lessons.md  decisions.md        # 教训与裁决（追加，不覆盖）
  worktrees\<id>-r00N-<stamp>\    # selfgraft worktree 建的隔离树（node_modules 是 junction）
```

与设计稿的差异（都是"先能跑"换来的）：

- `adapters\` 改名为 `templates\evals\`：内置评价不是藏在 CLI 里的魔法，而是**可读可改的脚本**，`adopt` 时复制进项目。
- 评价产物放中央 `runs\`，不写项目目录——避免评价把项目搞脏；代价是项目搬走会丢历史。
- 卡池在工具仓库的 `cards\`，不放中央 `archive\`：卡是资产，应该跟着工具走、能提交、能评审。

### 8.2 命令（v0.4.0 已实现）

```bash
selfgraft init   [--root <工作区>] [--json]        # 只读扫描全部目录 → index.json / scan.md
selfgraft adopt  <目录> [--id] [--license] [--target <文件>] [--init-git] [--force]
                                                  # 建 .selfgraft（画像/身份/评价脚本）
selfgraft doctor <项目> [--with-build] [--skip-build]  # 复核 level：跑全部评价（构建默认跳过，会写产物）
selfgraft eval   <项目> [--save-baseline] [--json] # 只跑评价，可选更新 baseline
selfgraft round  new --host <项目> --card <卡片或 id> [--donor] [--hypothesis "…"]
selfgraft worktree <项目> [--dir <路径>] [--round <N>] [--force] [--remove]
                                                  # 从含未提交改动的工作区建/删隔离树
selfgraft graft  --round <N> [--worktree <目录>] [--force]   # 给了 --worktree 走改造模式；否则装评价器
selfgraft judge  --round <N> [--worktree <目录>]   # 评价这一轮 → result.json（env 错误 → 结论不可用）
selfgraft decide <N> keep|revert|abandon [--note "…"]   # keep 要求 pass 且 conclusive
selfgraft resume <N> [--from <工作树>] [--dry-run] [--keep-worktree]
                                                  # 仅 accepted：合回主树 → 主树复核 → 不过整体还原
selfgraft drop   <项目> [--reason "…"] [--force]   # 退出循环：只打标记，不删任何文件
selfgraft card   validate <文件> | new --id <id> … | list
selfgraft ops    list
selfgraft report                                   # 工作区总览
selfgraft log    "一句话" [--kind try|dead-end|note]
```

`graft` 有两类行为，按**有没有给 `--worktree`** 分流：

- 给了 `--worktree`：改造模式优先（只记账 + 提示在树里改），不再尝试装评价器。
  否则同一算子第二次施加会被误判成「重复安装」而拒绝。
- 没给：只有两类算子能自动装评价器（只往 `.selfgraft/evals/` 加文件，不碰产品代码，删文件即回滚）：
  `op.regression-harness` → `layout-collision.mjs`，`op.type-contract` → `typecheck.mjs`。
  其余算子（改布局、换材质、拆状态）必须给 `--worktree`。

工作树的实现取舍：

- 用 `git stash create` 取快照提交：**不变动、不清理**主工作区，同时把未提交改动带进树里。
- `git stash create` 不含 untracked，所以补拷一轮；但只拷白名单扩展名且 ≤5 MB
  （第一次无脑全拷，Echo 的工作树涨到 1517 MB）。`node_modules` 用 junction/symlink 链接，不复制。
- 被评价目录 = 工作树（`SELFGRAFT_PROJECT`），评价脚本发现 = 项目主目录（工作树里没有 `.selfgraft/`）。
  这两者分开是关键：第一次跑就把主目录当成了被评价对象，量出来是主树的旧错误。
- 非 git 项目不支持建树（本工作区一半项目没有 `.git`），也不会偷偷 `git init`。
- `resume`（0.6.0）把 accepted 轮次合回主树：只读工作树相对快照的改动清单（含未跟踪文件），越界路径与 `node_modules` / `.selfgraft` 一律拒绝；
  覆盖前把主树原件备份到中央 `resumes/NNN/backup/`，合完在**主树**上重跑评价器，闸门不过就整体还原——「合并没有半成品」是这条链路的硬约束。

---

## 9. 工具形态与商业化

**别卖"AI 自动写代码"。** 那个赛道挤爆了，而且交付不了承诺（本设计的第一条结论就是"选择不能自动化"）。

真实的单点价值是**跨项目模式资产库**：把散落在项目里、只存在于作者脑子里的好机制，变成可检索、可移植、带证据和反例的资产。这件事对"一个人维护很多项目"的人是真痛点；本地作品集是试点种子库，终局供体则面向市面优秀作品（§0.2），仍产出机制卡而非整库拷贝。
可卖形态，按可行性排序：

1. **开源核心 + 团队版**：核心（卡片 schema、评价适配器、CLI）Apache-2.0 开源；团队版提供私有资产库共享、权限、审计。企业里"多个 repo 之间复用最佳实践"是刚需。
2. **独立开发者订阅**：一人多项目场景，云端资产库 + 本地 CLI。
3. **教学/内容包**：你的项目就是案例集。这个最轻，也最能验证"卡片 schema 到底有没有用"。

---

## 10. 明确不做（Non-goals）

- 不做无人值守的自动进化。§0 已说明理由。
- 不做跨栈代码翻译器（Kotlin → JS 这种）。跨栈只迁移"做法"，不迁移代码。
- 不替代品味。人否决永远有一票。
- 不自动合并主干。
- 不对 L0 项目做任何代码改动。
- 不做"给所有项目统一加暗色模式/加载骨架"这类批量套壳——那正是同质化的来源。

---

## 11. 里程碑

| 阶段 | 交付 | 验收 |
|---|---|---|
| **M0** | 本文档 + 卡片/画像 schema + 三个模板 | 能手工填出一张合格卡，schema 校验通过 |
| **M1** | `init` / `doctor` / `eval` / `judge` / `decide` 跑通单个项目 | 对作文线网跑一次 eval，结果与 `_audit\audit4.mjs` 手工结果一致 |
| **M2** | 一轮真实移植（跨项目）+ 资产库检索 | 产出一张卡 + 一次移植 + 前后证据 + 轮记录，且能被第二个人复现 |
| **M3** | `graft` 自动化 + 三角色编排 + 断点续跑 | 无人干预下完成 3 轮（人只做裁决） |
| **M4** | 面板（review 页）+ `report` | 一屏看清"这周动了什么、值不值" |

每个里程碑都必须能回答一句："这一步证明了什么假设？" 不能回答就不要做。

---

## 12. 待定的两件事（并附我的推荐）

1. **试点选哪一对**：推荐 Echo（供体，UI/材质）→ 考研作文线网（受体，已有机械评价）；同时反向把 `_audit\audit4.mjs` 的"碰撞 + 溢出 + pageerror"做成卡搬进 Echo。反向那张卡价值更高——它把受体从 L1 拉到 L2，而这是所有后续循环的前提。（此后真实轮次已按本地试点推进；选型细节以中央 `lessons.md` 为准，不把本机路径写进工具仓。）
2. **先做哪个里程碑**：推荐 M0 + M1，即先把评价与记账的地基做实，再谈移植。理由：没有 baseline 的移植，事后无法判断"变好了还是只是变了"。

### 12.3 终局供体接入（开放，不阻塞当前试点）

本地试点完成判据满足之前，不实现「登记 git URL / 发布包 / 精选案例库」等外部供体接入。开放问题时只钉三条产品约束：

1. 外部供体产出机制卡，禁止整库拷贝；
2. 外部作品 license 必填，未确认 = `idea-only`（§7.1 强化）；
3. 与向量知识库 API 可借鉴「更大优秀作品池」的溯源抽取，但产品闭环不变。

---

## 13. 开放问题

- **终局供体登记形态**：git URL / 发布包 / 精选案例库如何统一成「可抽卡的供体记录」，且不把用户私有路径写进公开卡池？（见 §0.2、§12.3、D25）
- **卡片粒度**：现在按"一个机制"切。但有些机制必须成组才成立（比如"纸纹 + 墨色 + 墨线分隔"）。是允许 `bundle` 类型卡，还是强制拆成三张？倾向允许 bundle，但要求 bundle 内每张卡可独立验证。
- **QD 行为特征怎么量化**：四个维度里，"视觉表现力"和"可维护性"没有可靠机械指标。用 LLM 打分不稳定（同一输入两次打分可能差一档），用它做存档分格的键会把噪声固化。备选：用代理指标（层级数、对比度档数、模块数、类型覆盖），承认它是粗糙的。
- **评价被篡改**：smith 理论上可以改 `evals/`。第一版靠 git diff 检查 + evaluator 内容哈希；更严格要靠 judge 在独立 worktree 里跑 donor 侧的 evals。要不要上到这个强度，取决于工具给谁用。
- **Windows 长路径与 worktree**：25 个项目里有些路径已经很长（含中文与空格），`git worktree` 在 `<workspace>\.selfgraft\worktrees\` 下大概率撞 260 限制。可选：worktree 放短路径根 + 符号链接；或对非 git 项目用目录快照代替 worktree。
- **非 git 项目**：`init` 时强制 `git init` 会改动用户目录。需要明确征得同意（本会话已验证策略为不询问审批，所以这一条必须在文档里写死为"默认不动，需显式 `--init-git`"）。

---

## 附录 A · 第一轮预演（不执行，仅验证设计是否自洽）

### A1 卡：Echo → kaoyan-map，`op.visual-material`

- **假设**：换纸感底与三级墨色后，碰撞仍 0、溢出 0、体积 ≤430KB、正文对比度 ≥4.5:1，且不出现莫尔纹。
- **Diff 预估**：CSS 变量区 +38 行，`body` 背景 +6 行。
- **Gate**：`collision`（12 tab × 9 档）、`budget`、`contrast`（新增，10 行）。
- **最可能的失败原因**：单文件页已有 `--panel` 等变量体系，纸纹叠在 `content-visibility` 容器上会导致截图对比不稳定；`audit4` 的 Range 碰撞检测对噪声背景不敏感，反而看不出问题——说明这个假设有一半是"盲的"，需要补 `contrast` gate 才有意义。

### A2 卡：`_audit\audit4.mjs` → Echo，`op.regression-harness`

- **假设**：把碰撞 + 溢出 + pageerror 三件套移植进 Echo 后，能在其 vite 构建页面上跑出 0 报错，且故意注入一处 `white-space:nowrap` 能被抓到。
- **注意**：Echo 是 Electron + vite，页面不是单文件，evaluator 需要 `vite preview` 起服务；`content-visibility` 预处理不需要（那是合订版特有的），但要防 Electron 的 `file://` 与 `http://` 差异。
- **价值**：Echo 从 L1 升到 L2，之后才有资格当"进化的受体"。

### A3 预演暴露的设计缺口

1. **预算里的"体积"对非单文件项目没意义**，需要按 `kind` 定义不同的预算字段（`artifact_bytes` / `bundle_kb` / `apk_mb`）。
2. **对比度 gate 不在六个内置适配器里**，但视觉类卡几乎都需要它 → 升为内置（第七个）。
3. **A1 的假设有一半测不到**（"久读疲劳"），说明假设必须只包含可测项，不可测的写成"观察项"并单独列出，不许混进 gate。
