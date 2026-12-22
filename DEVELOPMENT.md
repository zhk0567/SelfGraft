# SelfGraft 开发过程记录

> 这份文件是这个项目的**过程档案**，不是使用说明（用法见 [README.md](README.md)，设计见 [DESIGN.md](DESIGN.md)）。
> 记录原则：写清「症状 → 错误原文 → 根因 → 修法 → 教训」，因为最难复现的不是代码，是当时的判断。

---

## 0. 为什么要记这个

用户的原话是：「这些所有的试错、尝试、过程都要进行记录、总结，形成文档、代码等重要东西」。

对 SelfGraft 这个项目尤其重要：它自己就是一台「把过程沉淀成资产」的机器。
如果连造它的过程都不留档，那它宣称的「机制卡片」就是空话。
所以本文件里的每一条，都是从真实终端输出里抄下来的，不是事后回忆。

---

## 1. 时间线

| 阶段 | 做了什么 | 结果 |
| --- | --- | --- |
| T0 | 讨论"自迭代"方案可行性，产出 DESIGN.md（13 节 + 附录预演） | 用户接受，选定先写设计再落地 |
| T1 | M0：两个 JSON Schema + 三张卡模板 + 六类评价适配器模板 + 算子库 | 骨架可读 |
| T2 | M1：单文件 CLI，11 个子命令，零依赖 | `selfgraft help` 可用 |
| T3 | 第一次在全工作区跑 `init` | 26 个目录被扫描，但分类错了一片（见 P4） |
| T4 | 修分类器 + 加 `--target`，adopt 一个真实项目「杂」 | doctor L2，3 个评价全过 |
| T5 | 写单测，把实现的行为固化成断言 | 22 个用例全绿 |
| T6 | 一次 PowerShell 编码事故，`bin/selfgraft.mjs` 全变乱码 | 重写文件恢复（见 P8） |
| T7 | 建立 baseline | 「杂」升到 L3 |
| T8 | 第一个真实轮次：`deep-arcade` ← 杂 的碰撞检测卡（round 001） | L1 → L2 → L3，但首跑 18 处假阳性（见 P9） |
| T9 | 修评价器的几何误差 + 新增 `graft` 命令 | 同页复判 0 碰撞 |
| T10 | round 002：给 Echo（Electron）装类型棘轮闸门；新增 `typecheck` 评价器、卡片、`drop` 命令 | Echo L1 → L2 → L3，但首跑暴露"环境错误被当成通过"（见 P10） |
| T11 | 修 `SELFGRAFT_PROJECT` 传参 + 把 env 错误从"通过"里摘出来 + `doctor` 默认不跑 build | 12 ≤ 12 通过；env 错误使结论不可用（见 P11） |
| T12 | round 003：工作树流程第一次真跑通（`worktree` 命令、`stash create` 快照、untracked 白名单、`judge` 目录分离） | Echo 12 → 6；首跑两次"假的可回滚"（见 P12a/P12b） |
| T13 | round 004：棘轮收到 0（修 5 处 TS2339 + 1 处 `inert`） | Echo 6 → 0，`0 ≤ 0` 通过、L3；在 0 处也验证了闸门会咬 |

---

## 2. 踩过的坑（按发现顺序）

### P1 数组字面量里写了分号，整个 CLI 起不来

**症状**：`SyntaxError: Unexpected token ';'`，指向 `bin/selfgraft.mjs:144`。

**根因**：生成扫描报告的 Markdown 行数组里，一行以 `;` 结尾而不是 `,`。
JS 的数组字面量不接受分号，但这段内容在模板字符串之间，肉眼看像普通文本。

**修法**：改回逗号。

**教训**：模板字符串会让语法错误"看起来像内容错误"。凡是拼接长段 Markdown 的数组，第一行和最后一行最容易漏逗号。

### P2 项目 id 校验把中文目录名挡在门外

**症状**：

```
✗ 推导出的项目画像不合法：
  $.id: 不匹配 /^[a-z0-9][a-z0-9._-]*$/
```

**根因**：项目 id 默认取自目录名，而工作区里真实存在 `杂` 这样的中文目录。Schema 只放行 ascii。

**修法**：`project.schema.json` 的 id 模式放宽为 `^[a-z0-9\u4e00-\u9fa5][a-z0-9\u4e00-\u9fa5._-]*$`。
**但卡片 id 仍然强制 ascii**（`^t-[a-z0-9][a-z0-9-]*$`）——卡片要跨机器、跨仓库传播，文件名必须安全。

**教训**：区分"本地标识"和"要传播的标识"。前者跟着用户的语言走，后者必须可移植。

### P3 slug 把 "Ted - Talk" 变成 `ted---talk`

**症状**：`init` 输出里的 id 出现三个连字符。

**根因**：`slug` 先把空格换成 `-`，再删非法字符，于是 ` - ` 变成 `---`。

**修法**：追加 `.replace(/-{2,}/g, '-')`，再去掉首尾的 `[-.]`。

**教训**：slug 这类函数必须配单测——它只在一个地方错，但错在每一行副作用上。

### P4 分类器把一半项目误判成 docs-only

**症状**：`init` 第一版里 ComfyUI、`Ted - Talk`、`Clothing - Classification` 全被标成 `docs-only`，
但它们分别是 Python、Android、Android 项目，真代码都在子目录里。

**根因**（两个叠加）：

1. 分类只看**顶层文件**，子目录里的 `package.json` / `build.gradle` 根本看不见；
2. 补了有界探测之后仍然不行——探测用 `stack.pop()`（DFS），
   而 `杂/_audit` 这类大目录会被优先探到，几下就把 400 条目的预算吃满，深层标志物再也没机会被发现。

**修法**：探测改成 `stack.shift()`（BFS），浅的先探；分类改成基于**探测命中**而不是顶层文件：

