---
{
  "schema": 1,
  "id": "t-system-color-scheme",
  "title": "跟随系统浅/深色 + 可覆盖并持久化",
  "donor": "material-design",
  "donorPath": "https://m3.material.io/styles/color/system/overview",
  "op": "op.visual-material",
  "problem": "暗色开关藏在开发控件里，普通用户找不到；也不记住上次选择。",
  "mechanism": "Material Design 3 等：默认尊重 prefers-color-scheme；用户手动切换后写入 localStorage；顶栏常驻切换。",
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
    "已有 dark class 主题令牌"
  ],
  "antipatterns": [
    "无视系统偏好强制一种",
    "只在 DEV 开关里暴露"
  ],
  "evidence": {
    "donorMetric": "M3 color system / OS appearance",
    "portCost": "App 主题状态 + Home chrome 按钮",
    "verifiedIn": [
      "murmur-app"
    ]
  },
  "license": "idea-only",
  "createdRound": 0,
  "tags": [
    "material",
    "theme",
    "market-donor"
  ]
}
---
## 机制

见 frontmatter。
