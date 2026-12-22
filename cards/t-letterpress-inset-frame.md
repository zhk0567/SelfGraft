---
{
  "schema": 1,
  "id": "t-letterpress-inset-frame",
  "title": "信纸内缩装裱框（HeroFrame）",
  "donor": "murmur-app",
  "donorPath": "app/src/pages/Home.tsx#HeroFrame",
  "op": "op.visual-material",
  "problem": "日记主编辑区只有单层外框，缺少供体主页那种「信纸被装裱」的内缩细线层次，纸面完成度一眼偏弱。",
  "mechanism": "供体 Murmur（EchoTrace）在 HeroFrame 纸卡上叠加一层 position:absolute、inset 约 14px、pointer-events:none 的细边框，形成内外双线装裱；同文件体系用双层径向点做极轻纸纹。移植时不拷贝 Postmark/Ribbon，只借「内缩框 + 可选纸纹」这一可独立验收的视觉机制，用受体已有纸色/边框 token 重实现。",
  "skeleton": ".editor-paper { position: relative; }\n.editor-paper::before {\n  content: \"\";\n  position: absolute;\n  inset: 14px;\n  border: 1px solid var(--border-light);\n  border-radius: calc(var(--radius) - 4px);\n  pointer-events: none;\n  z-index: 0;\n}\n",
  "portability": { "stack": ["css", "react"], "deps": [], "coupling": "low" },
  "assumptions": [
    "受体有明确的稿纸容器且已是 position:relative（或可安全加上）",
    "内框 z-index 低于工具栏与正文，且 pointer-events:none"
  ],
  "antipatterns": [
    "连同供体邮戳/丝带/大标题一起搬造成风格错乱",
    "inset 过大导致小窗正文区发挤",
    "改动日记存储路径或自动保存逻辑"
  ],
  "evidence": {
    "donorMetric": "murmur/app/src/pages/Home.tsx HeroFrame：外层 et-paper-grain 纸卡 + inset:14 内框；tokens.css .et-paper-grain 双层 radial 1px 点纹",
    "portCost": "Echo src/styles/app.css 约 20–30 行；0 业务文件",
    "verifiedIn": []
  },
  "license": "own",
  "createdRound": 28,
  "tags": ["visual", "murmur", "echo", "letterpress"]
}
---
## 机制

供体主页英雄卡把「纸」做成双层：外轮廓 + 内缩细线。用户不读文案也能感到这是一张被装裱的纸。Echo 已有外轮廓与阴影，缺的就是内框这一拍。

## 移植笔记

- 只改 `src/styles/app.css` 的 `.editor-paper`
- 内框用 `::before`；正文/工具栏保持更高 z-index
- 纸纹对齐供体：双层 radial + 错位 background-position；颜色改用 Echo 棕墨透明度，勿照搬供体蓝墨

## 反例

- 上一轮「练习簿红竖线」无真实供体代码 → 已否；本卡必须以 murmur 文件为据
