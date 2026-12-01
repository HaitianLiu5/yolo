# Agent Note: One implementation for each meaning

Status: implemented

English | [中文](2026-12-01-canonical-implementations.zh.md)

## Problem

Yolo grew feature by feature, often by copying the nearest module that already did something similar. By v0.17.0 the same meaning had several implementations: ten modules of the player each wrapped the browser's storage in their own `try`/`catch`, and the copies had started to differ (one stored the text `"null"` where another removed the key). A rule fixed in one copy stayed wrong in the others, and an agent changing one concept had to find every copy first, with nothing telling it that they existed.

## Decision

Each meaning below has one implementation, its callers use it, and the copies it replaced are deleted. A rule check in `npm run check` keeps the copies from coming back where a pattern can find them.

### The player's browser storage

[`clients/player/src/stored.js`](../../../../clients/player/src/stored.js) is the only module of the player that touches `localStorage` or `sessionStorage`: `readStored` and `writeStored` for text, `readStoredJson` and `writeStoredJson` for JSON, and `removeStored` for every key under a prefix. A private window, a full quota, or blocked storage makes a read find nothing and a write return false, so what the screen kept lasts for the page only; no caller handles that itself. Writing null, undefined, or an empty text removes the key. The keys stay with the module that owns their meaning (`yolo.deviceKind` with the mode, which `storedKind()` reads for the home setup); the inline boot scripts of `index.html` and `public/display-scale-boot.js`, which run before any module, read their keys directly.

### Enforcement

[`scripts/verify-architecture.js`](../../../../scripts/verify-architecture.js), one of the rule checks [`scripts/run-gates.js`](../../../../scripts/run-gates.js) `rules` runs, fails when a module of the player other than `stored.js` names `localStorage` or `sessionStorage` in code.

## Alternatives considered

**Leaving the copies and documenting them.** Every copy was small and correct on the day it was written, but nothing kept them the same, and they had already drifted. A comment naming the others would have been one more thing to keep in step.

**A storage object passed into every module.** The copies took `storage` or `win` parameters only so that tests could pass a fake; the tests went in [agent acceptance](../testing/2026-11-20-agent-acceptance.md), and a module-level helper keeps the callers simpler than threading an object through every constructor.

**A lint plugin instead of a script.** ESLint would need a configuration, a parser, and a dependency for the few patterns Yolo checks; a short script over `git ls-files` runs in the existing rule checks in well under a second.

## Consequences

A rule about what a screen keeps (what a refused write means, how a key is removed) changes in one place, and a new module that keeps something has one obvious way to do it. The check is a pattern over the code: it finds a direct use of the browser's storage, not every way a copy of a helper could come back, so review still has to notice a new parallel implementation that does not match a pattern.
