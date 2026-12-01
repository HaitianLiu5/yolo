// Architecture rules that need no cases written. `npm run check` runs this
// (Agent Note 2026-12-01-canonical-implementations).
// - The player reads and writes the browser's storage only through
//   clients/player/src/stored.js.
// - No function is copied whole into another file: one shared by the player,
//   the control plane, and the node lives in @useyolo/core, one plugins share
//   in @useyolo/plugin-api.
// - Each package imports only what its layer may: plugins only
//   @useyolo/plugin-api, the player and the plugin API only @useyolo/core,
//   the core no other package, and only the Worker's entry and the Hub's
//   Durable Object import cloudflare:workers.
// - The Apple apps' adaptive quality uses the player's rules and numbers.
// - Every environment variable the service and the plugins read is
//   documented in .env.example or the Worker's wrangler.jsonc template.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const tracked = (...patterns) => execFileSync("git", ["ls-files", "-z", "--", ...patterns], { cwd: ROOT, encoding: "utf8" }).split("\0").filter(Boolean);
const problems = [];

// Code without its comments, line by line, so a rule never trips on prose.
// Strings are kept whole, so a "*/*" or a "//" inside one starts nothing;
// a comment becomes spaces and keeps its line breaks.
function codeLines(text) {
  let out = "";
  let quote = null;
  for (let at = 0; at < text.length; at += 1) {
    const character = text[at];
    if (quote) {
      out += character;
      if (character === "\\") out += text[++at] ?? "";
      else if (character === quote || (character === "\n" && quote !== "`")) quote = null;
    } else if (character === "/" && text[at + 1] === "/") {
      while (at < text.length && text[at] !== "\n") at += 1;
      out += "\n";
    } else if (character === "/" && text[at + 1] === "*") {
      const end = text.indexOf("*/", at + 2);
      const comment = text.slice(at, end === -1 ? text.length : end + 2);
      out += comment.replace(/[^\n]/g, " ");
      at += comment.length - 1;
    } else {
      if (character === "\"" || character === "'" || character === "`") quote = character;
      out += character;
    }
  }
  return out.split("\n");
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
// Copies kept on purpose, by function name, each with its reason; none now.
const KEPT_COPIES = new Map([]);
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

// Layers. Each area may import these of Yolo's packages, and no file
// outside itself by a relative path.
const LAYERS = [
  { area: /^plugins\/[^/]+\//, packages: ["@useyolo/plugin-api", "@useyolo/plugin-api/node"], note: "plugins import only @useyolo/plugin-api" },
  { area: /^clients\/player\//, packages: ["@useyolo/core"], note: "the player imports only @useyolo/core" },
  { area: /^service\/plugin-api\//, packages: ["@useyolo/core"], note: "the plugin API imports only @useyolo/core" },
  { area: /^service\/core\//, packages: [], note: "the core imports no other package of Yolo" },
];
const WORKERS_RUNTIME = new Set(["service/control/src/index.js", "service/control/src/hub/hub.js"]);
const IMPORT = /(?:^|[^\w.])(?:import|export)\s*(?:[^'"`;]*?\sfrom\s*)?["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;
for (const file of tracked("*.js")) {
  const layer = LAYERS.find(({ area }) => area.test(file));
  const root = layer ? file.match(layer.area)[0] : null;
  const text = codeLines(readFileSync(join(ROOT, file), "utf8")).join("\n");
  for (const match of text.matchAll(IMPORT)) {
    const specifier = match[1] ?? match[2];
    if (specifier === "cloudflare:workers" && file.startsWith("service/") && !WORKERS_RUNTIME.has(file)) {
      problems.push(`${file} imports cloudflare:workers; only the Worker's entry and the Hub's Durable Object may, so the rest loads in plain Node`);
    }
    if (!layer) continue;
    if (specifier.startsWith("@useyolo/") && !layer.packages.includes(specifier)) problems.push(`${file} imports ${specifier}: ${layer.note}`);
    if (specifier.startsWith(".") && !relative(root, join(dirname(file), specifier)).match(/^[^.]/)) problems.push(`${file} imports ${specifier}, outside ${root}`);
  }
}

// One adaptive quality on every screen: the player's QUALITY_POLICY and
// ladder, with the same numbers in Quality.swift (seconds for *Ms).
{
  const js = readFileSync(join(ROOT, "clients/player/src/quality.js"), "utf8");
  const swift = readFileSync(join(ROOT, "clients/apple/YoloKit/Sources/YoloKit/Quality.swift"), "utf8");
  const policy = js.match(/QUALITY_POLICY = Object\.freeze\(\{([\s\S]*?)\}\);/)?.[1] ?? "";
  const swiftValues = Object.fromEntries([...swift.matchAll(/static let (\w+)(?::[^=]+)? = ([\d._]+)\b/g)].map(([, name, value]) => [name, Number(value.replaceAll("_", ""))]));
  const number = (text) => Number(text.replaceAll("_", ""));
  const ladder = (text) => text?.replace(/\s/g, "");
  if (ladder(js.match(/QUALITY_LADDER_KBPS = Object\.freeze\(\[([^\]]*)\]/)?.[1]) !== ladder(swift.match(/static let ladder: \[Int\] = \[([^\]]*)\]/)?.[1])) {
    problems.push("Quality.swift's ladder differs from QUALITY_LADDER_KBPS in clients/player/src/quality.js");
  }
  for (const [, key, raw] of policy.matchAll(/^\s*(\w+): ([\d._]+),/gm)) {
    const name = key.replace(/(Ms|Seconds)$/, "");
    const value = key.endsWith("Ms") ? number(raw) / 1000 : number(raw);
    if (swiftValues[name] !== value) problems.push(`QUALITY_POLICY.${key} is ${raw}, but Quality.swift's ${name} is ${swiftValues[name] ?? "missing"}; the Apple apps adapt as the player does`);
  }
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
