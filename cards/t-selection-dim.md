---
{
  "schema": 1,
  "id": "t-selection-dim",
  "title": "选中聚焦：非焦点面板明显变淡",
  "donor": "figma",
  "donorPath": "https://www.figma.com",
  "op": "op.visual-material",
  "problem": "多面板仪表盘在点选一块时，其余面板仍同样抢眼，因果焦点不清。",
  "mechanism": "设计工具常见的 selection focus：焦点对象保持满对比，非焦点层降低不透明度/饱和度。Predict 已有 .panel.is-dim，加深对比并在 hint 暴露 Esc 清焦。",
  "skeleton": "",
  "portability": {
    "stack": [
      "css",
      "html"
    ],
    "deps": [],
    "coupling": "low"
  },
  "assumptions": [
    "已有 is-focus / is-dim 类切换"
  ],
  "antipatterns": [
    "暗到无法读文字",
    "用闪烁动画代替淡化"
  ],
  "evidence": {
    "donorMetric": "Figma 等画布工具：编辑选中时周围画板/图层视觉降权",
    "portCost": "CSS 数行 + hint 文案",
    "verifiedIn": [
      "predict"
    ]
  },
  "license": "idea-only",
  "createdRound": 0,
  "tags": [
    "figma",
    "focus",
    "market-donor"
  ]
}
---
## 机制

见 frontmatter。
