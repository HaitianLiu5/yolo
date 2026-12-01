// Architecture rules that need no cases written. `npm run check` runs this
// (Agent Note 2026-12-01-canonical-implementations).
// - The player reads and writes the browser's storage only through
//   clients/player/src/stored.js.
// - No function is copied whole into another file: one shared by the player,
//   the control plane, and the node lives in @useyolo/core, one plugins share
//   in @useyolo/plugin-api.
// - Every environment variable the service and the plugins read is
//   documented in .env.example or the Worker's wrangler.jsonc template.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const tracked = (...patterns) => execFileSync("git", ["ls-files", "-z", "--", ...patterns], { cwd: ROOT, encoding: "utf8" }).split("\0").filter(Boolean);
const problems = [];

// Code without its comments, line by line, so a rule never trips on prose.
function codeLines(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " ")).split("\n").map((line) => line.replace(/(^|[^:"'`\\])\/\/.*$/, "$1"));
}

// The browser's storage, through stored.js alone.
const STORAGE = /\b(?:localStorage|sessionStorage)\b(?!["'])/;
for (const file of tracked("clients/player/src/*.js", "clients/player/src/**/*.js")) {
  if (file === "clients/player/src/stored.js") continue;
  codeLines(readFileSync(join(ROOT, file), "utf8")).forEach((line, index) => {
    if (STORAGE.test(line)) problems.push(`${file}:${index + 1} reaches the browser's storage; use stored.js`);
  });
}

// Functions copied whole. A function is a top-level `function` or arrow
// `const`, compared without comments or spacing; short ones (a clamp, a
// one-line guard) may repeat.
const MIN_LENGTH = 160;
// Copies kept on purpose, each with its reason.
const KEPT_COPIES = new Map([
  // Two plugins read the same provider's API; which one owns it is open.
  ["seconds", "plugins/source-tencent-sports and plugins/source-ytdlp both read Tencent Sports"],
]);
const START = /^(?:export\s+)?(?:async\s+)?function\s*\*?\s*(\w+)\s*\(|^(?:export\s+)?const\s+(\w+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*=>/;
const copies = new Map();
for (const file of tracked("*.js").filter((path) => !path.startsWith("scripts/"))) {
  const lines = codeLines(readFileSync(join(ROOT, file), "utf8"));
  lines.forEach((line, index) => {
    const match = START.exec(line);
    if (!match) return;
    const name = match[1] ?? match[2];
    let depth = 0;
    let opened = false;
    const body = [];
    for (let at = index; at < lines.length; at += 1) {
      const text = lines[at].trim();
      body.push(text);
      for (const character of text) {
        if (character === "{" || character === "(") {
          depth += 1;
          opened = true;
        } else if (character === "}" || character === ")") depth -= 1;
      }
      if (opened && depth <= 0 && /[});]$/.test(text)) break;
    }
    const key = body.join(" ").replace(/^export\s+/, "").replace(/\s+/g, " ");
    if (key.length < MIN_LENGTH || KEPT_COPIES.has(name)) return;
    copies.set(key, [...(copies.get(key) ?? []), { name, where: `${file}:${index + 1}` }]);
  });
}
for (const found of copies.values()) {
  if (new Set(found.map(({ where }) => where.split(":")[0])).size < 2) continue;
  problems.push(`${found[0].name}() is copied in ${found.map(({ where }) => where).join(", ")}; keep one in @useyolo/core, @useyolo/plugin-api, or the package's own module`);
}

// Configuration: environment variables are documented where an owner sets
// them (Agent Note 2026-10-13-agent-deployment).
const DOCUMENTED = ["service/control/wrangler.jsonc", ".env.example", "service/control/.dev.vars.example"]
  .map((path) => { try { return readFileSync(join(ROOT, path), "utf8"); } catch { return ""; } }).join("\n");
// Set by the system or by Yolo itself, never by the owner.
const NOT_CONFIGURATION = new Set([
  "HOME", "PATH", "INVOCATION_ID", "XPC_SERVICE_NAME", // the machine and its service manager
  "YOLO_SERVICE", // set by `npm run yolo -- service`
  "CLAUDE_CONFIG_DIR", "CODEX_HOME", // where the owner's agent CLIs keep their own config
  "OAUTH_PROVIDER", // the OAuth library's helpers, which it puts on the Worker's env
]);
const READ = /\b(?:process\.)?env\??\.([A-Z][A-Z0-9_]{2,})\b/g;
const unread = new Map();
for (const file of tracked("service/*.js", "service/**/*.js", "plugins/*.js", "plugins/**/*.js")) {
  codeLines(readFileSync(join(ROOT, file), "utf8")).forEach((line, index) => {
    for (const [, name] of line.matchAll(READ)) {
      if (NOT_CONFIGURATION.has(name) || new RegExp(`\\b${name}\\b`).test(DOCUMENTED) || unread.has(name)) continue;
      unread.set(name, `${file}:${index + 1}`);
    }
  });
}
for (const [name, where] of unread) problems.push(`${where} reads ${name}, which .env.example and wrangler.jsonc do not document`);

if (problems.length) {
  console.error(`Architecture rules: ${problems.length} problem(s)\n${problems.map((problem) => `  - ${problem}`).join("\n")}`);
  process.exit(1);
}
console.log("Architecture rules hold");
