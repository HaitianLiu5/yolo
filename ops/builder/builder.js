#!/usr/bin/env node
// The maintainer's release builder: a loop on one of the maintainer's own
// Macs that does what GitHub Actions would, without Actions (Agent Note
// 2026-12-26-local-release-builder). `npm run yolo -- builder install`
// copies this file to the builder's home and runs it as a LaunchAgent.
//
// Every pass fetches the repository into the builder's own clone and builds
// what is new, one job at a time:
//
//   - a new `vX.Y.Z` tag on main: `release check`, `npm run check`, both
//     Apple apps archived and uploaded for TestFlight, and the GitHub Release
//     if the tag has none;
//   - a new commit on main: `npm run check`, and both Apple apps uploaded
//     when the commits since the last upload touched clients/apple/.
//
// It reports on GitHub, where every collaborator sees it: a commit status on
// the built commit, and an issue when a job fails. It never deploys, never
// upgrades an instance, and never builds a pull request, so nothing a fork
// sends runs here. It uses only Node's own modules, since every job replaces
// the clone's node_modules.
//
//   node builder.js run     the loop the LaunchAgent keeps running
//   node builder.js once    one pass, then exit
//
// YOLO_BUILDER_HOME (default ~/Projects/yolo-builder) holds `repo/` (the
// clone), `state.json`, `Local.xcconfig` (copied into each Apple build),
// `logs/`, and this file.
import { spawn } from "node:child_process";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const DEFAULT_HOME = join(homedir(), "Projects/yolo-builder");
export const CONTEXT = "yolo-builder";
const MAIN_ISSUE = "Release builder: main";
const POLL_MS = 2 * 60_000;
const MINUTE = 60_000;
const APPLE_PATHS = ["clients/apple/"];
const TAG = /^v\d+\.\d+\.\d+$/;

export function homePaths(home = process.env.YOLO_BUILDER_HOME || DEFAULT_HOME) {
  return {
    home,
    repo: join(home, "repo"),
    state: join(home, "state.json"),
    xcconfig: join(home, "Local.xcconfig"),
    logs: join(home, "logs"),
    lock: join(home, "builder.lock"),
    script: join(home, "builder.js"),
  };
}

export function readState(paths) {
  try {
    return JSON.parse(readFileSync(paths.state, "utf8"));
  } catch {
    return { repository: null, main: null, apple: null, tags: {}, jobs: [] };
  }
}

export function writeState(paths, state) {
  const next = `${paths.state}.tmp`;
  writeFileSync(next, `${JSON.stringify(state, null, 2)}\n`);
  renameSync(next, paths.state);
}

