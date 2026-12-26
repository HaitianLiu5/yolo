# Agent Note: 每种语义只有一个实现

Status: implemented

[English](2026-12-01-canonical-implementations.md) | 中文

## 问题

Yolo 是一个功能一个功能长出来的，新代码常常照着最近的相似模块复制一份。到 v0.17.0，同一个语义已经有好几个实现：播放器里有十个模块各自用 `try`/`catch` 包了一层浏览器存储，而且这些副本已经开始走样（一处把文本 `"null"` 存了进去，另一处则删掉这个键）；三个元数据插件带着逐字节相同的 JSON 客户端和匹配规则，TMDB 又复制了一份，略有出入；两个 agent 插件和模型插件各自查找用户本人的 CLI、各自从环境中去掉 Yolo 的密钥，两个 agent 插件还各写了一份同样的 agent 指令；播放器和媒体节点各有一套可中止的等待、竞速和限长读取响应体。在一个副本里修好的规则，在其他副本里依然是错的；agent 改一个概念时得先把所有副本找出来，而没有任何东西告诉它这些副本存在。

## 决策

下面每种语义只有一个实现，调用方都用它，被它取代的副本已删除。`npm run check` 里的规则检查会在能用模式识别的地方阻止副本回来。

### 播放器的浏览器存储

[`clients/player/src/stored.js`](../../../../clients/player/src/stored.js) 是播放器里唯一接触 `localStorage` 或 `sessionStorage` 的模块：`readStored` 和 `writeStored` 读写文本，`readStoredJson` 和 `writeStoredJson` 读写 JSON，`removeStored` 删除某个前缀下的所有键。无痕窗口、配额已满或浏览器禁用存储时，读取什么也得不到，写入返回 false，屏幕记下的东西只在本页有效；调用方不再各自处理这种情况。写入 null、undefined 或空文本即删除该键。键名仍归拥有其语义的模块（`yolo.deviceKind` 归模式模块，首页设置通过 `storedKind()` 读取）；`index.html` 和 `public/display-scale-boot.js` 中在任何模块之前运行的内联启动脚本直接读取自己的键。

### 插件共用的部分

插件只从 Yolo 导入 `@useyolo/plugin-api`（[插件架构](2026-10-11-plugin-architecture.zh.md)），所以同一类插件都以同样方式做的事放在这里：

- [`service/plugin-api/src/metadata.js`](../../../../service/plugin-api/src/metadata.js)：`wanted(subject)` 读出条目自称是什么（模型的识别结果，否则是标题解析器的提示），`fold`、`nameScore`、`nameConfidence`、`lengthFits`、`yearOf`、`stripHtml` 和 `roundConfidence` 据此给记录打分，所有元数据插件都用，包括 TMDB。
- [`service/plugin-api/src/agent.js`](../../../../service/plugin-api/src/agent.js)：`agentInstructions()` 和 `agentRequestText()`，即 Claude Code 和 Codex 插件告诉用户本人 agent 的内容；各插件只传入不同之处，也就是它的 agent 对网页搜索的称呼。
- `srtToVtt()`、`vttFromCues()` 和 `vttTimestamp()`，从 core 的 [`webvtt.js`](../../../../service/core/src/webvtt.js) 转出，节点的 AI 字幕也用它写出；以及同样来自 core 的 `retryAfterMs()`。
- [`service/plugin-api/src/node.js`](../../../../service/plugin-api/src/node.js)，即 `@useyolo/plugin-api/node` 入口，只供 node 入口使用，因为 Worker 会把 control 入口连同主入口一起打包：`createJsonClient()`（在内存和插件的 `cacheDir` 中保存 30 天，404 记为 null，`secret` 不进入缓存键，`rejected` 用于 401 或 403 拒绝的密钥）、`findCommand()`（先查 PATH，再查调用方给出的位置，`usualPlaces()` 即其中一种）、`childEnv(env, { keep })`（去掉 Yolo 的密钥，保留 CLI 自己的登录变量）和 `signalAll()`。

插件保留属于自己的部分：CLI 自己的安装位置（Claude Code 的 `~/.claude/local`）、保留哪个登录变量，以及各自的参数和事件解析。Codex agent 插件保留 `CODEX_API_KEY`，因为那是用户给 agent 的登录；模型插件不保留它，因为模型插件借用的是 Codex 登录的订阅，保留它会让其他插件的每次调用都记在用户的 API 账户上。

有两个插件读取腾讯体育，各自保留自己的读取代码：`source-tencent-sports` 列出联赛的比赛及其回放，`source-ytdlp` 决定比赛页面播放什么（页面指定的回放或直播频道，否则是英文全场，否则是全场）。列表按同样的规则排列回放和频道，所以排在第一的就是页面会播放的那个。共用的客户端只能放在 `service/` 下的插件 API 里，而那里不出现任何供应商名（[插件架构](2026-10-11-plugin-architecture.zh.md)）；两者都需要、又与供应商无关的部分，即把时长换成秒，用的是插件 API 导出的 core 函数 `parseTimestamp()`。

### 播放器和节点共用的部分

