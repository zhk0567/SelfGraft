---
{
  "schema": 1,
  "id": "t-continue-playing",
  "title": "最近玩过：大厅顶部续玩条",
  "donor": "steam",
  "donorPath": "https://store.steampowered.com/",
  "op": "op.visual-material",
  "problem": "游戏大厅入口多，用户回来时要重新找上次玩的那一款。",
  "mechanism": "Steam 客户端库的 Continue Playing / 最近游玩：记住最近打开的游戏，在大厅顶部给一键续玩。用 localStorage 记 lastGameId，渲染短条；idea-only。",
  "skeleton": "",
  "portability": { "stack": ["html", "vanilla-js"], "deps": [], "coupling": "low" },
  "assumptions": ["有游戏目录与打开游戏 API", "可写 localStorage"],
  "antipatterns": ["追踪云账号", "覆盖整页推荐算法"],
  "evidence": {
    "donorMetric": "Steam Library Continue Playing strip",
    "portCost": "site.js + 少量 CSS/HTML",
    "verifiedIn": []
  },
  "license": "idea-only",
  "createdRound": 0,
  "tags": ["steam", "retention", "market-donor"]
}
---
## 机制

见 frontmatter。
