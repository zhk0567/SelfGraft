# 发布清单（GitHub）

这份目录已经是一个可独立上传的仓库根。上传前后各做一遍下面的事，五分钟能走完。

## 0. 名字与占位符

- 仓库名 / npm 包名：**`selfgraft`**
- 名字读法：`self` + `graft` = 自嫁接。自迭代的含义就藏在这个词里——从别人身上取一个机制，嫁接到自己身上，一轮一轮改动自己。
- 一句话简介（GitHub Description）：

  > Self-iteration loop for a portfolio of projects: learn a mechanism, graft it, gate it, keep it, go around again.

- 建议 Topics：`self-iteration` `iteration` `portfolio` `mechanism-cards` `code-evaluation` `refactoring` `devtools` `cli` `nodejs`
- 可用性（2026-11-27 23:56 查过，发布前请再查一次）：
  - npm：`https://registry.npmjs.org/selfgraft` → 404，未被占用
  - GitHub：`api.github.com/search/repositories?q=selfgraft+in:name` → 0 个同名仓库
  - 对比落选者：`iterloop`（GitHub 5 个同名）、`selfloop`（13 个，最高 ★38）、`metacycle`（15 个，含 ★35 的 ML 项目）；顺序不同的 `loopgraft` 已被一个 ML 项目占用。

**已填好的值（无需再改）**：`package.json` 的 `repository` / `bugs` / `homepage` 三处与 `README.md` 的克隆地址，都已指向 `https://github.com/zhk0567/SelfGraft`。

> 仓库名与工具名现已一致：GitHub 仓库 `SelfGraft`，命令与 npm 包 `selfgraft`。仓库是从 `GraftLoop` 改名而来，旧地址由 GitHub 自动重定向。

## 1. 上传前自检

```powershell
cd <path-to-selfgraft>
node --test                                  # 期望 40/40 pass
node bin/selfgraft.mjs version               # 期望 0.6.0
node bin/selfgraft.mjs help                  # 15 个子命令，中文
Select-String -Path *.md,docs\*.md,lib\*.mjs,bin\*.mjs,test\*.mjs -Pattern '[A-Za-z]:\\'   # 期望无输出
```

`examples/` 下的 `.selfgraft/` 是跑快速开始时生成的临时状态，已在 `.gitignore` 里；想清干净可以：

```powershell
Remove-Item -Recurse -Force examples\.selfgraft, examples\demo-site\.selfgraft
```

## 2. 推送（已执行；重做时用下面的命令）

```powershell
cd <path-to-selfgraft>
git init -b main
git add -A
git commit -m "SelfGraft 0.6.0 — self-iteration loop for a portfolio of projects"
git remote add origin https://github.com/zhk0567/SelfGraft.git
git push -u origin main
```

仓库已经在 GitHub 上建好时，用上面的 `git remote add` + `git push` 即可；
若在网页上初始化过 README，先 `git pull --rebase origin main` 再推，避免首推被拒。

## 3. 用网页上传（不想装 git 时）

1. GitHub → New repository → 名字 `SelfGraft`（已建）、Public、**不要**勾 "Add a README"。
2. 在仓库页点 "uploading an existing file"，把本目录**除 `.git/` 以外**的全部内容拖进去。
   - 拖文件夹要整个目录拖；`.github`、`.gitignore`、`.gitattributes` 这类点开头文件在资源管理器里默认隐藏，
     记得先开"显示隐藏的项目"，否则 CI 和换行规范会丢。
3. Commit message 写 `selfgraft 0.6.0`。

## 4. 仓库设置（建议）

- About 里填一句话简介 + Topics（见第 0 节）。
- Releases → Draft a new release → tag `v0.6.0`，标题 `0.6.0 — resume closes the loop`，
  正文直接从 `CHANGELOG.md` 的 0.6.0 段复制（`v0.5.0` 从未单独发过，首个 Release 就是 0.6.0）。
- 若打算收 issue：Settings → Features 保持 Issues 开启。

## 5. 可选：发 npm

`package.json` 已经去掉 `private`，并写了 `bin` / `files` / `engines`。

```bash
npm login
npm publish --access public
```

发之前确认：`files` 白名单里没有 `examples/`、`test/`、`.github/`（当前确实没有），
`version` 与 CHANGELOG 一致。发包后 `npx selfgraft version` 应输出 `0.6.0`。

## 6. 发布后的第一条自测（别人会这么用）

```bash
npx selfgraft init
npx selfgraft adopt ./some-project --license mit
npx selfgraft doctor some-project
```

`init` 默认扫描**当前目录**；换目录用 `--root` 或 `SELFGRAFT_HOME`。

## 7. 许可证

`LICENSE` 是 MIT，版权行写的是 `SelfGraft contributors`。想署本名/ID 就改这一行：

```
Copyright (c) 2026 SelfGraft contributors
```

## 8. 路线图旁注（发布文案勿夸大）

发版说明 / About 简介只写**已实现**能力。终局「市面优秀作品供体池」与外部登记仍是计划（见 [DEVELOPMENT.md §6](../DEVELOPMENT.md)、D25），当前产品边界是本地试点闭环；不要把未实现的外部供体或知识库对接写成已发版功能。
