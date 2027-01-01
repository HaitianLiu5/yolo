# Third-Party Notices

Yolo and its player depend on the following third-party software. Their licenses are listed below.

## Runtime Dependencies

### Mediabunny

- **License**: MPL-2.0
- **Source**: https://github.com/Vanilagy/mediabunny
- **Usage**: Browser media demuxing and WebCodecs decoding for canvas playback

Mediabunny is bundled with the player. Modified MPL-covered files must remain available under MPL-2.0.

### hls.js

- **License**: Apache-2.0
- **Source**: https://github.com/video-dev/hls.js
- **Usage**: HLS playback through Media Source Extensions in the player's `<video>` engine, outside Safari

hls.js is bundled with the player as a separate chunk that only the `<video>` engine loads.

### uqr

- **License**: MIT
- **Source**: https://github.com/unjs/uqr
- **Usage**: Draws the pairing QR code in the player, and the sign-in QR code of `npm run yolo -- accounts login` in the terminal

### Noto Sans, Noto Sans SC, Noto Sans JP, and Noto Sans KR

- **License**: OFL-1.1
- **Source**: https://github.com/notofonts
- **Distribution**: the `@fontsource/noto-sans`, `@fontsource/noto-sans-sc`, `@fontsource/noto-sans-jp`, and `@fontsource/noto-sans-kr` npm packages
- **Usage**: Subtitle fonts for Latin, Simplified Chinese, Japanese, and Korean

The build copies the Latin, Simplified Chinese, Japanese, and Korean faces at weight 400, and the Latin and Simplified Chinese faces at weight 700 for danmaku, from the `@fontsource` packages, and the player serves them from its own origin under `/lib/fonts/`. Browsers load only the Unicode-ranged font files needed for the active subtitle text instead of relying on a system or Plex-provided font collection.

### OpenCC

- **License**: Apache-2.0
- **Source**: https://github.com/BYVoid/OpenCC
- **Usage**: The Traditional to Simplified Chinese tables in `service/core/src/simplified.js`, taken from its `TSCharacters` and `TSPhrases` dictionaries and reduced to one reading each

### yt-dlp

- **License**: Unlicense
- **Source**: https://github.com/yt-dlp/yt-dlp
- **Usage**: External CLI tool for resolving video URLs and extracting stream metadata

yt-dlp is invoked as a subprocess and is not bundled with this project. `npm install` downloads the official release build that `tools.json` pins, from the project's GitHub releases, and checks its SHA-256.

### FFmpeg

- **License**: LGPL-2.1-or-later (default build), GPL-2.0-or-later (with `--enable-gpl`), or non-redistributable (with `--enable-nonfree`)
- **Source**: https://ffmpeg.org/
- **Usage**: External CLI tool used for split-stream HLS fallback transcoding

FFmpeg is invoked as a subprocess and is not bundled with this project. Users must install it separately. If you redistribute binaries that include FFmpeg, verify the license of your FFmpeg build matches your distribution terms. See https://ffmpeg.org/legal.html for details.

### Claude Code

- **License**: Proprietary; use is subject to Anthropic's terms
- **Source**: https://github.com/anthropics/claude-code
- **Usage**: External CLI that the optional `agent-claude-code` plugin runs to answer a screen's request

Claude Code is invoked as a subprocess with the owner's own installation and login, and is not bundled with this project. Users must install and sign in to it separately.

### Codex CLI

- **License**: Apache-2.0
- **Source**: https://github.com/openai/codex
- **Usage**: External CLI that the optional `agent-codex` plugin runs to answer a screen's request

The Codex CLI is invoked as a subprocess with the owner's own installation and login, and is not bundled with this project. Users must install and sign in to it separately.

### Deno

- **License**: MIT
- **Source**: https://github.com/denoland/deno
- **Usage**: Required by yt-dlp for YouTube nsig challenge solving (since yt-dlp 2025.11.12)

Deno is an external runtime and is not bundled with this project. `npm install` downloads the official release build that `tools.json` pins, from the project's GitHub releases, and checks its SHA-256.

## Node.js Dependencies

All Node.js dependencies are listed in `package.json` files across the monorepo workspaces. Run `npm ls` to view the full dependency tree. Key dependencies include:

| Package | License | Usage |
|---------|---------|-------|
| hono | MIT | HTTP routing in the control plane and the media node |
| @hono/node-server | MIT | The media node's HTTP server |
| undici | MIT | The media node's requests through egress proxies |
| @cloudflare/workers-oauth-provider | MIT | OAuth for agents |
| @modelcontextprotocol/server | Apache-2.0 (code contributed earlier under MIT stays MIT) | MCP server |
| agents | MIT | MCP transport on Cloudflare Workers |
| @simplewebauthn/server | MIT | Passkey sign-in |
| zod | MIT | MCP tool input schemas |
| better-sqlite3 | MIT | D1 stand-in for the control plane's tests (dev dependency) |
| mediabunny | MPL-2.0 | Media demuxing and WebCodecs decoding |
| hls.js | Apache-2.0 | HLS through Media Source Extensions in the `<video>` engine |
| @fontsource/noto-sans, @fontsource/noto-sans-sc, @fontsource/noto-sans-jp, @fontsource/noto-sans-kr | OFL-1.1 | Subtitle fonts bundled with the player |
| vite | MIT | The player's build tool (dev dependency) |
| wrangler | MIT OR Apache-2.0 | Control plane build and local development (dev dependency) |
| @earendil-works/pi-ai | MIT | Yolo's own model sign-in and model calls in the `model-subscriptions` plugin, with the vendors' SDKs it depends on (`openai`, `@anthropic-ai/sdk`, `@google/genai`, `@aws-sdk/client-bedrock-runtime`, each Apache-2.0 or MIT) |
