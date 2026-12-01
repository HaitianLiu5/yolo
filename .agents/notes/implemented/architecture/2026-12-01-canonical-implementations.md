# Agent Note: One implementation for each meaning

Status: implemented

English | [中文](2026-12-01-canonical-implementations.zh.md)

## Problem

Yolo grew feature by feature, often by copying the nearest module that already did something similar. By v0.17.0 the same meaning had several implementations: ten modules of the player each wrapped the browser's storage in their own `try`/`catch`, and the copies had started to differ (one stored the text `"null"` where another removed the key); three metadata plugins carried byte-identical copies of a JSON client and its matching rules, which TMDB had copied again with small differences; the two agent plugins and the model plugin each found the owner's CLIs and stripped Yolo's secrets from their environment, and the agent plugins each wrote the same instructions for the agent; the player and the media node each had their own abortable wait, race, and bounded body read. A rule fixed in one copy stayed wrong in the others, and an agent changing one concept had to find every copy first, with nothing telling it that they existed.

## Decision

Each meaning below has one implementation, its callers use it, and the copies it replaced are deleted. A rule check in `npm run check` keeps the copies from coming back where a pattern can find them.

### The player's browser storage

[`clients/player/src/stored.js`](../../../../clients/player/src/stored.js) is the only module of the player that touches `localStorage` or `sessionStorage`: `readStored` and `writeStored` for text, `readStoredJson` and `writeStoredJson` for JSON, and `removeStored` for every key under a prefix. A private window, a full quota, or blocked storage makes a read find nothing and a write return false, so what the screen kept lasts for the page only; no caller handles that itself. Writing null, undefined, or an empty text removes the key. The keys stay with the module that owns their meaning (`yolo.deviceKind` with the mode, which `storedKind()` reads for the home setup); the inline boot scripts of `index.html` and `public/display-scale-boot.js`, which run before any module, read their keys directly.

### What plugins share

Plugins import only `@useyolo/plugin-api` from Yolo ([plugin architecture](2026-10-11-plugin-architecture.md)), so what every plugin of a kind does the same way lives there:

- [`service/plugin-api/src/metadata.js`](../../../../service/plugin-api/src/metadata.js): `wanted(subject)` reads what an item says it is (the model's identity, else the title parser's hints), and `fold`, `nameScore`, `nameConfidence`, `lengthFits`, `yearOf`, `stripHtml`, and `roundConfidence` score a record against it, for every metadata plugin, TMDB's included.
- [`service/plugin-api/src/agent.js`](../../../../service/plugin-api/src/agent.js): `agentInstructions()` and `agentRequestText()`, what the Claude Code and Codex plugins tell the owner's agent; each plugin passes only what differs, the name its agent gives web search.
- `srtToVtt()`, `vttFromCues()`, and `vttTimestamp()`, re-exported from the core's [`webvtt.js`](../../../../service/core/src/webvtt.js), which the node's AI subtitles write with too; and `retryAfterMs()`, also the core's.
- [`service/plugin-api/src/node.js`](../../../../service/plugin-api/src/node.js), the `@useyolo/plugin-api/node` entry, for node entries only, since the Worker bundles control entries with the main entry: `createJsonClient()` (30 days in memory and in the plugin's `cacheDir`, a 404 kept as null, `secret` left out of cache keys, `rejected` for a key a 401 or 403 refuses), `findCommand()` (PATH, then the places the caller names, `usualPlaces()` among them), `childEnv(env, { keep })` (Yolo's secrets out, the CLI's own login variable kept), and `signalAll()`.

The plugins keep what is theirs: a CLI's own install place (Claude Code's `~/.claude/local`), which login variable stays, and their arguments and event parsing. `CODEX_API_KEY` stays for the Codex agent plugin, where it is the login the owner gave the agent, and not for the model plugin, which borrows the subscription Codex signed in with and would otherwise bill the owner's API account for every call other plugins make.

Two plugins read Tencent Sports, and each keeps its own reader: `source-tencent-sports` lists a league's games and their replays, and `source-ytdlp` decides what a game page plays (the replay or live channel it names, else the whole game in English, else the whole game). The listing orders replays and channels by the same rule, so the first one listed is the one a page plays. A shared client could live only in the plugin API, under `service/`, which names no provider ([plugin architecture](2026-10-11-plugin-architecture.md)); what both need of no provider, a duration's seconds, is the core's `parseTimestamp()`, which the plugin API exports.

### What the player and the node share

