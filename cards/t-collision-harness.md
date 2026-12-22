---
{
  "schema": 1,
  "id": "t-collision-harness",
  "title": "几何碰撞+溢出+页错三合一检测",
  "donor": "static-html-portfolio",
  "donorPath": "",
  "op": "op.regression-harness",
  "problem": "静态页或单页应用没有可重复的前端体检：文字叠字、横向溢出、首屏 JS 报错只能靠人眼扫，改完布局也不知道有没有回归。",
  "mechanism": "用无头浏览器按固定宽度集合打开目标页，对可见文本框做几何相交检测（重叠面积占较小矩形比例超阈值即记碰撞），同时量 scrollWidth 溢出与 pageerror。判定全是几何与事件，不靠像素 diff，所以换主题色也不会误报。祖先裁剪与旋转层跳过用来压假阳性。",
  "skeleton": "const boxes = [...document.querySelectorAll('*')]\n  .filter((el) => visibleText(el))\n  .map((el) => ({ el, r: el.getBoundingClientRect() }));\nfor (let i = 0; i < boxes.length; i++) {\n  for (let j = i + 1; j < boxes.length; j++) {\n    const a = boxes[i].r, b = boxes[j].r;\n    const overlap = intersectArea(a, b) / Math.min(area(a), area(b));\n    if (overflow(a, b) && overlap >= MIN) hits.push([boxes[i].el, boxes[j].el]);\n  }\n}\nconst overflowX = document.documentElement.scrollWidth - innerWidth;\n",
  "portability": {
    "stack": [
      "html",
      "vanilla-js",
      "static-site"
    ],
    "deps": [
      "playwright-core"
    ],
    "coupling": "low"
  },
  "assumptions": [
    "受体有一个可 file:// 或 http 打开的 HTML 入口，且首屏能在无后端的情况下渲染",
    "本机或 CI 能解析到 playwright-core（或 playwright）以及一台 Chrome/Chromium",
    "关心的是可见文本的几何关系，不是截图像素一致性",
    "多标签/多路由页面只测当前入口首屏；要测其它视图需另开入口或另设 SELFGRAFT_BASE"
  ],
  "antipatterns": [
    "拿它当视觉回归：换字体、换色都会过，因为它不看像素",
    "入口是需要登录或强依赖 API 的壳页：首屏空白会被当成「无碰撞」绿灯",
    "把跑马灯、旋转徽章、省略号祖先裁剪关掉：假阳性会暴涨，闸门立刻不可信",
    "项目没有 Chrome/playwright 却硬挂进每轮循环：评价器 exit 2，conclusive=false，等于没闸门",
    "故意多语叠层 / 装饰弧字（同一链上 Latin+中文、SVG textPath 叠标）的站点：闸门会把设计当成缺陷；别改页面去迎合闸门，应换受体或换卡"
  ],
  "evidence": {
    "donorMetric": "供体单文件静态页上，同脚本在三档宽度（约 390/768/1440）把文字碰撞与横向溢出压到 0；假阳性靠祖先裁剪与旋转层跳过处理",
    "portCost": "复制 1 个评价器模板（约 200 行）+ 在 project.json 登记；依赖本机已有的 playwright-core",
    "verifiedIn": [
      "deep-arcade",
      "predict",
      "demo-site",
      "杂"
    ]
  },
  "license": "own",
  "createdRound": 1,
  "tags": [
    "layout",
    "collision",
    "harness",
    "static",
    "playwright"
  ]
}
---
## 机制

输入：一个 HTML 入口 + 一组视口宽度。  
输出：每个宽度上的碰撞列表、横向溢出像素、pageerror 条数；全部为 0 才算过闸。

为什么有效：布局回归的本质是几何，不是截图。像素 diff 对主题/字体过敏；相交面积与 scrollWidth 对「字压字 / 挤出视口」过敏，对换色不敏感。把判定写成评价器后，任何一轮改 CSS 都能机械复跑，而不必靠人盯三张图。

## 骨架

见 frontmatter 的 `skeleton`。真模板另有：祖先 `overflow:hidden` 裁剪、`transform` 旋转跳过、三档宽度默认值、截图产物路径。

## 移植笔记

受体里通常只动：

1. `.selfgraft/evals/layout-collision.mjs`（`op.regression-harness` 自动装）
2. `project.json` 的 `target` / `entry`（多入口目录必须点名，否则量错页）

环境：`SELFGRAFT_PLAYWRIGHT` 或项目/`node_modules` 里的 playwright-core；可选 `SELFGRAFT_CHROME`。

## 反例

- 首跑把跑马灯/旋转贴纸算进碰撞 → 闸门红到没人信。修法是祖先裁剪 + 旋转跳过，不是放宽重叠阈值。
- 只测了首页就宣称「整站无碰撞」——多页站点要按入口分别 adopt 或换 `SELFGRAFT_TARGET`。