```
flutter > package.json(electron / vite / node) > gradle(android)
        > python(requirements/pyproject/main.py) > unity
        > 顶层 html（1 个 = single-file-static，多个 = static-site）
        > 代码在子目录 > media > docs-only > unknown
```

**效果**：26 个目录里只剩 3 个是真的 L0（`dsh-acl-recovery`、`dsh-acl-recovery-moleculeid`、`zhk0567`）。

**教训**：**有界探测的遍历顺序就是预算分配策略**。DFS 在有界预算下等价于"谁目录大谁占资源"，对"找标志物"这种浅层特征极不友好。

### P5 一个目录三个 HTML，默认选错了入口

**症状**：`杂` 里有三个页面：`考研作文模板工具.html`（315,802 B）、`考研作文模板线网.html`（402,331 B）、`考研小作文模板工具.html`（79,770 B）。
按 `readdir` 顺序取第一个，等于随机选。

**修法**：`adopt` 增加 `--target <文件>`；不指定且存在多个入口时，取**体积最大**的并显式打印警告与候选。

**教训**：评价测错对象，比不评价更糟——它会给你一个"通过"的假信号。多入口必须人工点名。

### P6 评价模板 `test.mjs` 和 `node --test` 的自动发现撞车

**症状**：`node --test` 把 `templates/evals/test.mjs` 当成测试文件执行，报 `✖ templates\evals\test.mjs`。

**根因**：Node 的测试发现规则包含 `**/test.{js,mjs,cjs}`。评价适配器和测试文件同名了。

**修法**：模板改名为 `suite.mjs`（gate 名仍是 `test.exit`，因为 gate 是协议，文件名不是）；
同时 `package.json` 的 test 脚本保持 `node --test`。

**教训**：文件名是接口。工具链的约定（`test.mjs`、`index.html`、`package.json`）比你的命名偏好更硬。

### P7 先写断言再对实现，差点变成"改实现迁就测试"

**症状**：第一版单测 9 个失败，原因全是**我对实现的记忆有偏差**：

- `parseFrontmatter` 返回 `{meta, body, isFrontmatter}`，不是 `{frontmatter}`；
- `fmtBytes(1024)` 是 `1.0 KB` 不是 `1 KB`（固定一位小数）；
- `slug('qq_bot')` 保留下划线为 `qq_bot`，并不转成 `qq-bot`；
- 校验错误文案是中文：`长度 2 < 4` / `至少 1 项，实际 0` / `$: 多余字段 zz`。

**修法**：不再猜，先用一次性脚本打印真实输出，再据此写断言：

```js
console.log('m2:', JSON.stringify(validateSchema(s, { title: 'ab' })));
```

**教训**：**测试的价值在于暴露"我以为的"和"实际是的"之间的差**。
但必须先确认哪边是对的——如果实现本身合理，就改测试；只有实现违背设计意图时才改实现。
这一次前者居多，且在改测试的过程中确认了三条真实约束（`problem ≥ 8` 字、`mechanism ≥ 20` 字、`evidence.donorMetric` 必须是字符串），
它们本来就是卡片的准入条件，只是没人写下来。

### P8 PowerShell 做文本替换，把整个 CLI 变成乱码（最贵的一次）

**症状**：执行完一次"顺手"的批量替换后：

```
SyntaxError: Invalid or unexpected token
    '- L1 鑳借窇/鑳芥瀯寤猴紝浣嗘病鏈夋満姊拌瘎浠凤細鍙兘鍋氳ˉ璇勪环绫绘敼鍔?,
```

**根因**：

```powershell
(Get-Content bin\selfgraft.mjs -Raw) -replace "a","b" | Set-Content bin\selfgraft.mjs -Encoding UTF8
```

`Get-Content` 没写 `-Encoding UTF8`，于是 UTF-8 字节被按系统 ANSI（cp936）解码 →
字符串已经是乱码 → `Set-Content -Encoding UTF8` 把乱码再按 UTF-8 写回 → 原文永久损坏。

**恢复过程**（值得记，因为它是可复用的）：

1. 反向解码：`UTF8 读出 → cp936 编码回字节 → UTF8 解码`，中文立刻恢复；
2. 但 cp936 里**不存在**的符号在第一步就已经丢失，反向只剩 `U+FFFD`：
   `—`、`→`、`·`、`✓`、`✗`、`«»`、`Δ`、`⚠` 全都变成了问号；
3. 还有几处换行被吞掉（注释和代码挤到同一行），导致 `//` 注释把后面的代码一起注释掉；
4. 最终判定：与其逐行猜"这里原本是 `→` 还是 `—`"，不如**整文件重写**（711 行，逻辑已知，文案重写一遍更可靠）。

**教训（三条，都已写进 README 的"给 Windows 用户"一节）**：

- 在 Windows 上**不要**用 PowerShell 做文本替换。用编辑器工具的 `edit`/`write`，或 `node -e` + `fs.readFileSync(p,'utf8')`；
- 如果非要用 PowerShell，读写都必须显式 `-Encoding UTF8`，且**先算 diff 再写回**；
- 乱码事故的第一反应是**停止写入**，先复制一份现场，否则第二次操作会让损坏不可逆。

---

## 3. 第一个真实轮次：deep-arcade ← 杂 的碰撞检测卡

流程（三条命令，全部由工具驱动）：

```bash
node bin/selfgraft.mjs adopt "<workspace>\deep-arcade" --license unknown --target index.html
node bin/selfgraft.mjs round new --host deep-arcade --card cards/t-collision-harness.md --donor 杂 --hypothesis "…"
node bin/selfgraft.mjs graft --round 1      # 装入 layout-collision.mjs，L1 → L2
node bin/selfgraft.mjs judge --round 1      # in-place 评价
node bin/selfgraft.mjs decide 1 keep --note "…"   # 记 baseline，L2 → L3
```

首跑结果：`budget` / `html-static` 通过，`layout-collision` **失败：18 处文字重叠**。

### P9 评价器首跑就报假阳性——比漏报更危险的那种错

