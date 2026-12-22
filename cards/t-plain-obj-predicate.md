---
{
  "schema": 1,
  "id": "t-plain-obj-predicate",
  "title": "朴素对象谓词：读写前先确认形状",
  "donor": "is-plain-obj",
  "donorPath": "",
  "op": "op.regression-harness",
  "problem": "把任意值当配置对象遍历时，Array/Date/null 会 silently 走错分支。",
  "mechanism": "在读写键之前用短谓词确认是 plain object（原型为 Object.prototype 或 null）；失败则硬停。外部库只借这一条规则，不把整包拷进受体。",
  "skeleton": "function isPlainObject(value) {\n  if (typeof value !== \"object\" || value === null) return false;\n  const proto = Object.getPrototypeOf(value);\n  return proto === null || proto === Object.prototype;\n}\n",
  "portability": {
    "stack": [],
    "deps": [],
    "coupling": "low"
  },
  "assumptions": [
    "受体只吸收机制，不吸收供体目录树",
    "许可与 mode 以中央 donors/registry.json 为准"
  ],
  "antipatterns": [
    "把外部仓库整棵拷进受体当「嫁接」",
    "许可 unknown / GPL 系仍粘贴可编译骨架"
  ],
  "evidence": {
    "donorMetric": "is-plain-obj (MIT)：对外 API 即 isPlainObject 谓词；登记后浅缓存抽机制，不整库进受体",
    "portCost": "登记 + 抽卡；代码路径仅允许 ≤40 行 skeleton",
    "verifiedIn": [
      "selfgraft"
    ]
  },
  "license": "mit",
  "createdRound": 0,
  "tags": [
    "external"
  ],
  "install": []
}
---
## 机制

在读写键之前用短谓词确认是 plain object（原型为 Object.prototype 或 null）；失败则硬停。外部库只借这一条规则，不把整包拷进受体。

## 移植笔记

1. 确认中央 `donors/registry.json` 中该供体的 license / mode
2. idea-only 不得带 skeleton；code-ok 骨架 ≤40 行
3. 禁止把供体缓存目录拷进受体项目

## 反例

- 把外部仓库整棵拷进受体当「嫁接」
- 许可 unknown / GPL 系仍粘贴可编译骨架
