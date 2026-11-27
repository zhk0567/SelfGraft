---
{
  "schema": 1,
  "id": "t-typecheck-ratchet",
  "title": "类型契约棘轮：用既存错误数当预算的 tsc 闸门",
  "donor": "murmur",
  "donorPath": ".github/workflows/release-build.yml",
  "op": "op.type-contract",
  "problem": "老项目想加类型检查当门槛，但一开就是几十处历史错误；零容忍的闸门永远是红的，红了就没人看，最后等于没有闸门。",
  "mechanism": "供体 murmur 不靠人记得跑构建：打 tag 就先 npm ci 再 npm run tauri:build，构建失败则发不出 Release——把「能不能构建」变成发版的前置条件，而不是口头约定。移植到受体时改成棘轮：把当前既存错误数写进 budgets.typeErrors 当上限，闸门只拦「变多」，每修一批就把数字往下调一档，直到归零。为什么有效：闸门第一天就是绿的（可被信任），而它又能机械地阻止回归；数字本身成为一个可见的、单调下降的进度条。",
  "skeleton": "// gate: 只拦变多\nconst tsc = spawnSync(process.execPath, [tscPath, '--noEmit', '-p', tsconfig], { cwd: project, encoding: 'utf8' });\nconst errors = (tsc.stdout + tsc.stderr).split(/\\r?\\n/)\n  .map((l) => l.match(/^(.*?)\\((\\d+),(\\d+)\\):\\s+error\\s+TS(\\d+):\\s*(.*)$/))\n  .filter(Boolean)\n  .map((m) => ({ file: m[1], line: +m[2], code: 'TS' + m[4], message: m[5] }));\nconst allowed = Number.isInteger(budgets.typeErrors) ? budgets.typeErrors : 0;\nconst pass = errors.length <= allowed;\n",
  "portability": { "stack": ["node", "typescript"], "deps": [], "coupling": "low" },
  "assumptions": [
    "受体有可用的 tsconfig.json，且本地 node_modules 里有 typescript（没有则评价器 exit 2，属环境错误而非 fail）",
    "存在一种只读的类型检查方式：tsc --noEmit 不写产物，不会因为评价而改动项目",
    "既存错误数是稳定的：不因机器/时间波动（纯类型错误满足，涉及 lib 版本的 missing types 不满足）",
    "有人（或后续轮次）会真的把数字下调，否则棘轮会永久停在初始值，退化成「不许变坏」而非「持续变好」"
  ],
  "antipatterns": [
    "项目没有任何类型检查意愿时别装：数字只会成为一块永久不变的天花板，制造虚假的安全感",
    "把 budgets.typeErrors 一次设得远低于实测值：闸门第一天就红，等于重演被否掉的零容忍方案",
    "需要跑完整构建（vite build / tauri build）才能发现的问题：tsc 看不到，别指望这张卡覆盖",
    "tsc 本身超过评价超时（大仓库 3 分钟以上）时不适合进每轮循环，应改为每日/发版级闸门"
  ],
  "evidence": {
    "donorMetric": "murmur/.github/workflows/release-build.yml:70 `npm ci`、:76 `npm run tauri:build`，win/mac 矩阵（:19-31），node 22 / python 3.12 / rust cache app/src-tauri -> target（:48-63）；构建失败即无 Release 产物",
    "portCost": "Echo 上 1 个评价器文件（约 180 行，模板复制）+ project.json 两处字段；tsc 实测 1.3 秒",
    "verifiedIn": ["Echo"]
  },
  "license": "mit",
  "createdRound": 2,
  "tags": ["typecheck", "ratchet", "ci", "gate"]
}
---
## 机制

供体 murmur 的机制不是「跑构建」，而是**把构建变成外部依赖的前置条件**：`.github/workflows/release-build.yml` 在 tag 上触发，先 `npm ci`（:70）再 `npm run tauri:build`（:76）；构建挂了就没有 Release 产物，所以没人能绕过。它约束的不是开发者，而是发布动作。

受体 Echo 的情况不同：它是 Electron + Vite，`vite build` 会经 `vite-plugin-electron/simple` 同时重写 `dist-electron/`，把「构建」当每轮评价会造成副作用。于是只借供体的一半——**门槛必须机械、必须不可绕过**——把对象从「构建」换成只读的 `tsc --noEmit`。

棘轮是这次移植真正新增的部分：闸门通过条件是 `typeErrors <= budgets.typeErrors`，初始值取实测既存错误数。这样第一天就是绿的，且只会更容易通过、不会更容易失败；每修一批错误就把预算收紧一档，数字单调下降。

## 骨架

见 frontmatter 的 skeleton：解析 tsc 的 `file(line,col): error TSxxxx:` 行数，与预算比较。真实现多了这些分支：找不到 tsconfig / 找不到 typescript → exit 2（环境错误）；tsc 超时或被信号杀掉 → gate fail 并在 detail 里写明（否则会被误读成「零错误」）。

## 移植笔记

受体 Echo 里只动两处：

1. `.selfgraft/evals/typecheck.mjs`（模板复制，`selfgraft graft --round N` 自动完成）
2. `.selfgraft/project.json` 的 `budgets.typeErrors`：取实测既存数，**不要**凭感觉设小

此外 Echo 的 `build.mjs` 评价器被移除：它的 `SELFGRAFT_BUILD` 未配置（exit 2 永远环境错误），而一旦配上就是破坏性构建。宁可少一个评价器，也不要一个会改写产物的评价器。

最容易走样的一点：把 `--noEmit` 漏掉。tsc 默认会因为 `noEmitOnError` 之类的配置在某些项目里写文件；显式传 `--noEmit` 是这张卡的安全底线。

## 反例

- **零容忍首跑**：在 Echo 上若把 `budgets.typeErrors` 设 0，首轮就是 12 处 fail，round 结论会是 revert——用户看到的是「工具在骂人」，不是「工具在守门」。
- **用 `npx tsc`**：会临时装包、可能联网、版本漂移；必须优先用项目内的 `node_modules/typescript/bin/tsc`。
- **把 tsc 当质量证明**：Echo 的 12 处错误里有 6 处是 TS2769（React 的 `MouseEvent` 类型遮蔽了 DOM 的 `MouseEvent`），这类错误说明的是「类型名字选错了」，不代表运行时坏；闸门只能证明「没变多」，不能证明「写过测试」。

## 证据累积（三次施加）

| 轮次 | 受体 | 预算 | 结果 | 修了什么 |
| --- | --- | --- | --- | --- |
| round 002 | Echo | 12 | 12 ≤ 12 通过 | 只装闸门，不改代码 |
| round 003 | Echo | 12 → 6 | 6 ≤ 6 通过 | `useCustomOverlayScrollbar.ts` 两行：去掉遮蔽 DOM `MouseEvent` 的 import、`onThumbMouseDown` 标 `React.MouseEvent`（6 处 TS2769） |
| round 004 | Echo | 6 → 0 | 0 ≤ 0 通过 | `AnalyticsPage.tsx` 加 `SummaryStat` 接口（5 处 TS2339）、`Sidebar.tsx` 的 `inert` 用展开断言 |

三次都在同一受体上，所以**这只证明了「这张卡对 Echo 有效」**。可移植性要等第二个受体（见 DEVELOPMENT.md §6）。