**症状**：18 处 `layout.text-collision`，但打开同一轮的截图 `w390.png` 看，页面完全正常。

**根因（两条几何误差，与页面质量无关）**：

1. `Range.getClientRects()` 返回的是**未裁剪**的矩形。被 `overflow:hidden` 截断的文字（省略号、跑马灯、横向滚动容器）
   实际只画出一小段，但量到的是整行宽度，于是跟右侧邻居"重叠"。
2. `transform: rotate()` 的贴纸元素：轴对齐包围盒（AABB）必然大于字形本身，旋转 15° 的卡片会跟隔壁卡片"重叠"。

**修法**（都在 `templates/evals/layout-collision.mjs` 里）：

- 逐个祖先求 `overflowX/Y !== 'visible'` 的裁剪框并求交，裁空了就丢弃（`skippedClipped`）；
- 累加祖先 `transform` 的旋转角，超过 0.5° 的整段文字**跳过**（`skippedRotated`）——与其猜，不如显式说"这段没检查"。

**复判**：同一页面、同一组宽度 → `collisions 0`、`skippedRotated 53`、`skippedClipped 18`、`textRects 224`。

**教训**：**评价器的假阳性会教人忽视告警**。一个每轮都报 18 处红字的工具，两天后所有人都会开始无视它。
所以修完之后必须把"跳过了什么"变成指标——`skippedRotated: 53` 这句话本身就是结论：这个页面有五分之一以上的文字是旋转排版，
它的覆盖率天然低于普通页面。这与 D10 把 `env`/`timeout` 和 `fail` 分开是同一条原则。

**顺带修掉的两个小问题**：

- `adopt` 的预算下限原来是 64 KB，而 deep-arcade 首页只有 21 KB —— 预算等于没有门槛。降到 8 KB（`budgets: {bytes: 25600}`）。
- 写 `graft` 时才发现「装评价器」和「改代码」不该共用一套流程：前者是纯增量、删文件即可回滚，
  后者高度依赖工作树。于是 `graft` 只自动化前者（D13）。

---

## 3.5 第二个真实轮次：Echo ← 类型契约棘轮（P10、P11）

用户把 `deep-arcade` 判为废案（"打算删掉的项目，不用管它"），并把下一轮交给我定。
选 Echo 的理由：它是工作区里最"活"的项目（Electron + Vite + React，325 MB，有 git），
但碰撞检测卡的前提（可用 `file://` 打开的自包含页）对它不成立——它的 `dist/index.html` 只有 301 B，
界面全靠 `window.echo` IPC 出数据。所以这一轮不是搬碰撞卡，而是换一个"能在这个项目上成立的门槛"。

**选型过程（两次被否）**：

1. `vite build` 当闸门 —— 否。`vite.config.ts` 用 `vite-plugin-electron/simple`，构建会同时重写
   `dist-electron/`，评价有了副作用。
2. `npm run build` 当 doctor 的构建步骤 —— 否，而且是**事故级**的否（见 P11）。

最终选中的是 `tsc --noEmit`：只读、1.2–1.3 秒、不写任何产物，且当场暴露 12 处既存类型错误。

### P10 "环境错误"被当成了"通过"

**症状**：round 002 首跑，`judge` 打印：

```text
env   typecheck  64 ms   0/0   找不到 tsconfig.json（SELFGRAFT_TSCONFIG 可指定）
✓ 通过，可裁决：selfgraft decide 2 keep --note "…"
```

**错误原文**：`{"typeErrors":12,"typeErrorFiles":3,"allowed":0,"tscMs":1292}`（手动跑模板时是正常的 12）

**根因**（两层，缺一不可）：

1. `lib/eval-runner.mjs:30` 写的是 `SELFGRAFT_PROJECT: projectFile(projectDir)` —— 传的是
   `.selfgraft\project.json` 这个**文件**的路径，而不是项目目录。`typecheck.mjs` 拿它当目录用，
   拼出 `.selfgraft\project.json\tsconfig.json`，自然找不到。
2. `runAll` 的 `pass` 只要求"没有 fail"，`env` 被排除在 `failures` 之外；于是**评价器根本没跑起来，
   轮次却被判为通过**。D10 定的三态（fail / env / timeout）在统计里是分开的，但在裁决路径上被合并了。

**修法**：

```js
// eval-runner.mjs
SELFGRAFT_PROJECT: projectDir,
SELFGRAFT_PROJECT_FILE: projectFile(projectDir),   // 需要 JSON 的评价器用这个

conclusive: results.length > 0 && envErrors === 0,
```

```js
// judge：非 conclusive 时明确说"结论不可用"，并且返回非零
if (!result.conclusive) {
  console.log('⚠ 结论不可用：N 个评价器是环境错误（exit 2），跑不起来的闸门不能算通过。');
}
// decide：keep 直接拒绝
if (verdict === 'keep' && result.conclusive === false) die('…结论不可用，不能 keep');
```

**验证**：修完复跑 → `build.types 12 ≤ 12 OK`、tsc 1246 ms、`✓ 通过`。

**教训**：**"不是项目质量问题"不等于"通过"**。env 错误应该做的是让结论失效，而不是默默略过。
一个因为缺依赖而恒为绿的闸门，比没有闸门更危险——它给人"已经检查过"的错觉（与 D14 同源）。
顺带发现：`tsc` 非零退出但没解析出任何 `error TS` 时（比如传了个不存在的 tsc 路径），
模板原本会算成 `0 <= 0` → 通过。已改成 exit 2，并由 `test/typecheck.test.mjs` 锁住。

### P11 `doctor` 默认跑构建，替我把 Echo 打了个 383 MB 的安装包

**症状**：`node bin/selfgraft.mjs doctor echo` 超过 120 秒没有返回，被挪到后台，我手动 kill。

