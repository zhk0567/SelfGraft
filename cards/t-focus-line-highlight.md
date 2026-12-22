---
{
  "schema": 1,
  "id": "t-focus-line-highlight",
  "title": "专注态当前行高亮（其余不抢视线）",
  "donor": "ghostwriter",
  "donorPath": "https://ghostwriter.kde.org/",
  "op": "op.visual-material",
  "problem": "专注写作时整页字重一样，当前行不够显眼；用户视线容易漂到上下段落。",
  "mechanism": "ghostwriter Focus Mode：高亮光标附近（行/句/段），周围弱化。移植「当前行」档：专注态下在 textarea 后方放一条与行高对齐的柔和高亮条，随 selectionStart 与 scrollTop 更新；不改存储、不用红线装饰。",
  "skeleton": "",
  "portability": {
    "stack": [
      "react",
      "dom"
    ],
    "deps": [],
    "coupling": "low"
  },
  "assumptions": [
    "受体有 focusMode + textarea",
    "行高可从 computed style 读取"
  ],
  "antipatterns": [
    "非专注态也强制高亮",
    "用刺眼边框/竖线冒充高亮",
    "改 diary 存储"
  ],
  "evidence": {
    "donorMetric": "ghostwriter.kde.org Focus Mode：highlight current line/sentence/paragraph",
    "portCost": "EntryEditor + CSS ≈ 40 行",
    "verifiedIn": [
      "echo"
    ]
  },
  "license": "idea-only",
  "createdRound": 0,
  "tags": [
    "ghostwriter",
    "focus",
    "market-donor"
  ]
}
---
## 机制

见 frontmatter。