The player, the control plane, and the node import [`@useyolo/core`](../../../../service/core/src/index.js), which holds what more than one of them does: [`fetching.js`](../../../../service/core/src/fetching.js) (`isRetryableStatus`, `retryAfterMs`, `abortReason`, `raceWithAbort`, `abortableWait`, and `readBoundedBytes`) under the player's [`network.js`](../../../../clients/player/src/network.js) and the node's [`upstream.js`](../../../../service/node/src/media/upstream.js), each keeping its own retry policy and errors; and `firstAtOrAfter` in [`danmaku.js`](../../../../service/core/src/danmaku.js), for the player's danmaku layout and the node's comment windows. Within the node, `ffmpegInputOptions()` in [`transcode.js`](../../../../service/node/src/media/transcode.js) is how ffmpeg reads a URL for frames and for AI subtitles' sound.

### What every screen decides the same way

The player and the Apple apps cannot share code, so a rule both apply has one written form, the player's, and the Swift port follows it number for number. Adaptive quality is the first: the web player and the Apple apps had drifted apart (the player kept a step down's rate only once it had played, the Apple apps damped a rung that swings and kept every rate they asked for), and both now apply the union, as [adaptive quality](../feature/2026-10-11-adaptive-quality.md) describes, from `QUALITY_POLICY` in [`quality.js`](../../../../clients/player/src/quality.js).

### Enforcement

[`scripts/verify-architecture.js`](../../../../scripts/verify-architecture.js), one of the rule checks [`scripts/run-gates.js`](../../../../scripts/run-gates.js) `rules` runs, fails:

- when a module of the player other than `stored.js` names `localStorage` or `sessionStorage` in code;
- when a top-level function of 160 characters or more, compared without comments or spacing, appears whole in two tracked files outside `scripts/`. A copy kept on purpose would be listed in the check with its reason; none is.
- when a package imports past its layer: a plugin anything of Yolo's but `@useyolo/plugin-api` (and its `node` entry), the player or the plugin API anything but `@useyolo/core`, the core any other package of Yolo, or any of them a file outside its own directory by a relative path; and when a module under `service/` other than the Worker's entry and the Hub's Durable Object imports `cloudflare:workers` ([plugin architecture](2026-10-11-plugin-architecture.md), [agent acceptance](../testing/2026-11-20-agent-acceptance.md)). These held already; the check keeps them;
- when [`Quality.swift`](../../../../clients/apple/YoloKit/Sources/YoloKit/Quality.swift)'s ladder or any of its numbers differs from the player's `QUALITY_LADDER_KBPS` and `QUALITY_POLICY` (milliseconds there, seconds in Swift);
- when code under `service/` or `plugins/` reads an environment variable that neither `.env.example` nor the Worker's `wrangler.jsonc` template (nor `.dev.vars.example`) names, so the one place an owner learns a setting stays complete ([agent deployment](../feature/2026-10-13-agent-deployment.md)). Variables the machine, its service manager, or Yolo itself sets are listed in the check.

## Alternatives considered

**Leaving the copies and documenting them.** Every copy was small and correct on the day it was written, but nothing kept them the same, and they had already drifted. A comment naming the others would have been one more thing to keep in step.

**A storage object passed into every module.** The copies took `storage` or `win` parameters only so that tests could pass a fake; the tests went in [agent acceptance](../testing/2026-11-20-agent-acceptance.md), and a module-level helper keeps the callers simpler than threading an object through every constructor.

**The plugins' helpers in the core.** The core is bundled into the Worker and loaded by the player, and plugins may not import it; the plugin API already re-exports the core's title parser for them. Pure helpers sit in the plugin API's main entry, which control entries may use, and those that read files or run processes in its `node` entry, which the Worker never bundles.

**One bounded fetch for the player and the node.** Their retry policies differ: the player retries the whole request and body for screens on a flaky network, the node retries until the answer's headers and hands the stream on. The shared part is the primitives; merging the policies would change what each does.

**A lint plugin instead of a script.** ESLint would need a configuration, a parser, and a dependency for the few patterns Yolo checks; a short script over `git ls-files` runs in the existing rule checks in well under a second.

## Consequences

A rule about what a screen keeps, how a metadata plugin scores a match, what an agent is told, or which environment a CLI gets changes in one place, and a new module or plugin has one obvious way to do it. Unifying took small behavior changes where the copies disagreed: TMDB sends Yolo's user agent, treats a 403 like a 401, and keeps its cache under new keys (the old files expire unread); a fractional Retry-After counts in the player too. TMDB still compares one-character names, which a film may have ("X", "M"), through `nameScore`'s `minLength`, and a CLI command the owner named is still looked for on PATH only. The check is a pattern over the code: it finds a direct use of the browser's storage and a function copied whole, not a copy that was renamed or edited, so review still has to notice a new parallel implementation that does not match a pattern.