**现场**：`<workspace>\Echo\dist\`、`dist-electron\` 的 mtime 变成 12:07:17，
`<workspace>\Echo\release2\` 多出 77 个文件 / **383.2 MB**（含 `Echo Diary.exe` 188 MB、
`echo-diary-1.0.0-x64.nsis.7z` 19 MB）。原因：`adopt` 从 `package.json` 抄了
`build = "npm run build"`，而 Echo 的这个脚本会经 `vite-plugin-electron` 重写 `dist*/`，
再一路跑 electron-builder 出安装包，最后还因为插件留着进程而不退出。

**损害评估**：`dist/`、`dist-electron/`、`release2/` 全部在 `.gitignore` 里（`.gitignore:5` 明确
`release2/`），源码零改动（`git status` 的 54 个 modified 全是用户自己的未提交工作，与本次无关）。

**修法**：

- `doctor` 默认**不跑** `project.build`，要跑必须显式 `--with-build`（D17）。
- Echo 的 `project.json` 删掉 `build` 字段，改写成 `buildNote` 记录原因。

**教训**：**评价器必须可重复、无副作用、必退出**。构建这三条全不满足：写产物、可能起 watch、
耗时分钟级。把它做成默认项，等于把"体检"变成"重新生产一遍"。这类命令适合放 CI（供体 murmur 的
`release-build.yml` 就是这么干的），不适合塞进每轮循环。

### 棘轮的验证（双向可达）

只证明"绿灯"不够，还得证明"它真的会红"。把 `budgets.typeErrors` 从 12 临时改成 11：

```text
node bin/selfgraft.mjs eval echo
→ metric typeErrors 12 / allowed 11
→ ✗ 未通过   (exit 1)
```

再改回 12 → `✓`。这条双向验证现在写进了 CHANGELOG 与卡片 `cards/t-typecheck-ratchet.md`。

**顺带得到的 Echo 既存问题清单**（不是本轮修的，是"闸门装上就免费看到"的）：

- `src/components/AnalyticsPage.tsx:156/157/169/176/177` TS2339：`date` / `tip` 不在那个 union 上（5 处）
- `src/components/Sidebar.tsx:264` TS2322：`inert` 不在 React 的 `HTMLAttributes` 上（1 处）
- `src/lib/useCustomOverlayScrollbar.ts:176/177/179/189/190/192` TS2769：React 的 `MouseEvent`
  遮蔽了 DOM 的 `MouseEvent`（6 处）——一类错误，一次 import 改名能全消

---

## 3.6 第三个真实轮次：工作树流程第一次真跑通（P12a、P12b）

round 003 的目标不是"再学一张卡"，而是**验证那条一直没跑过的可回滚链路**：
`round new → 工作树里改 → judge --worktree → decide`。受体仍是 Echo，卡片仍是 `t-typecheck-ratchet`，
但这次是**同一张卡的第二次施加**：预算从 12 收到 6，只修 6 处 `React.MouseEvent` 遮蔽 DOM `MouseEvent` 的 TS2769。

结局：12 → 6 通过，`decide 3 keep`，文件回填主树，主树 `eval echo` / `doctor echo` 仍 6 ≤ 6、L3。
但中间两次差点交出一个"假的可回滚"。

### 起点不是干净的 HEAD

`<workspace>\Echo` 有 54 个未提交改动（其中 `src/components/AnalyticsPage.tsx`、`src/components/Sidebar.tsx`
被用户改过，目标文件 `src/lib/useCustomOverlayScrollbar.ts` 没有）。直接 `git worktree add HEAD` 会把用户的
改动全部丢掉——那等于在"改前"和"改后"之间换了个起点。

做法：`git stash create`（**不清理工作区**，只生成一个快照提交）+ `git worktree add <sha> --detach`。
得到快照 `68f79c6`，主工作区的 54 个改动原样保留。

### P12a untracked 文件：漏拷多报错，全拷 1517 MB

**症状（第一层）**：工作树里首测是 **13** 处错误，比主树多一条：

```
src/components/SettingsDialog.tsx(4,37): error TS2307: Cannot find module './SyncSettingsContent' or its corresponding type declarations.
```

**根因**：`git stash create` 只含 tracked 改动，`SyncSettingsContent.tsx` 是新建的 untracked 文件，没进树。

**症状（第二层）**：改成"把 untracked 全拷过去"（1382 个文件）后，数字回到 12，但工作树体积变成 **1517.3 MB**
——`Echo-USB-portable` 291.6 MB、`Echo-USB-Win7` 237.1 MB、`release-win7-v2` 220.7 MB、`android` 151.2 MB，
外加若干 zip 共 118 MB。

**修法**：`lib/worktree.mjs` 只补拷扩展名在白名单（源码/配置/样式/字体/图片）且 ≤5 MB 的 untracked 文件；
`node_modules` 用 junction（Windows `cmd /c mklink /J`）链接而不是复制。Echo 上实测：补拷 **174** 个、
跳过 **1208** 个非源码文件、工作树 **0.9 MB**、tree 里 `tsc --noEmit` 仍是 6 处。

**教训**：`.gitignore` 只说明"这些不该进仓库"，不说明"这些该进工作树"。工作树的体积目标应该是
**能编译的最小集**，不是"仓库以外的全部文件"。跳过的数量必须打印出来——沉默地少拷/多拷都会让读数莫名其妙。

### P12b `judge --worktree` 评价了主树（"假的可回滚"）

**症状**：在工作树里改完两行，`tsc` 手跑确认 6 处，但 `judge --round 3 --worktree <树>` 仍然报
`build.types FAIL 12 > 6`。

**根因（第一层）**：`cmdJudge` 把项目**主目录**当 `projectDir` 传给 `runAll`，于是 `SELFGRAFT_PROJECT`
指向未改造的主树。评价器忠实地量了主树——返回了一个**看起来完全正常的数字**。
这比报错危险得多：报错会让人去查，错的数字只会让人怀疑自己。

**根因（第二层）**：改成 `runAll(view, worktree || dir, …)` 之后，轮到"没有评价脚本"：
工作树里没有 `.selfgraft/evals`，评价器发现为空。

**修法**：`runAll(view, projectDir, outDir, { evalSourceDir })` —— `SELFGRAFT_PROJECT` 跟着**被评价的目录**
（工作树）走，评价脚本从**项目主目录**发现；`runEval` 用 `sourceDir` 把脚本名归一化。复判：
`build.types OK 6 ≤ 6`、`typeErrors 6 / typeErrorFiles 2 / tscMs 1337`。

**教训**：凡是有两个"目录"在同一个函数里流动，就必须给它们不同的名字并分开传参（`projectDir` 是"被测的"，
`evalSourceDir` 是"脚本在哪"）。混用一次不会崩，只会悄悄量错对象。这和 P10 是同一类病：
**结论有效性的前提条件没有被显式建模**。

### 顺带修的：`graft` 的 `--worktree` 优先于装评价器

同一张卡第二次施加时，`AUTOGRAFT` 命中 `op.type-contract`、`typecheck.mjs` 已存在，`graft` 直接报
「重复安装」而 die。`--worktree` 是"这一拍我要改代码"的唯一信号，它必须在 `AUTOGRAFT` 之前被处理（D18）。

### 工作树命令与清理

把这一整套手工步骤固化成 `selfgraft worktree <项目> [--dir] [--round N] [--force] [--remove]`。
冒烟（在 Echo 上，不改任何代码）：建树 → 快照 `bd83e0ff`、补拷 174、链接成功、树内 `tsc` 实测 6 处；
`--remove` → 先 `cmd /c rmdir` 删联接，再 `git worktree remove --force` + prune；
主目录 `node_modules/typescript/bin/tsc` 仍在，`git worktree list` 只剩 main。

**注意**：`--remove` 时**不要**让 `git worktree remove` 直接处理 node_modules junction——Windows 上它会
递归删进主目录的依赖。必须先单独删联接。

---

## 3.7 第四个真实轮次：棘轮收到 0（P13、P14）

round 004 的目标是把 Echo 的 `budgets.typeErrors` 从 6 收到 **0**——棘轮只有转到 0 才算闭环，
之前两轮（12→6）证明的是"闸门会咬"，这一轮证明的是"能修干净"。全程仍走工作树：
`worktree echo --round 4` → 改 → `graft/judge --worktree` → `decide 4 keep` → 回填 → 删树。

先验证闸门在 0 处也会咬：预算改成 0、代码没动时 `judge` 立刻 `FAIL 6 处类型错误 > 预算 0`。
然后修两类问题：

### P13 `as const` 把统计项数组推断成了联合类型

**症状**：`AnalyticsPage.tsx:156,157,169,176,177` 五处 `error TS2339: Property 'date' does not exist on type
'{ readonly value: number; readonly label: "累计日记"; } | ... | { readonly value: string; readonly label: "最近写作"; readonly date: string; }'`。

**根因**：六个统计项写在 JSX 里用 `([...] as const).map(...)`，TS 推断出的是**六元联合**，
只有最后一项有 `date`、只有第二项有 `tip`。于是 `stat.date` / `stat.tip` 在联合上不合法。
另有 `stat.date!`（非空断言）掩盖了同一个问题——它只骗过了第五处，前四处照样报错。

**修法**：把数组提到 `return` 之前并显式声明类型：

```ts
interface SummaryStat { value: number | string; label: string; tip?: string; date?: string }
const summaryStats: SummaryStat[] = [ ... ];
```

`if (stat.date)` 之后把值收窄到 `const date = stat.date` 再用（闭包里的属性收窄不可靠）；
`'tip' in stat && stat.tip` 改为 `stat.tip ?`。五处错误一次全消。

**教训**：`as const` 是"让字面量更精确"，不是"让数组元素同一形状"。混着可选字段的字面量集合，
`as const` 只会把它拆成联合；需要同构时先写 `interface` 再标注数组类型。
`!` 断言通常是在提醒你类型设计有问题，不是解法。

### P14 `inert` 在 React 18 的类型里不存在

**症状**：`Sidebar.tsx:264` `error TS2322: Type '{ children: Element[]; className: string; inert: true | undefined; ... }'
is not assignable to type 'DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>'`。

**根因**：`inert` 是 DOM 早已支持的属性，React 19 才把它加进类型定义；Echo 是 `react@18.3.1` +
`@types/react@18.3.12`，所以类型里没有。运行时行为是对的（React 18 会把 `inert={true}` 渲染成 `inert="true"`）。

**修法**：用展开 + 断言把属性"走私"进去，保持运行时输出完全一致：

```tsx
{...(inert ? ({ inert: true } as unknown as React.HTMLAttributes<HTMLElement>) : {})}
```

**教训**：升级 React 大版本之前，这类"DOM 支持但类型没跟上"的属性会一直报错；
不要在 `tsconfig` 里 `skipLibCheck` 或全局关掉它——单个属性的断言比全局失明便宜得多。
修的时候**先确认运行时是对的**，断言只是让类型系统闭嘴，不是改行为。

---

## 4. 验收记录（可复现）

```text
# 只读扫描整个工作区
node bin/selfgraft.mjs init
→ 26 个目录，109 ms，L2+ 共 13 个

