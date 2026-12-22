---
{
  "schema": 1,
  "id": "t-command-palette",
  "title": "Ctrl/Cmd+K 命令面板：跳转与动作一处搜",
  "donor": "linear",
  "donorPath": "https://linear.app",
  "op": "op.visual-material",
  "problem": "仪表盘场景/时间步散落在滑条与按钮上，键盘用户要多次点选才能跳到关键帧。",
  "mechanism": "Linear Command Menu：全局 Ctrl/Cmd+K 打开可过滤列表，Enter 执行，Esc 关闭；旁注快捷键教学。移植为 NyxViz 时间步/阶段跳转面板，不引入依赖。",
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
    "宿主能列出可跳转目标并有 setTimestep/select API"
  ],
  "antipatterns": [
    "只做空壳搜索无动作",
    "劫持输入框内正常打字而不检查 metaKey"
  ],
  "evidence": {
    "donorMetric": "Linear：Cmd+K / Ctrl+K command menu navigates and runs actions",
    "portCost": "一小组件 + VideoDashboard 接线",
    "verifiedIn": [
      "nyx-viz"
    ]
  },
  "license": "idea-only",
  "createdRound": 0,
  "tags": [
    "linear",
    "keyboard",
    "market-donor"
  ]
}
---
## 机制

见 frontmatter。