// Runs a command without a shell; output goes to the job's log and is kept
// for the report.
function exec(command, args, { cwd, log, timeoutMs = 15 * MINUTE, env = process.env } = {}) {
  return new Promise((resolve) => {
    if (log) appendFileSync(log, `\n$ ${[command, ...args].join(" ")}\n`);
    let output = "";
    let child;
    try {
      child = spawn(command, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    } catch (error) {
      resolve({ code: null, output: error.message });
      return;
    }
    const timer = setTimeout(() => child.kill("SIGTERM"), timeoutMs);
    const take = (chunk) => {
      output += chunk;
      if (output.length > 4_000_000) output = output.slice(-2_000_000);
      if (log) appendFileSync(log, chunk);
    };
    child.stdout.on("data", take);
    child.stderr.on("data", take);
    child.once("error", (error) => {
      clearTimeout(timer);
      resolve({ code: null, output: `${output}${error.message}` });
    });
    child.once("close", (code, signal) => {
      clearTimeout(timer);
      resolve({ code: signal ? `${signal} after ${Math.round(timeoutMs / MINUTE)} minutes` : code, output });
    });
  });
}

const git = (paths, args, options = {}) => exec("git", args, { cwd: paths.repo, timeoutMs: 5 * MINUTE, ...options });

// The values a public report must not carry: the team id and key ids of the
// ignored Local.xcconfig, and this Mac's home folder.
function secrets(paths) {
  const values = [homedir()];
  try {
    for (const line of readFileSync(paths.xcconfig, "utf8").split("\n")) {
      const match = /^\s*(DEVELOPMENT_TEAM|ASC_KEY_ID|ASC_ISSUER_ID)\s*=\s*(\S+)/.exec(line);
      if (match) values.push(match[2]);
    }
  } catch {
    // No xcconfig yet.
  }
  return values.filter((value) => value && value.length > 3);
}

export function redact(text, values) {
  let out = text;
  for (const value of values) out = out.split(value).join("…");
  return out;
}

const tail = (text, lines = 40) => text.split("\n").filter((line) => line.trim()).slice(-lines).join("\n");

// One job: a commit (and a tag, for a release) built in the clone. Steps
// stop at the first failure; the result names it.
async function runJob(paths, state, job) {
  mkdirSync(paths.logs, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const log = join(paths.logs, `${stamp}-${job.tag ?? `main-${job.sha.slice(0, 8)}`}.log`);
  writeFileSync(log, `${job.tag ? `Release ${job.tag}` : "main"} at ${job.sha}\n`);
  const result = { ...job, started: new Date().toISOString(), log, builds: {}, failed: null };
  const fail = (step, output) => {
    result.failed = { step, output: tail(output) };
    return result;
  };
  await status(paths, state, job.sha, "pending", job.tag ? `Building ${job.tag}` : "Checking");

  let step = await git(paths, ["checkout", "--force", "--detach", job.sha], { log });
  if (step.code !== 0) return finish(paths, state, fail("checkout", step.output));
  step = await git(paths, ["clean", "-ffdx", "--quiet"], { log });
  if (step.code !== 0) return finish(paths, state, fail("clean", step.output));
  if (job.tag) {
    const version = JSON.parse(readFileSync(join(paths.repo, "package.json"), "utf8")).version;
    if (`v${version}` !== job.tag) return finish(paths, state, fail("version", `package.json says ${version}, the tag is ${job.tag}`));
  }
  step = await exec("npm", ["ci", "--no-audit", "--no-fund"], { cwd: paths.repo, log, timeoutMs: 20 * MINUTE });
  if (step.code !== 0) return finish(paths, state, fail("npm ci", step.output));
  if (job.tag) {
    step = await exec("npm", ["run", "--silent", "yolo", "--", "release", "check"], { cwd: paths.repo, log });
    if (step.code !== 0) return finish(paths, state, fail("release check", step.output));
  }
  step = await exec("npm", ["run", "check"], { cwd: paths.repo, log, timeoutMs: 20 * MINUTE });
  if (step.code !== 0) return finish(paths, state, fail("npm run check", step.output));

  if (job.apple) {
    if (!existsSync(paths.xcconfig)) return finish(paths, state, fail("Local.xcconfig", `No ${paths.xcconfig}: run npm run yolo -- builder install --xcconfig <path>`));
    copyFileSync(paths.xcconfig, join(paths.repo, "clients/apple/Local.xcconfig"));
    for (const platform of ["tvos", "ios"]) {
      await status(paths, state, job.sha, "pending", `Uploading the ${platform === "ios" ? "iOS" : "tvOS"} app`);
      step = await exec(join(paths.repo, "clients/apple/archive.sh"), [platform], { cwd: paths.repo, log, timeoutMs: 75 * MINUTE });
      const build = /Uploaded build (\S+?);/.exec(step.output)?.[1] ?? null;
      if (build) result.builds[platform] = { build, processed: step.code === 0 && /is processed/.test(step.output) };
      if (step.code !== 0) return finish(paths, state, fail(`archive.sh ${platform}`, step.output));
    }
  }

  if (job.tag) {
    const view = await exec("gh", ["release", "view", job.tag, "--repo", state.repository, "--json", "tagName"], { log, timeoutMs: MINUTE });
    if (view.code !== 0) {
      let notes = "";
      try {
        const { parseChangelog } = await import(pathToFileURL(join(paths.repo, "ops/lib/changelog.js")).href);
        notes = parseChangelog(readFileSync(join(paths.repo, "CHANGELOG.md"), "utf8")).find((entry) => `v${entry.version}` === job.tag)?.notes ?? "";
      } catch (error) {
        appendFileSync(log, `No notes from CHANGELOG.md: ${error.message}\n`);
      }
      step = await exec("gh", ["release", "create", job.tag, "--repo", state.repository, "--verify-tag", "--title", `Yolo ${job.tag.slice(1)}`, "--notes", notes || `Yolo ${job.tag.slice(1)}`], { log, timeoutMs: 2 * MINUTE });
      if (step.code !== 0) return finish(paths, state, fail("gh release create", step.output));
      result.release = "created";
    } else {
      result.release = "existed";
    }
  }
  return finish(paths, state, result);
}

function describe(result) {
  if (result.failed) return `Failed at ${result.failed.step}`;
  const builds = Object.entries(result.builds).map(([platform, { build, processed }]) => `${platform === "ios" ? "iOS" : "tvOS"} ${build}${processed ? "" : " (uploaded)"}`);
  const parts = ["npm run check passed"];
  if (builds.length) parts.push(`TestFlight ${builds.join(", ")}`);
  if (result.release === "created") parts.push("GitHub Release created");
  return parts.join("; ");
}

async function status(paths, state, sha, value, description) {
  await exec("gh", ["api", "--method", "POST", `repos/${state.repository}/statuses/${sha}`, "-f", `state=${value}`, "-f", `context=${CONTEXT}`, "-f", `description=${description.slice(0, 139)}`], { timeoutMs: MINUTE });
}

// Records the job, reports it, and opens an issue for a failure, with the
// log's tail redacted, since the repository is public.
async function finish(paths, state, result) {
  result.finished = new Date().toISOString();
  const description = describe(result);
  await status(paths, state, result.sha, result.failed ? "failure" : "success", description);
  const open = await openIssues(state);
  if (result.failed) {
    const ref = result.tag ?? `main ${result.sha.slice(0, 8)}`;
    const body = [
      `The release builder on the maintainer's Mac could not build ${ref} (${result.sha}): it failed at \`${result.failed.step}\`.`,
      "",
      "```",
      redact(result.failed.output, secrets(paths)).slice(-6000),
      "```",
      "",
      `The whole log stays on that Mac. ${result.tag ? `After a fix, a new tag builds by itself; to build ${result.tag} again, run \`npm run yolo -- builder retry ${result.tag}\` there.` : "The next commit on main builds by itself, and closes this issue when it passes."}`,
    ].join("\n");
    // One open issue for main at a time: a later failure comments on it.
    const existing = result.tag ? null : open.find((issue) => issue.title.startsWith(MAIN_ISSUE));
    const issue = existing
      ? await exec("gh", ["issue", "comment", String(existing.number), "--repo", state.repository, "--body", body], { timeoutMs: MINUTE })
      : await exec("gh", ["issue", "create", "--repo", state.repository, "--title", `${result.tag ? `Release builder: ${result.tag}` : MAIN_ISSUE} failed at ${result.failed.step}`, "--body", body], { timeoutMs: MINUTE });
    result.issue = issue.code === 0 ? issue.output.trim().split("\n").pop() : null;
  } else if (!result.tag) {
    for (const issue of open.filter((each) => each.title.startsWith(MAIN_ISSUE))) {
      await exec("gh", ["issue", "close", String(issue.number), "--repo", state.repository, "--comment", `main passes again at ${result.sha}: ${description}.`], { timeoutMs: MINUTE });
    }
  }
  appendFileSync(result.log, `\n${description}\n`);
  state.jobs = [...(state.jobs ?? []), { sha: result.sha, tag: result.tag ?? null, apple: Boolean(result.apple), started: result.started, finished: result.finished, failed: result.failed?.step ?? null, builds: result.builds, release: result.release ?? null, issue: result.issue ?? null, log: result.log }].slice(-50);
  return result;
}

async function openIssues(state) {
  const listed = await exec("gh", ["issue", "list", "--repo", state.repository, "--state", "open", "--search", "\"Release builder:\" in:title", "--json", "number,title"], { timeoutMs: MINUTE });
  try {
    return listed.code === 0 ? JSON.parse(listed.output) : [];
  } catch {
    return [];
  }
}

// The tags on origin that no job has built, oldest version first, each with
// the commit it points at; a tag off main is not built.
async function newTags(paths, state) {
  const listed = await git(paths, ["for-each-ref", "--format=%(refname:short) %(*objectname)%(objectname)", "refs/tags/v*"]);
  const tags = [];
  for (const line of listed.output.split("\n")) {
    const [tag, objects] = line.trim().split(" ");
    if (!TAG.test(tag ?? "") || state.tags[tag]) continue;
    const sha = objects.length > 40 ? objects.slice(0, 40) : objects;
    tags.push({ tag, sha });
  }
  const order = (tag) => tag.slice(1).split(".").map(Number);
  tags.sort((a, b) => {
    const [x, y] = [order(a.tag), order(b.tag)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
  const onMain = [];
  for (const entry of tags) {
    const ancestor = await git(paths, ["merge-base", "--is-ancestor", entry.sha, "origin/main"]);
    if (ancestor.code === 0) onMain.push(entry);
    else state.tags[entry.tag] = { sha: entry.sha, result: "skipped: not on main" };
  }
  return onMain;
}

async function touchesApple(paths, from, to) {
  if (!from) return true;
  const diff = await git(paths, ["diff", "--name-only", from, to, "--", ...APPLE_PATHS]);
  return diff.code !== 0 || diff.output.trim() !== "";
}

// One pass: every new tag, then main if it moved.
export async function pass(paths) {
  const state = readState(paths);
  if (!state.repository) throw new Error(`No repository in ${paths.state}: run npm run yolo -- builder install`);
  const fetched = await git(paths, ["fetch", "--prune", "--prune-tags", "--tags", "--force", "--quiet", "origin", "+refs/heads/main:refs/remotes/origin/main"]);
  if (fetched.code !== 0) throw new Error(`git fetch failed: ${tail(fetched.output, 5)}`);
  const results = [];
  for (const { tag, sha } of await newTags(paths, state)) {
    const result = await runJob(paths, state, { tag, sha, apple: true });
    state.tags[tag] = { sha, result: result.failed ? `failed at ${result.failed.step}` : "built" };
    if (!result.failed) state.apple = sha;
    writeState(paths, state);
    results.push(result);
  }
  const main = (await git(paths, ["rev-parse", "origin/main"])).output.trim();
  if (main && main !== state.main) {
    const built = Object.values(state.tags).some((entry) => entry.sha === main && entry.result === "built");
    if (!built) {
      const apple = await touchesApple(paths, state.apple, main);
      const result = await runJob(paths, state, { sha: main, apple });
      if (apple && !result.failed) state.apple = main;
      results.push(result);
    }
    state.main = main;
    writeState(paths, state);
  }
  // The clone is at main and main passed: its builder.js may replace this one.
  const last = results.at(-1);
  if (last && !last.tag && !last.failed) updateSelf(paths);
  return results;
}

// A builder.js newer on the clone's main than the running copy replaces it;
// the loop exits so launchd starts the new one.
function updateSelf(paths) {
  const fresh = join(paths.repo, "ops/builder/builder.js");
  if (!existsSync(fresh) || !existsSync(paths.script)) return false;
  if (readFileSync(fresh, "utf8") === readFileSync(paths.script, "utf8")) return false;
  copyFileSync(fresh, paths.script);
  return true;
}

// One builder at a time: the lock holds the pid of the one that runs.
export function lock(paths) {
  mkdirSync(paths.home, { recursive: true });
  try {
    const pid = Number(readFileSync(paths.lock, "utf8"));
    if (pid && pid !== process.pid) {
      try {
        process.kill(pid, 0);
        return false;
      } catch {
        // Its process is gone.
      }
    }
  } catch {
    // No lock.
  }
  writeFileSync(paths.lock, String(process.pid));
  return true;
}

export function unlock(paths) {
  try {
    if (Number(readFileSync(paths.lock, "utf8")) === process.pid) rmSync(paths.lock);
  } catch {
    // Already gone.
  }
}

async function main(mode) {
  const paths = homePaths();
  const running = fileURLToPath(import.meta.url);
  if (!["run", "once"].includes(mode)) {
    console.error("usage: node builder.js run|once");
    process.exit(64);
  }
  if (!lock(paths)) {
    console.error(`Another builder runs (${paths.lock}).`);
    process.exit(mode === "run" ? 0 : 75);
  }
  process.on("exit", () => unlock(paths));
  for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => process.exit(0));
  for (;;) {
    const before = existsSync(running) ? readFileSync(running, "utf8") : "";
    try {
      for (const result of await pass(paths)) console.log(`${new Date().toISOString()} ${result.tag ?? `main ${result.sha.slice(0, 8)}`}: ${describe(result)}`);
    } catch (error) {
      console.error(`${new Date().toISOString()} ${error.message}`);
    }
    if (mode === "once") return;
    if (existsSync(running) && readFileSync(running, "utf8") !== before) {
      console.log(`${new Date().toISOString()} builder.js changed; restarting`);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv[2]).then(() => process.exit(0));
}
