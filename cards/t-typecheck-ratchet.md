---
{
  "schema": 1,
  "id": "t-typecheck-ratchet",
  "title": "类型契约棘轮：用既存错误数当预算的 tsc 闸门",
  "donor": "ci-build-gate",
  "donorPath": "",
  "op": "op.type-contract",
  "problem": "老项目想加类型检查当门槛，但一开就是几十处历史错误；零容忍的闸门永远是红的，红了就没人看，最后等于没有闸门。",
  "mechanism": "把「能不能发布/合并」变成机械前置条件：受体侧改成棘轮——把当前既存 tsc 错误数写入 budgets.typeErrors 当上限，闸门只拦「变多」；每修一批就把数字往下调一档，直到归零。第一天是绿的（可被信任），又能阻止回归；数字本身成为单调下降的进度条。",
  "skeleton": "// gate: 只拦变多\nconst tsc = spawnSync(process.execPath, [tscPath, '--noEmit', '-p', tsconfig], { cwd: project, encoding: 'utf8' });\nconst errors = (tsc.stdout + tsc.stderr).split(/\\r?\\n/)\n  .map((l) => l.match(/^(.*?)\\((\\d+),(\\d+)\\):\\s+error\\s+TS(\\d+):\\s*(.*)$/))\n  .filter(Boolean)\n  .map((m) => ({ file: m[1], line: +m[2], code: 'TS' + m[4], message: m[5] }));\nconst allowed = Number.isInteger(budgets.typeErrors) ? budgets.typeErrors : 0;\nconst pass = errors.length <= allowed;\n",
  "portability": {
    "stack": [
      "node",
      "typescript"
    ],
    "deps": [],
    "coupling": "low"
  },
  "assumptions": [
    "受体有可用的 tsconfig.json，且本地能解析到 typescript（没有则评价器 exit 2，属环境错误而非 fail）",
    "存在只读的类型检查方式：tsc --noEmit 不写产物，不会因为评价而改动项目",
    "既存错误数相对稳定，不因机器/时间无故波动",
    "有人（或后续轮次）会真的把数字下调，否则棘轮永久停在初始值，退化成「不许变坏」"
  ],
  "antipatterns": [
    "项目没有任何类型检查意愿时别装：数字只会成为永久天花板，制造虚假安全感",
    "把 budgets.typeErrors 一次设得远低于实测值：闸门第一天就红，等于重演被否掉的零容忍方案",
    "需要跑完整构建才能发现的问题：tsc 看不到，别指望这张卡覆盖",
    "tsc 本身超过评价超时（大仓库数分钟以上）时不适合进每轮循环，应改为每日/发版级闸门"
  ],
  "evidence": {
    "donorMetric": "供体把构建挂进发布/CI 前置：构建失败则无产物；移植时改为只读 tsc 计数棘轮",
    "portCost": "1 个评价器文件（模板复制）+ project.json 的 budgets.typeErrors；tsc 通常数秒内结束",
    "verifiedIn": [
      "echo",
      "murmur-app",
      "nyx-viz"
    ]
  },
  "license": "mit",
  "createdRound": 2,
  "tags": [
    "typecheck",
    "ratchet",
    "ci",
    "gate"
  ]
}
---
## 机制

供体侧的要点不是「跑构建」本身，而是**把检查变成不可绕过的前置条件**。  
受体若完整构建有副作用（会写产物目录），就只借「门槛必须机械」这一半，换成只读的 `tsc --noEmit`。

棘轮：通过条件是 `typeErrors <= budgets.typeErrors`，初始值取实测既存数。第一天绿，且只会更容易通过；每修一批收紧一档。

## 骨架

见 frontmatter。真实现另有：缺 tsconfig / 缺 typescript → exit 2；超时或被信号杀掉 → gate fail（避免被误读成零错误）。

## 移植笔记

1. `.selfgraft/evals/typecheck.mjs`（`op.type-contract` 自动装）
2. `budgets.typeErrors`：取实测值，**不要**凭感觉设小
3. 可选 `SELFGRAFT_TSCONFIG` 指向子目录的 tsconfig（单体仓里前端在子包时）
4. 若项目的 build 评价器会改写产物，不要把它和棘轮绑在同一轮的破坏性路径上

最容易走样：漏掉 `--noEmit`。

## 反例

- **零容忍首跑**：预算直接设 0 而实测有十几处错误 → 首轮必红，用户看到的是「工具在骂人」。
- **用 `npx tsc`**：可能临时装包、联网、版本漂移；优先项目内 `node_modules/typescript/bin/tsc`。
- **把 tsc 当质量证明**：闸门只证明「没变多」，不证明「写过测试」。
