// Architecture rules that need no cases written. `npm run check` runs this
// (Agent Note 2026-12-01-canonical-implementations).
// - The player reads and writes the browser's storage only through
//   clients/player/src/stored.js.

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

if (problems.length) {
  console.error(`Architecture rules: ${problems.length} problem(s)\n${problems.map((problem) => `  - ${problem}`).join("\n")}`);
  process.exit(1);
}
console.log("Architecture rules hold");