# 拉一个真实项目进循环
node bin/selfgraft.mjs adopt "<workspace>\杂" --license own --target 考研作文模板线网.html
→ .selfgraft/{project.json, identity.md, evals/{budget,html-static}.mjs}
→ budgets = { bytes: 462848, deps: 0 }（402331 × 1.15，向上取整到 KB）

# 复核 level（三个评价：budget / html-static / layout-collision）
node bin/selfgraft.mjs doctor 杂
→ L2 → L2，3/3 pass；budget 67 ms，html-static 65 ms，layout-collision 3103 ms
→ metrics: bytes 402331、deps 0、collisions 0、selfPairs 0、pageErrors 0、textRects 595

# 建 baseline → 升 L3
node bin/selfgraft.mjs eval 杂 --save-baseline
node bin/selfgraft.mjs doctor 杂
→ doctor 杂: level L2 → L3  (评价全通过)

# 卡片与工作区总览
node bin/selfgraft.mjs card new --id t-collision-harness --title "几何碰撞+溢出+页错三合一检测" --donor 杂 --op op.regression-harness --license own
node bin/selfgraft.mjs card validate cards/t-collision-harness.md
→ ✓ 卡片合法

# 单测
node --test
→ tests 22 / pass 22 / fail 0
```

### round 002（Echo，类型棘轮）

```text
# 退出循环（deep-arcade 被用户判为废案；只打标记，不删文件）
node bin/selfgraft.mjs drop deep-arcade --reason "用户确认废案，准备删除"
→ 已退出循环：deep-arcade；项目文件一个没动

