# Agent Note: 维护者 Mac 上的构建器发布 Yolo

Status: implemented

[English](2026-12-26-local-release-builder.md) | 中文

## 问题

GitHub Actions 不再跑检查以后（[代理验收](../testing/2026-11-20-agent-acceptance.zh.md)），发布的每一步都在维护者的 Mac 上手工完成：`npm run check`、用 `clients/apple/archive.sh` 归档并上传两个 Apple 应用，再建 GitHub Release。只有那台 Mac 上的会话能做这些，所以第二位有写权限的协作者能合入、能打 tag，却发不了版；TestFlight 构建也要等有人想起来才传。改用 GitHub 的 macOS runner 构建 Apple 应用，签名身份和 App Store Connect 密钥就得放到云端，macOS 分钟数还按 Linux 的十倍计费。

## 决策

### 运行什么

`npm run yolo -- builder install`（[`ops/commands/builder.js`](../../../../ops/commands/builder.js)）在维护者自己的一台 Mac 上装好发布构建器，就是已经在构建 Apple 应用、从不睡眠的那台。它把仓库克隆到自己的目录，默认 `~/Projects/yolo-builder`，与开发克隆和线上实例的检出分开；把被忽略的 `clients/apple/Local.xcconfig` 复制过去；再把 [`ops/builder/builder.js`](../../../../ops/builder/builder.js) 作为 LaunchAgent `app.useyolo.builder` 运行。安装时已有的 tag 都算已构建，第一轮检查 main。

它每两分钟从 origin 拉取一次，构建新出现的东西，一次只跑一个任务，每个任务都在该提交的干净检出里先 `npm ci`：

- **main 上新的 `vX.Y.Z` tag：** tag 必须等于根 `package.json` 的版本，然后跑 `npm run yolo -- release check`、`npm run check`，以 Release 配置归档两个 Apple 应用并上传 TestFlight；这个 tag 还没有 GitHub Release 时，用 CHANGELOG 对应段落的正文创建一个。不在 main 上的 tag 跳过。
- **main 上的新提交：** 跑 `npm run check`；自上次上传以来的提交改动了 `clients/apple/` 时，再上传两个 Apple 应用。tag 任务已经构建过的 main 提交不再重复构建。

### 结果报在哪里

报在 GitHub 上，每位协作者不用登录这台 Mac 也能看到：被构建的提交上有一个 context 为 `yolo-builder` 的提交状态（先是 pending，然后是 success 或 failure，带 TestFlight 构建号）；任务失败时开一个 issue，附日志最后几行。仓库是公开的，所以 issue 里不带主目录路径，也不带 `Local.xcconfig` 里的 team id 和密钥 id。main 同时只保留一个未关闭的 issue，之后的失败在它下面评论，下一个通过的提交把它关掉。完整日志留在构建器目录的 `logs/` 里；`builder status` 列出最近的任务，`builder retry <tag|main> [--apple]` 重新构建一次。

### 它从不做的事

它从不部署 Worker、不重启节点、不升级实例：新版本到达维护者的实例，仍然只能经由 [`yolo-upgrade`](../../../../skills/yolo-upgrade/SKILL.md)，并经维护者同意。它从不构建拉取请求，所以 fork 来的代码不会在这台 Mac 上运行；它运行的只是有写权限的协作者推到 main 或打了 tag 的代码。它的状态不拦任何东西：合入和发布仍然等维护者，不等检查。

### 签名与唯一一次登录

构建器沿用 `archive.sh` 现有的签名方式。`Local.xcconfig` 里写了 App Store Connect API 密钥（`.p8` 放在 `~/.appstoreconnect/private_keys/`）时，上传不需要浏览器登录，任务会一直等到 TestFlight 内部测试员能安装这个构建。没有密钥时，由 Xcode 里登录的 Apple ID 签名并上传，状态里只写“已上传”。两种方式都绕不过新的 Apple 开发者计划许可协议：只有账户持有人能在 developer.apple.com 接受，接受之前每次上传都会在导出时失败。

### 让构建器保持最新

LaunchAgent 运行的是构建器目录里那份 `builder.js`，因为每个任务都会替换克隆里的 `node_modules`，还会检出别的提交。main 任务通过后，如果 main 上的 `ops/builder/builder.js` 变了，就替换这份副本，循环退出，由 launchd 重新启动。出于同样的原因，构建器只用 Node 自带的模块。

## 考虑过的其他方案

**在这台 Mac 上挂 GitHub Actions 自托管 runner**，一些维护者给私有仓库就是这么做的。协作者能在 GitHub 上看日志、重跑任务。但这个仓库是公开的，fork 来的拉取请求可以改 workflow，让它跑在自托管 runner 上；挡在它和持有签名身份的这台 Mac 之间的，只有“外部贡献者需要审批”这一个设置。轮询则不需要 GitHub 主动连到这台 Mac。

**Xcode Cloud 或 GitHub 的 macOS runner。** 两者都在维护者的机器之外构建，签名身份或密钥都得放到云端；而且 Xcode Cloud 只管 Apple 应用，不管 `npm run check` 和 GitHub Release。维护者要求发布留在自己的 Mac 上。

**跑 Plex 的 Mac mini。** 它也从不睡眠，但没装 Xcode，只有 8 GB 内存，磁盘余量也不多；而 MacBook 已经能构建并签名两个应用。

## 后果

- 有写权限的协作者合入发布 PR、推送 tag 就能发版；几分钟内 TestFlight 和 GitHub Release 随之完成，维护者自己决定何时升级实例。
- main 上每个提交都会得到一个 `yolo-builder` 状态，所以 `npm run check` 或 Apple 构建坏了，合入后几分钟就会显示在 GitHub 上。
- Mac 关机时什么都不构建；下一轮会补上错过的每个 tag，以及 main 最新的提交。
