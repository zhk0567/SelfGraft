---
{
  "schema": 1,
  "id": "{{ID}}",
  "title": "{{TITLE}}",
  "donor": "{{DONOR}}",
  "donorPath": "{{DONOR_PATH}}",
  "op": "{{OP}}",
  "problem": "<受体里真实存在的痛点。一句话，可复述。>",
  "mechanism": "<供体怎么解决的：机制与为什么有效，不是实现细节。≥20 字。>",
  "skeleton": "",
  "portability": { "stack": [], "deps": [], "coupling": "low" },
  "assumptions": ["<成立的前提。不成立时这张卡就废了。>"],
  "antipatterns": ["<什么时候不该用这张卡。没有反例的卡等于空话。>"],
  "evidence": {
    "donorMetric": "<供体上可量化的证据：数字、对比、复现命令>",
    "portCost": "<预计 diff 行数 / 小时>",
    "verifiedIn": []
  },
  "license": "{{LICENSE}}",
  "createdRound": {{ROUND}},
  "tags": []
}
---
## 机制

<!-- 展开 mechanism：输入什么、做了什么、为什么在供体上有效。 -->

## 骨架

<!-- 可选。≤40 行的最小可移植片段。超过 40 行说明该拆卡。license 为 idea-only 时必须留空。 -->

## 移植笔记

<!-- 受体里要动哪几个文件、依赖什么、哪里最容易走样。 -->

## 反例

<!-- 在供体或别处试过、失败的具体情况。防止受体重复踩。 -->