# 拉 Echo 进循环
node bin/selfgraft.mjs adopt "<workspace>\Echo" --license own
→ id echo / kind electron / level L1 / 评价 budget.mjs, build.mjs / budgets {}
# 手动改：evals = ["budget.mjs"]（删掉 build.mjs：会重写 dist-electron）、budgets = { typeErrors: 12 }
# 再删掉 build 字段（见 P11）

# 卡片 + 轮次 + 装评价器
node bin/selfgraft.mjs card new --id t-typecheck-ratchet --title "类型契约棘轮：用既存错误数当预算的 tsc 闸门" --donor murmur --op op.type-contract --license mit
node bin/selfgraft.mjs card validate cards/t-typecheck-ratchet.md
→ ✓ 卡片合法，skeleton 8 行
node bin/selfgraft.mjs round new --host Echo --card t-typecheck-ratchet --donor murmur --hypothesis "Echo 先有可重复的类型闸门，才有资格谈进化：12 处既存错误当预算，只拦变多。"
node bin/selfgraft.mjs graft --round 2
→ ✓ round 2 → grafted  echo ← op.type-contract；装入 typecheck.mjs；level L1 → L2

# 评价与裁决
node bin/selfgraft.mjs judge --round 2
→ pass budget 121 ms / pass typecheck 1309 ms
→ gate build.types: OK  12 ≤ 12（棘轮预算）
node bin/selfgraft.mjs decide 2 keep --note "…"
→ round 2 → accepted；Echo L3

# doctor 复核（构建默认跳过）
node bin/selfgraft.mjs doctor echo
→ build.types OK；metrics typeErrors 12 / allowed 12 / tscMs 1220

# 棘轮必须双向可达
（把 budgets.typeErrors 改成 11）node bin/selfgraft.mjs eval echo
→ ✗ 未通过 (exit 1)       （随后还原 12）

# 单测
node --test
→ tests 36 / pass 36 / fail 0
```

### round 003（Echo，工作树里 12 → 6）

```text
# 建工作树（含 54 个未提交改动）
node bin/selfgraft.mjs worktree echo --dir <workspace>\.selfgraft\worktrees\echo-003
→ 快照 68f79c6（含未提交改动）；补拷 untracked 174 个；node_modules 已链接

# 改前评价（在工作树里）
node bin/selfgraft.mjs judge --round 3 --worktree <workspace>\.selfgraft\worktrees\echo-003
→ build.types FAIL 12 处类型错误 > 预算 6      ← 闸门会咬

# 改两行（src/lib/useCustomOverlayScrollbar.ts：去 import 里的 MouseEvent；onThumbMouseDown 标 React.MouseEvent）
# 改后评价
→ build.types OK 6 ≤ 6；typeErrors 6 / typeErrorFiles 2 / tscMs 1337

node bin/selfgraft.mjs decide 3 keep
→ accepted；把文件回填主树后 eval echo / doctor echo 仍 6 ≤ 6、L3

node bin/selfgraft.mjs worktree echo --remove --dir ...\echo-003
→ 只删联接；主目录 node_modules/typescript 完好；git worktree list 只剩 main
```

`judge --worktree` 的复判数字：`collisions`-类指标不适用，关键读数是
`build.types OK 6 ≤ 6`、`typeErrorFiles 2`（`AnalyticsPage.tsx` 5 + `Sidebar.tsx` 1），
`tscMs 1337`（工作树里跑，与主树 1292 ms 同量级）。

### round 004（Echo，棘轮 6 → 0）

```text
# 预算先收到 0，代码没动 → 闸门必须咬
（改 budgets.typeErrors 6→0）node bin/selfgraft.mjs judge --round 4 --worktree ...\echo-r004-...
→ build.types FAIL 6 处类型错误 > 预算 0；首个：src/components/AnalyticsPage.tsx:156 TS2339

# 工作树里改两处（SummaryStat 接口 / inert 展开断言）
→ 工作树 tsc 0 处错误，exit 0

node bin/selfgraft.mjs judge --round 4 --worktree ...\echo-r004-...
→ build.types OK；typeErrors 0 / typeErrorFiles 0 / allowed 0 / tscMs 1497
→ ✓ 通过，可裁决

node bin/selfgraft.mjs decide 4 keep --note "棘轮到 0：…"
→ accepted（pass true / conclusive true / evaluatorCount 2）
→ 回填两个文件到主树，主树 tsc exit 0

