---
{
  "schema": 1,
  "id": "t-paper-margin-line",
  "title": "稿纸左边距线与纸面层次",
  "donor": "notebook-visual-convention",
  "donorPath": "",
  "op": "op.visual-material",
  "problem": "日记编辑区已有纸色与行线，但缺少练习簿式左边距线与纸面层次，打开时「这是一本子」的直觉不够强。",
  "mechanism": "在编辑稿纸表面增加一条固定的左侧装订边距竖线，并叠一层极轻的纸纹；空状态提示贴在行距节奏上。只改表现层 CSS（与可选提示文案），不碰任何持久化数据路径。为何有效：边距线是横线本的强识别符号，用户一眼能感到书写表面被强化，而数据面零风险。",
  "skeleton": ".editor-paper::before {\n  content: \"\";\n  position: absolute;\n  top: 0; bottom: 0; left: 52px;\n  width: 1px;\n  background: rgba(168, 79, 79, 0.35);\n  pointer-events: none;\n  z-index: 2;\n}\n.editor-paper {\n  background-image:\n    radial-gradient(rgba(31,26,22,0.03) 0.6px, transparent 0.6px);\n  background-size: 7px 7px;\n}\n",
  "portability": { "stack": ["css", "react"], "deps": [], "coupling": "low" },
  "assumptions": [
    "受体编辑区有可定位的稿纸容器（如 .editor-paper）",
    "只改 CSS/装饰文案，不读写用户内容存储"
  ],
  "antipatterns": [
    "用边距线当借口重构编辑器或改自动保存",
    "把纹理做成高对比噪声影响阅读",
    "动 entries/instance 或任何日记 JSON"
  ],
  "evidence": {
    "donorMetric": "公共视觉惯例：横线练习簿左侧红/粉装订线；本卡不拷贝任何仓库代码",
    "portCost": "约 40 行 CSS + 可选 1 句空状态文案",
    "verifiedIn": []
  },
  "license": "own",
  "createdRound": 0,
  "tags": ["visual", "paper", "echo", "safe-ui"]
}
---
## 机制

见 frontmatter。实现时注意工具栏区域不要被竖线「刺穿」观感过重：竖线从正文区顶开始或整页弱对比均可，以可读为先。

## 移植笔记

- 只改 `src/styles/app.css`；空状态文案可改 `EntryEditor.tsx` 中 hint 字符串
- 禁止改 `electron/diaryStore.ts`、`entries/`、`instance/`

## 反例

- 为「更好看」重写 textarea 结构导致光标/IME 回归
- 纹理过强导致正文发花
