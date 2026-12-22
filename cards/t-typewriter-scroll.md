---
{
  "schema": 1,
  "id": "t-typewriter-scroll",
  "title": "打字机卷动：光标行保持在视口中部",
  "donor": "ia-writer",
  "donorPath": "https://ia.net/writer/support/editor/focus-mode",
  "op": "op.visual-material",
  "problem": "长日记写作时，光标容易沉到编辑区底部，视线不断下移，打断专注；Echo 已有「专注」壳，但缺少市面写作软件里常见的打字机卷动。",
  "mechanism": "iA Writer Focus Mode 的 Typewriter 选项：不调暗其它文字，而是在输入或移动光标时，把视口滚动到使当前行大致垂直居中，模拟机械打字机「纸在动、击打点固定」的体验。公开文档写明可独立于句/段高亮开关。移植时只借这一行为：挂在 Echo 既有 focusMode 上，用 textarea 的 selectionStart 估行号并设 scrollTop；idea-only，不复制任何 iA 代码。",
  "skeleton": "",
  "portability": { "stack": ["react", "dom"], "deps": [], "coupling": "low" },
  "assumptions": [
    "受体有可聚焦的多行编辑器（textarea）与可开关的专注态",
    "用户能接受专注模式下滚动被「吸」向光标（编辑大段粘贴时可先退出专注）"
  ],
  "antipatterns": [
    "在非专注模式强制打字机卷动导致浏览旧日记时乱跳",
    "为卷动重写存储或改自动保存",
    "从本机其它项目抄滚动逻辑冒充市面供体"
  ],
  "evidence": {
    "donorMetric": "https://ia.net/writer/support/editor/focus-mode ：Typewriter — cursor remains vertically centered; Windows 文档称 Typewriter Scrolling 可独立开关",
    "portCost": "EntryEditor 约 30–40 行行为代码；无新依赖",
    "verifiedIn": []
  },
  "license": "idea-only",
  "createdRound": 0,
  "tags": ["ia-writer", "focus", "echo", "market-donor"]
}
---
## 机制

见 frontmatter。官方说明：Typewriter 不像 Sentence/Paragraph 那样变暗周围文字，只做垂直居中卷动。

## 移植笔记

- 仅当 `focusMode === true` 时，在 `input` / `keyup` / `click` / `select` 后根据 `selectionStart` 计算行，设 `scrollTop ≈ line*lineHeight - clientHeight*0.4`
- 中文 IME composition 期间可跳过，避免跳动
- 禁止改 diaryStore / entries

## 反例

- 粘贴大段时若跳动难受：文档亦建议创作期开、修订期关——Echo 用退出专注表达同一点