node bin/selfgraft.mjs eval echo --save-baseline   → ✓ 全部通过（typeErrors 0）
node bin/selfgraft.mjs doctor echo                 → L3；build.types OK 0 ≤ 0、tscMs 1419
node bin/selfgraft.mjs worktree echo --remove --dir ...
```

注意两个读数别误读：本轮 `files` 指标在主树是 1772、在工作树是 87——Echo 的 `budget.mjs` 没设
`budgets.bytes` 闸门，`files` 只是指标，差值来自工作树的 `node_modules` 是 junction（walk 不跟进去）。
`bytes` 同理。这也是「局限 12：工作树里的大小类指标与主树不可比」的实例。

---

## 4.5 第五件：`resume`，闭环的最后一步（0.6.0）

前四圈跑完，`decide keep` 之后仍要人把工作树里的文件拷回主树（round 003/004 都是我手拷的）。这一步留在人手里，
不是设计选择，是没做完——而且它是最危险的一步：拷漏一个文件、拷进 `node_modules`、拷完忘了重跑评价器，
任何一种都能让"已验证的改动"变成"没验证的主树"。

实现拆成三块：

1. `worktreeChanges(dir)`：读 `git status --porcelain -z` 得到相对快照的改动清单（含 untracked），
   归一成 `{kind, rel, from}`；`safeRel()` 挡掉绝对路径、盘符、`..`，`MERGE_BLOCK` 挡掉 `node_modules` / `.git` / `.selfgraft`。
2. `mergeWorktree(projectDir, wtDir, {dryRun, backupDir})`：覆盖/删除前先把主树原件备份到 `backupDir` 并记 `manifest`，
   返回 `{applied, deleted, skipped, manifest, entries}`；`--dry-run` 到这里就停。
3. `cmdResume`：合并后在**主树**上重跑 `runAll`，`pass && conclusive && 无回归闸门` 才写 baseline / level / `round.resume`，
   否则 `restoreBackup` 整体还原并报错退出。

**为什么复核一定要在主树上跑**：工作树里的绿只证明那棵树是绿的。D15/D16 教过一次——评价器本身会骗人；
合并是唯一写入产品目录的操作，让闸门在真实目标上再跑一遍，是用最贵的一次检查换最险的一次写入。
所以复核比的是闸门结论，不是指标数值（工作树与主树的 `bytes` 本来就不可比，见 §5 第 12 条）。

**为什么不在 `decide keep` 里自动合并**：人的裁决和机械的合并是两种错误。裁决错了是判断问题，
合并错了是工程问题；合成一条命令，出错时说不清该回滚哪一半。两条命令，两个审计点。

### P15 测试里 `graft --worktree` 忘了先 `round new`

`test/resume.test.mjs` 的第一版里，我先建工作树、改文件、直接 `graft --round 1 --worktree …`，
结果 CLI 抛 `readRound` 的异常、exit 1。原因：`graft` 要先读到 round 才知道卡片和 donor，
round 不存在时它没有降级路径。顺序必须是 `round new → worktree → 改 → graft → judge → decide keep`。
这也解释了真实用法里为什么 `worktree` 命令要接受 `--round`：树是挂在轮次上的，不是挂在项目上的。

### P16 「复核失败必须整体还原」这条得自己也测一遍

最容易写错的不是合并，是回滚：恢复顺序、新建文件要删、被删文件要还原、备份里没有的目录不能凭空出现。
所以第四个用例专门造了一个"合进来才失败"的项目：主树加 `guard.mjs`（读 `notes.txt`，必须含 `ok`），
把 `notes.txt` 改成 `bad`，跑 `resume` 断言：报错含「还原」、`index.html` 仍是改前的 `one`、`round.json` 里没有 `resume`。
写完这条，`restoreBackup` 的两个 bug（倒序还原写成顺序、新建文件没删）才暴露出来。

**验收**：`node --test` 40/40（新增 4 个）；demo 项目的第 1 轮走通 `resume` 后 level 直接 L3，
`round.json` 里有 `resume.verified: true`；二次 `resume` 被拒。

### P17 改名后中央态与评价脚本仍叫旧名

改名发布后，工具只认 `.selfgraft` / `SELFGRAFT_*`，本机若还留着 `.selfloop` 与旧环境变量，
`report` 会显示「adopt 0 / 轮次 0」——记忆还在，只是钥匙换了。修法是 `migrate`：中央与项目侧改名，
并改写评价脚本文本。Windows 上对中文路径 `fs.renameSync` 可能 `EPERM`，要有复制删除回退，
否则半迁状态更难收拾。

### P18 改造轮次若不记 diff，裁决只能靠散文

`graft --worktree` 以前只记工作树路径。人写 keep note 时只能凭记忆列改了哪些文件。
改为在 graft/judge 时采 `git status --porcelain -z` 写入 `round.graft.diff`。
另：同一 `op.regression-harness` 并不总是装 layout-collision——卡片加可选 `install` 数组覆盖默认表。

### P19 resume 合回去之后没有官方撤回

备份目录一直在，但没有命令，合错了只能人手工对照清单还原——等于半条闭环。
0.8.0 用 `resume --undo` 复用同一份备份与 manifest（没有 manifest 时从 applied/deleted + 备份目录重建），并尽量还原 `baselineBefore`。

### P20 碰撞闸门把「故意叠字」当成缺陷

装饰性双语叠层 / SVG textPath 会在闸门里炸出成百上千处碰撞。处理不是改页面迎合闸门，而是：
默认跳过 SVG 文字；卡片 antipattern 写明「故意多语叠层换受体」；真失败的轮次记 revert 教训。

### P21 双进程同判会互相覆盖 result

两个 `judge` 同时写同一轮 `result.json` / 同一项目 baseline，后写者赢、审计失真。
0.10.0 用项目侧 `.selfgraft/judge.lock`（`wx` 独占）包住 `judge`/`eval`/`doctor`；
陈旧且 pid 已死可抢占。round 019 实测：持锁时第二进程 exit 2 并提示占用，随后 abandon。

### P22 `adopt --id` 被 `init` 扫描 slug 冲掉

`NyxViz` 用 `--id nyx-viz` adopt 后，再 `init` 会按目录名写成 `nyxviz`，`doctor nyx-viz` 找不到人。
0.11.0：`resolveProject` 回退读画像 id；`init` 把 adopt 的 id/level/evals 叠回 index。

## 5. 已知局限（故意留的缺口）

1. **`layout-collision` 不点标签页 / 不跑路由**。它只量当前可见的那一页；对单文件多标签页的页面，等于只测了首屏。
2. **没有工作树就没有回滚**。`judge` 不带 `--worktree` 时是在项目原目录上评价，CLI 会警告，但不会拦。
3. **`decide keep` 在 in-place 情况下也允许**，会更新 baseline——这意味着"没通过工作树验证的改动"可以污染基准。
4. **评价结果目录在中央**（`<workspace>\.selfgraft\runs\...`），不随项目走。项目复制到别处就丢了历史。
5. **`init` 的 kind 是启发式推断**，不做语义理解。中文目录名、伪装成文档的代码、`dist/` 里的源码都会骗过它。
6. **并发保护已有项目锁（0.10.0）**：`judge`/`eval`/`doctor` 对同一项目互斥；跨项目仍可并行。锁文件在项目 `.selfgraft/judge.lock`，不是全局工作区锁。
7. **`typecheck` 只覆盖类型**，不覆盖运行时行为；而且**预算需要人往下调**，否则棘轮停在初始值（D15）。
8. **`doctor` 默认不跑构建**（D17）。默认状态下"构建坏了"没人知道——补法是进 CI，不是塞进本地循环。
9. **`drop` 只打标记**：`project.json` 里 `dropped: true`，`report` 的轮次表仍列出该项目的历史轮次（那是历史，不是遗漏）。
10. **工作树只能从 git 仓库建**，且只补拷白名单扩展名 + ≤5 MB 的 untracked（大二进制过不去，需要时自己拷）。
11. **`resume` 只对 accepted 轮次有效，且每轮只能合一次**：in-place 轮次没有工作树可合；合错了用 `resume --undo`（0.8.0）按备份撤回。
12. **工作树里没有 `.selfgraft/`**：baseline 对比不可用，`bytes`/`files` 这类大小指标与主树不可比（读数别当回归）。
13. **`budgets.typeErrors: 0` 之后没有"再往下调"的空间**：棘轮到此就是零容忍硬闸门，新代码只要引入一个类型错误就会被拦；
    这是想要的严格度，但也意味着改大类型（比如升级 React 19）时必须一次性全绿，否则连 baseline 都过不去。

---

## 6. 路线图 / 终局

### 6.1 终局原意（产品边界）

**终局供体池不是本机文件夹。** 目标供体是市面上的优秀作品（开源仓库、优秀产品机制），从中抽取**可移植机制卡**，再进入既有自迭代闭环：学习 → 嫁接 → 闸门 → 人裁决 → 累积基线 / 教训 / 卡片。

**本地试点已由用户于 2026-11-29 宣布可收束并开始外扩**（见 D29）。**2026-12-02 用户再明确（D31）：本机作品集不得再当供体**——只作受体与回归场；学习来源必须是市面优秀作品。

与 WikiVectors 一类「外部知识库 / 向量检索 API」**不是同类产品**。外部源只作「可溯源、可许可约束的片段 / 机制」供体侧输入；闭环仍是**机制移植 + 闸门 + 人裁决**，不做无人值守的自动进化，也不引入 `--auto`。

### 6.2 本地试点完成判据（扩外部源之前）

| 判据 | 可验收信号 | 状态 |
| --- | --- | --- |
| 架构稳定 | 卡 schema / 轮次状态机 / 评价协议 / 中央记忆在 ≥2 个真实受体上不改形状就能复用 | ✅ |
| 卡跨受体 | 至少一张机制卡在 **≥2 个受体** 上 `verifiedIn` 有据（公开示例不绑用户私有路径） | ✅ |
| 工具链可用 | `migrate` / `worktree` / `graft` / `judge` / `decide` / `resume` / `resume --undo` 在试点路径上可复现 | ✅ |
| 人裁决保留 | 仍无 `--auto`；`decide` 只能由人调用 | ✅ |
| **用户宣布可外扩** | 人拍板开始登记市面/外部供体 | ✅ **2026-11-29** |

### 6.3 已完成（不再占位）

- 同一张卡的第二受体：碰撞卡 / 类型棘轮卡均已有第二受体（细节只记中央 `lessons.md`）。
- 碰撞卡多受体（含杂）、体积卡多受体、类型棘轮第三受体（nyx-viz）；见中央轮次 015–023。
- `resume --undo`（0.8.0）、`graft --worktree` diff 摘要（0.7.0）、draft 直接 `abandon`（0.8.0）。
- 项目评价锁（0.10.0 / D27）；体积硬闸与相对 entry（0.9.0 / D26）；`--lang en`（0.11.0）。

### 6.4 下一步（可验收方向）

**A. 本地闭环收尾** — 已收束（体积闸 / 相对 entry / 锁 / `--lang en` / 多受体证据）。细节见 §6.3。

**B. 质量复位 + 市面供体硬约束（D30 / D31）**

- **主线**：真实项目（如 Echo）变好；工具维护模式；禁止元轮次刷屏。
- **供体**：只许市面优秀作品（D31）；**禁止**本机自有项目互学当供体。
- **开轮准入**：产品痛点 → **市面**机制来源 → 可证伪假设 → 非纯元工作；donor 填本机路径 → 拒开。
- **外扩**：`donor add|fetch|card` 只登记外部；先候选再登记；对准具名受体可感知痛点；微库烟测不计成绩。

**C. 硬约束（全程）**

- 禁止 `--auto`；人裁决保留（见 D2、D25、D29、D30）。
- 工具仓文档不写具体本机商业路径；用 `<workspace>`。
- **默认零新 round**，直到有一份通过准入的机制候选（写在中央 `candidates/` 或 SESSION）。

### 6.5 开轮准入清单（抄到 brief 前）

1. 痛点（**本地受体** + 用户可感知现象）  
2. 供体与机制（**必须是市面优秀作品**：名/URL + 为何优秀；**禁止**本机互学目录）  
3. 假设（可证伪；对接哪几个闸门）  
4. 非元（不是工具自证 / 不是刷 verifiedIn / 不是本地抄本地）  
5. 许可已核对（外部 license 必填）  
