---
{
  "schema": 1,
  "id": "t-suite-gate",
  "title": "测试套件闸门：把 npm test 变成机械门槛",
  "donor": "node-cli-tooling",
  "donorPath": "",
  "op": "op.regression-harness",
  "install": [
    "suite.mjs"
  ],
  "problem": "有测试脚本却从不进循环：改完只靠人记得跑，回归要等很久才被发现。",
  "mechanism": "把项目声明的 test 命令包成评价器：exit 0 过闸，非 0 失败，未配置则 exit 2（环境错误）。不解释测试内容，只把「有没有跑通」变成每轮可复现的数字。",
  "skeleton": "const r = spawnSync(process.env.SELFGRAFT_TEST, { cwd: root, shell: true, encoding: 'utf8' });\nconst pass = r.status === 0;\nfs.writeFileSync(out, JSON.stringify({\n  evaluator: 'test',\n  metrics: { testExit: r.status ?? 1 },\n  gates: [{ name: 'test.exit', pass }],\n}));\n",
  "portability": {
    "stack": [
      "node"
    ],
    "deps": [],
    "coupling": "low"
  },
  "assumptions": [
    "project.json 里有可本地执行的 test 命令（如 npm test / node --test）",
    "测试是只读或可重复的，不会在评价时污染产品数据",
    "测试在约定超时内结束"
  ],
  "antipatterns": [
    "把需要网络、密钥或 GPU 的集成测试塞进每轮循环",
    "测试会写生产配置或清库",
    "没有 test 命令却硬装：评价器永远 exit 2，conclusive=false"
  ],
  "evidence": {
    "donorMetric": "零依赖 Node CLI 用 node --test 可在数秒内跑完全部单元测试",
    "portCost": "复制 suite.mjs + 在 project.json 登记 test 命令",
    "verifiedIn": [
      "selfgraft"
    ]
  },
  "license": "mit",
  "createdRound": 7,
  "tags": [
    "test",
    "suite",
    "harness",
    "node"
  ]
}
---
## 机制

输入：`SELFGRAFT_TEST` 命令字符串。  
输出：`test.exit` 闸门 + `testMs` / `testExit` 指标。

为什么有效：循环要的是「这一轮有没有把已有测试弄坏」，不是重新发明测试框架。命令仍由项目自己声明，工具只负责跑与记账。

## 移植笔记

1. `.selfgraft/evals/suite.mjs`（本卡 `install: ["suite.mjs"]`，`graft` 会按声明复制，而不是默认的 layout-collision）
2. `project.json.test` 必须非空
3. 若 adopt 已带上无效的 `build.mjs`（build 字段为空），应从 `evals` 里拿掉，避免 conclusive=false

## 反例

- 把整仓 e2e 挂进本地每轮：超时会把循环拖死。
- 用 `npx` 临时装测试跑手：版本漂移，闸门不可比。
