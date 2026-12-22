---
{
  "schema": 1,
  "id": "t-optimal-measure",
  "title": "适宜行宽：正文约 45–75 字符",
  "donor": "practical-typography",
  "donorPath": "https://practicaltypography.com/line-length.html",
  "op": "op.visual-material",
  "problem": "宽屏下长文行过宽，眼睛换行成本高，阅读面不像「书页」。",
  "mechanism": "Butterick Practical Typography：舒适行宽约 45–90 字符（常取 ~66）。用 max-width: 66ch 约束阅读栏，并略增正文行高。",
  "skeleton": "",
  "portability": {
    "stack": [
      "css"
    ],
    "deps": [],
    "coupling": "low"
  },
  "assumptions": [
    "有独立正文容器"
  ],
  "antipatterns": [
    "把整站包括导航都压成窄栏",
    "用 px 死宽忽略字号"
  ],
  "evidence": {
    "donorMetric": "practicaltypography.com/line-length.html",
    "portCost": "site.css 数行",
    "verifiedIn": [
      "rothmary",
      "demo-site"
    ]
  },
  "license": "idea-only",
  "createdRound": 0,
  "tags": [
    "typography",
    "market-donor"
  ]
}
---
## 机制

见 frontmatter。