播放器、控制面和节点都导入 [`@useyolo/core`](../../../../service/core/src/index.js)，其中放着不止一方要做的事：[`fetching.js`](../../../../service/core/src/fetching.js)（`isRetryableStatus`、`retryAfterMs`、`abortReason`、`raceWithAbort`、`abortableWait` 和 `readBoundedBytes`）支撑播放器的 [`network.js`](../../../../clients/player/src/network.js) 和节点的 [`upstream.js`](../../../../service/node/src/media/upstream.js)，两边各自保留自己的重试策略和错误；[`danmaku.js`](../../../../service/core/src/danmaku.js) 中的 `firstAtOrAfter` 供播放器的弹幕排布和节点的评论窗口使用。节点内部，[`transcode.js`](../../../../service/node/src/media/transcode.js) 中的 `ffmpegInputOptions()` 决定 ffmpeg 为截帧和 AI 字幕取声音时如何读取 URL。

### 每块屏幕都以同样方式决定的事

播放器和 Apple App 无法共用代码，所以两边都要执行的规则只有一种写法，即播放器的写法，Swift 的移植逐个数值跟随它。第一个是自适应画质：网页播放器和 Apple App 已经各自演化（播放器只在降档后的码率实际播放过之后才记住它，Apple App 会抑制来回跳档，并记住它请求过的每个码率），现在两边都执行两者的合集，见[自适应画质](../feature/2026-10-11-adaptive-quality.zh.md)，数值来自 [`quality.js`](../../../../clients/player/src/quality.js) 中的 `QUALITY_POLICY`。

### 强制检查

[`scripts/verify-architecture.js`](../../../../scripts/verify-architecture.js) 是 [`scripts/run-gates.js`](../../../../scripts/run-gates.js) `rules` 运行的规则检查之一，在以下情况失败：

- 播放器中除 `stored.js` 外，任何模块的代码里出现 `localStorage` 或 `sessionStorage`；
- 一个不少于 160 个字符的顶层函数（去掉注释和空白后比较）原样出现在 `scripts/` 之外的两个受跟踪文件里。有意保留的副本会连同理由列在检查中；目前没有。
- 某个包越过了自己的层级导入：插件导入 `@useyolo/plugin-api`（及其 `node` 入口）以外的 Yolo 包，播放器或插件 API 导入 `@useyolo/core` 以外的包，core 导入 Yolo 的其他包，或任一方用相对路径导入自己目录以外的文件；以及 `service/` 下除 Worker 入口和 Hub 的 Durable Object 之外的模块导入 `cloudflare:workers`（[插件架构](2026-10-11-plugin-architecture.zh.md)、[agent 验收](../testing/2026-11-20-agent-acceptance.zh.md)）。这些原本都成立，检查让它们保持下去；
- [`Quality.swift`](../../../../clients/apple/YoloKit/Sources/YoloKit/Quality.swift) 的码率阶梯或任何一个数值与播放器的 `QUALITY_LADDER_KBPS` 和 `QUALITY_POLICY` 不同（那边是毫秒，Swift 里是秒）；
- `service/` 或 `plugins/` 下的代码读取了一个 `.env.example`、Worker 的 `wrangler.jsonc` 模板（以及 `.dev.vars.example`）都没有写到的环境变量，这样用户了解设置的唯一来源保持完整（[agent 部署](../feature/2026-10-13-agent-deployment.zh.md)）。由机器、服务管理器或 Yolo 自己设置的变量列在检查里。

## 考虑过的替代方案

**保留副本并写进文档。** 每个副本都不大，写下时也都正确，但没有东西让它们保持一致，而且它们已经走样了。再加一条点名其他副本的注释，只是又多了一件要同步维护的事。

**把存储对象传进每个模块。** 这些副本接收 `storage` 或 `win` 参数，只是为了让测试能传入假对象；测试已在 [agent 验收](../testing/2026-11-20-agent-acceptance.zh.md) 中删除，模块级的辅助函数比在每个构造函数里层层传递对象更简单。

**把插件的辅助函数放进 core。** core 会被打包进 Worker、由播放器加载，而插件不能导入它；插件 API 本来就为插件转出了 core 的标题解析器。纯函数放在插件 API 的主入口，control 入口也能用；读文件或启动进程的放在 `node` 入口，Worker 从不打包它。

**播放器和节点共用一个限长请求。** 两者的重试策略不同：播放器会把整个请求连同响应体重试，节点只重试到拿到响应头，再把流交出去。共用的是底层原语；合并策略会改变两边各自的行为。

**用 lint 插件代替脚本。** 为 Yolo 要查的少数几个模式，ESLint 需要配置、解析器和一个依赖；一段基于 `git ls-files` 的短脚本放在现有规则检查里，不到一秒就能跑完。

## 后果

屏幕保存什么、元数据插件如何给匹配打分、agent 得到什么指令、CLI 拿到什么环境，这些规则都只在一个地方修改，新模块或新插件也只有一种显而易见的写法。副本之间不一致的地方，统一时带来了小的行为变化：TMDB 发送 Yolo 的 user agent，把 403 当作 401 处理，并以新的键保存缓存（旧文件过期后不会再被读取）；播放器也接受带小数的 Retry-After。TMDB 仍通过 `nameScore` 的 `minLength` 比较单字符名称，因为电影可能就叫“X”或“M”；用户自己指定的 CLI 命令仍然只在 PATH 上查找。检查是对代码的模式匹配：它能发现对浏览器存储的直接使用和被原样复制的函数，但发现不了改名或改动过的副本，因此这类新的平行实现仍要靠代码审查发现。
