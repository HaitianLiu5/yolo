# Agent Note: 每种语义只有一个实现

Status: implemented

[English](2026-12-01-canonical-implementations.md) | 中文

## 问题

Yolo 是一个功能一个功能长出来的，新代码常常照着最近的相似模块复制一份。到 v0.17.0，同一个语义已经有好几个实现：播放器里有十个模块各自用 `try`/`catch` 包了一层浏览器存储，而且这些副本已经开始走样（一处把文本 `"null"` 存了进去，另一处则删掉这个键）。在一个副本里修好的规则，在其他副本里依然是错的；agent 改一个概念时得先把所有副本找出来，而没有任何东西告诉它这些副本存在。

## 决策

下面每种语义只有一个实现，调用方都用它，被它取代的副本已删除。`npm run check` 里的规则检查会在能用模式识别的地方阻止副本回来。

### 播放器的浏览器存储

[`clients/player/src/stored.js`](../../../../clients/player/src/stored.js) 是播放器里唯一接触 `localStorage` 或 `sessionStorage` 的模块：`readStored` 和 `writeStored` 读写文本，`readStoredJson` 和 `writeStoredJson` 读写 JSON，`removeStored` 删除某个前缀下的所有键。无痕窗口、配额已满或浏览器禁用存储时，读取什么也得不到，写入返回 false，屏幕记下的东西只在本页有效；调用方不再各自处理这种情况。写入 null、undefined 或空文本即删除该键。键名仍归拥有其语义的模块（`yolo.deviceKind` 归模式模块，首页设置通过 `storedKind()` 读取）；`index.html` 和 `public/display-scale-boot.js` 中在任何模块之前运行的内联启动脚本直接读取自己的键。

### 强制检查

[`scripts/verify-architecture.js`](../../../../scripts/verify-architecture.js) 是 [`scripts/run-gates.js`](../../../../scripts/run-gates.js) `rules` 运行的规则检查之一：播放器中除 `stored.js` 外，任何模块的代码里出现 `localStorage` 或 `sessionStorage` 都会失败。

## 考虑过的替代方案

**保留副本并写进文档。** 每个副本都不大，写下时也都正确，但没有东西让它们保持一致，而且它们已经走样了。再加一条点名其他副本的注释，只是又多了一件要同步维护的事。

**把存储对象传进每个模块。** 这些副本接收 `storage` 或 `win` 参数，只是为了让测试能传入假对象；测试已在 [agent 验收](../testing/2026-11-20-agent-acceptance.zh.md) 中删除，模块级的辅助函数比在每个构造函数里层层传递对象更简单。

**用 lint 插件代替脚本。** 为 Yolo 要查的少数几个模式，ESLint 需要配置、解析器和一个依赖；一段基于 `git ls-files` 的短脚本放在现有规则检查里，不到一秒就能跑完。

## 后果

屏幕保存什么的规则（写入被拒意味着什么、如何删除一个键）只在一个地方修改，新模块要保存东西也只有一种显而易见的方式。检查是对代码的模式匹配：它能发现对浏览器存储的直接使用，但不能发现辅助函数副本以其他形式回来的所有情况，因此不匹配模式的新平行实现仍要靠代码审查发现。
