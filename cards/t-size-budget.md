---
{
  "schema": 1,
  "id": "t-size-budget",
  "title": "体积硬闸：把 bytes/files 预算写成可失败的闸门",
  "donor": "static-html-portfolio",
  "donorPath": "",
  "op": "op.regression-harness",
  "install": [
    "budget.mjs"
  ],
  "problem": "体积只在报告里当指标：项目可以悄悄膨胀，judge 仍然全绿，等到发版才发现产物过大。",
  "mechanism": "在 project.budgets 写入 bytes（及可选 files/deps）后，budget 评价器把比较做成硬闸：超限 exit 1，judge 失败。没写进 budgets 的字段仍只记账。静态页默认按入口文件量；其它 kind 可用 adopt --size-budget 按目录 walk 播种。",
  "skeleton": "const size = targetIsFile ? stat(target).size : walk(root).bytes;\nif (typeof budgets.bytes === 'number') {\n  gates.push({ name: 'budget.bytes', pass: size <= budgets.bytes });\n}\nprocess.exit(gates.every(g => g.pass) ? 0 : 1);\n",
  "portability": {
    "stack": [
      "html",
      "node",
      "static-site"
    ],
    "deps": [],
    "coupling": "low"
  },
  "assumptions": [
    "受体已有 budget.mjs（adopt 默认会装，或由本卡 install 覆盖）",
    "budgets.bytes 取「当前实测 + 余量」，不要凭空设一个永远过不了的数",
    "对会扫进巨大资源树的 kind（如 electron 带发行目录），要么配 target/entry，要么接受 walk 跳过规则之外的体积"
  ],
  "antipatterns": [
    "把 budgets.bytes 设得远小于实测：闸门第一天全红，等于没有可信闸门",
    "对含 node_modules 的目录不做跳过就量体积：数字无意义",
    "用体积闸门代替功能测试：它只拦膨胀，不证明行为正确"
  ],
  "evidence": {
    "donorMetric": "静态页 adopt 时按入口体积 ×1.15 写入 budgets.bytes，超限则 budget.bytes 失败",
    "portCost": "改 project.json 的 budgets 数字；必要时 --force 重装 budget.mjs",
    "verifiedIn": [
      "selfgraft",
      "predict",
      "demo-site",
      "杂"
    ]
  },
  "license": "mit",
  "createdRound": 13,
  "tags": [
    "budget",
    "size",
    "gate"
  ]
}
---
## 机制

硬闸与指标的分界：只有写进 `budgets` 的键才会生成 gate。这样老项目可以先观察 metrics，再在某一轮把数字「升格」为闸门。

## 移植笔记

1. 确认 `.selfgraft/evals/budget.mjs` 是带 `budget.files` 支持的版本（本卡 `install` 可 `--force` 覆盖）
2. 量一次当前 `bytes`/`files`，写入 `budgets` 并留余量
3. 用一轮把预算临时收到实测以下，确认 judge fail，再调回——证明闸门双向可达

## 反例

- electron 发行目录未进 SKIP：体积暴涨，闸门永远红。
- 只降指标、不设 budgets：报告好看，膨胀照旧。
