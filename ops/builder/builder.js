#!/usr/bin/env node
// The maintainer's release builder: a loop on one of the maintainer's own
// Macs that does what GitHub Actions would, without Actions, and puts each
// release live (Agent Note 2026-12-26-local-release-builder).
// `npm run yolo -- builder install` copies this file to the builder's home
// and runs it as a LaunchAgent.
//
// Every 15 seconds it asks origin for main and the release tags; when they
// moved it fetches and runs two lanes, each in its own worktree, so the
// Apple apps never hold up the web:
//
//   - the web lane, one job at a time, tags first:
//       a new `vX.Y.Z` tag on main: `release check`, `npm run check` (unless
//       the same commit already passed), the upgrade of the maintainer's
//       instance when live upgrades are on, rolled back if it fails, and the
//       GitHub Release;
//       a new commit on main: `npm run check`;
//   - the Apple lane: both apps uploaded for TestFlight from the newest
//     commit that passed, when clients/apple/ changed since the last upload.
//
// It reports on GitHub, where every collaborator sees it: a commit status
// per lane (`yolo-builder`, `yolo-builder/apple`) with each step's time,
// and an issue when a job fails. It never builds a pull request, so nothing
// a fork sends runs here, and it stops before an upgrade whose rollback
// would need the old database. It uses only Node's own modules, since every
// job may replace the worktrees' node_modules.
//
//   node builder.js run     the loop the LaunchAgent keeps running
//   node builder.js once    one pass of both lanes, then exit
//
// YOLO_BUILDER_HOME (default ~/Projects/yolo-builder) holds `repo/` (the
// clone, the web lane's worktree), `apple/` (the Apple lane's worktree),
// `state.json`, `Local.xcconfig`, `logs/`, and this file.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const DEFAULT_HOME = join(homedir(), "Projects/yolo-builder");
export const CONTEXT = "yolo-builder";
export const APPLE_CONTEXT = "yolo-builder/apple";
const MAIN_ISSUE = "Release builder: main";
const APPLE_ISSUE = "Release builder: Apple apps";
const POLL_MS = 15_000;
const MINUTE = 60_000;
const APPLE_PATHS = ["clients/apple/"];
const TAG = /^v\d+\.\d+\.\d+$/;

export function homePaths(home = process.env.YOLO_BUILDER_HOME || DEFAULT_HOME) {
  return {
    home,
    repo: join(home, "repo"),
    apple: join(home, "apple"),
    state: join(home, "state.json"),
    xcconfig: join(home, "Local.xcconfig"),
    logs: join(home, "logs"),
    lock: join(home, "builder.lock"),
    script: join(home, "builder.js"),
  };
}

export function readState(paths) {
  try {
    return { live: { root: null, enabled: false }, passed: [], locks: {}, ...JSON.parse(readFileSync(paths.state, "utf8")) };
  } catch {
    return { repository: null, main: null, apple: null, tags: {}, jobs: [], live: { root: null, enabled: false }, passed: [], locks: {} };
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

const git = (cwd, args, options = {}) => exec("git", args, { cwd, timeoutMs: 5 * MINUTE, ...options });

// The last JSON object a `yolo --json` command printed.
function jsonResult(output) {
  const start = output.lastIndexOf("\n{");
  try {
    return JSON.parse(start >= 0 ? output.slice(start + 1) : output);
  } catch {
    return null;
  }
}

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
export const seconds = (ms) => (ms < 60_000 ? `${Math.round(ms / 1000)}s` : `${Math.floor(ms / 60_000)}m${String(Math.round((ms % 60_000) / 1000)).padStart(2, "0")}s`);

// A job's record: its steps, each with its time, stopping at the first
// failure.
function newJob(paths, job, lane) {
  mkdirSync(paths.logs, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const name = lane === "apple" ? `apple-${job.sha.slice(0, 8)}` : job.tag ?? `main-${job.sha.slice(0, 8)}`;
  const log = join(paths.logs, `${stamp}-${name}.log`);
  writeFileSync(log, `${lane === "apple" ? "Apple apps" : job.tag ? `Release ${job.tag}` : "main"} at ${job.sha}\n`);
  const result = { ...job, lane, started: new Date().toISOString(), startedAt: Date.now(), log, steps: [], builds: {}, failed: null, notes: [] };
  result.step = async (name, work) => {
    const begun = Date.now();
    appendFileSync(log, `\n== ${name}\n`);
    const outcome = await work();
    result.steps.push({ name, ms: Date.now() - begun, ok: outcome.ok !== false });
    if (outcome.ok === false) result.failed = { step: name, output: tail(outcome.output ?? "") };
    return outcome.ok !== false;
  };
  return result;
}

// The worktree at `sha`, its untracked build output gone but node_modules
// and the pinned tools kept; `npm ci` only when the lockfile changed since
// this worktree's last install.
async function prepare(state, dir, sha, result) {
  if (!(await result.step("checkout", async () => {
    const out = await git(dir, ["checkout", "--force", "--quiet", "--detach", sha], { log: result.log });
    if (out.code !== 0) return { ok: false, output: out.output };
    const clean = await git(dir, ["clean", "-ffdx", "--quiet", "-e", "node_modules", "-e", ".tools"], { log: result.log });
    return { ok: clean.code === 0, output: clean.output };
  }))) return false;
  const lock = createHash("sha256").update(readFileSync(join(dir, "package-lock.json"))).digest("hex");
  if (state.locks[dir] === lock && existsSync(join(dir, "node_modules"))) return true;
  return result.step("npm ci", async () => {
    const out = await exec("npm", ["ci", "--no-audit", "--no-fund"], { cwd: dir, log: result.log, timeoutMs: 20 * MINUTE });
    if (out.code === 0) state.locks[dir] = lock;
    else delete state.locks[dir];
    return { ok: out.code === 0, output: out.output };
  });
}

const run = (dir, args, result, timeoutMs) => async () => {
  const out = await exec(args[0], args.slice(1), { cwd: dir, log: result.log, timeoutMs });
  return { ok: out.code === 0, output: out.output };
};

// The maintainer's instance moved to `tag` with its own `yolo upgrade`: the
// plan first, which stops for an upgrade whose rollback restores the
// database or that needs a person; then the upgrade, and a rollback if it
// fails.
async function upgradeLive(state, result) {
  const root = state.live.root;
  const yolo = (args, timeoutMs = 30 * MINUTE) => exec(process.execPath, [join(root, "ops/yolo.js"), ...args, "--json"], { cwd: root, log: result.log, timeoutMs });
  let plan = null;
  if (!(await result.step("upgrade plan", async () => {
    const out = await yolo(["upgrade", "--to", result.tag], 10 * MINUTE);
    plan = jsonResult(out.output);
    if (plan?.status === "ok" && /Already at/.test(plan.summary ?? "")) return { ok: true };
    // Someone already moved the instance past this tag.
    if (/is older than this checkout/.test(plan?.summary ?? "")) {
      plan = { status: "ok" };
      return { ok: true };
    }
    if (plan?.status !== "needs_approval") return { ok: false, output: `${plan?.summary ?? "upgrade printed no plan"}\n${tail(out.output, 20)}` };
    if (plan.upgrade?.rollback === "restore") return { ok: false, output: `${result.tag}'s CHANGELOG says a rollback must restore D1, so the builder leaves this upgrade to a person: npm run yolo -- upgrade --to ${result.tag}` };
    return { ok: true };
  }))) return false;
  if (plan?.status === "ok") {
    result.live = `instance already on ${result.tag} or later`;
    return true;
  }
  for (const action of plan.upgrade?.humanActions ?? []) result.notes.push(`After the upgrade, a person: ${typeof action === "string" ? action : JSON.stringify(action)}`);
  let upgraded = null;
  const ok = await result.step("upgrade", async () => {
    const out = await yolo(["upgrade", "--to", result.tag, "--approve"]);
    upgraded = jsonResult(out.output);
    return { ok: upgraded?.status === "ok" || upgraded?.status === "needs_human", output: `${upgraded?.summary ?? "upgrade printed no result"}\n${tail(out.output, 30)}` };
  });
  if (ok) {
    result.live = `live on ${result.tag}`;
    return true;
  }
  // The upgrade recorded itself once it began changing things; the rollback
  // returns the Worker, the checkout, and the node to the release before.
  const failed = result.failed;
  await result.step("rollback", run(root, [process.execPath, join(root, "ops/yolo.js"), "rollback", "--approve", "--json"], result, 30 * MINUTE));
  result.live = result.failed === failed ? "rolled back" : "rollback failed";
  result.failed = { step: failed.step, output: `${failed.output}\n\nRollback: ${result.live}` };
  return false;
}

async function releaseNotes(dir, tag) {
  try {
    const { parseChangelog } = await import(pathToFileURL(join(dir, "ops/lib/changelog.js")).href);
    return parseChangelog(readFileSync(join(dir, "CHANGELOG.md"), "utf8")).find((entry) => `v${entry.version}` === tag)?.notes ?? "";
  } catch {
    return "";
  }
}

// The web lane's job for a tag or a main commit.
async function webJob(paths, state, job) {
  const result = newJob(paths, job, "web");
  const dir = paths.repo;
  await status(state, job.sha, CONTEXT, "pending", job.tag ? `Releasing ${job.tag}` : "Checking");
  const done = () => finish(paths, state, result);
  if (!(await prepare(state, dir, job.sha, result))) return done();
  if (job.tag) {
    if (!(await result.step("version", async () => {
      const version = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).version;
      return { ok: `v${version}` === job.tag, output: `package.json says ${version}, the tag is ${job.tag}` };
    }))) return done();
    if (!(await result.step("release check", run(dir, ["npm", "run", "--silent", "yolo", "--", "release", "check"], result)))) return done();
  }
  if (state.passed.includes(job.sha)) {
    result.notes.push("npm run check already passed on this commit");
  } else {
    if (!(await result.step("npm run check", run(dir, ["npm", "run", "check"], result, 20 * MINUTE)))) return done();
    state.passed = [...state.passed.filter((sha) => sha !== job.sha), job.sha].slice(-20);
  }
  state.good = job.sha;
  if (job.tag && state.live.enabled && state.live.root) {
    if (!(await upgradeLive(state, result))) return done();
  }
  if (job.tag) {
    await result.step("GitHub Release", async () => {
      const view = await exec("gh", ["release", "view", job.tag, "--repo", state.repository, "--json", "tagName"], { log: result.log, timeoutMs: MINUTE });
      if (view.code === 0) return { ok: true };
      const notes = (await releaseNotes(dir, job.tag)) || `Yolo ${job.tag.slice(1)}`;
      const out = await exec("gh", ["release", "create", job.tag, "--repo", state.repository, "--verify-tag", "--title", `Yolo ${job.tag.slice(1)}`, "--notes", notes], { log: result.log, timeoutMs: 2 * MINUTE });
      if (out.code === 0) result.release = "created";
      return { ok: out.code === 0, output: out.output };
    });
  }
  return done();
}

// The Apple lane's job: both apps from `sha`, in the Apple worktree.
async function appleJob(paths, state, sha) {
  const result = newJob(paths, { sha, tag: null }, "apple");
  const dir = paths.apple;
  await status(state, sha, APPLE_CONTEXT, "pending", "Uploading the Apple apps for TestFlight");
  const done = () => finish(paths, state, result);
  if (!(await result.step("checkout", async () => {
    const out = await git(dir, ["checkout", "--force", "--quiet", "--detach", sha], { log: result.log });
    if (out.code !== 0) return { ok: false, output: out.output };
    const clean = await git(dir, ["clean", "-ffdx", "--quiet", "--", "clients/apple"], { log: result.log });
    return { ok: clean.code === 0 && existsSync(paths.xcconfig), output: existsSync(paths.xcconfig) ? clean.output : `No ${paths.xcconfig}: run npm run yolo -- builder install --xcconfig <path>` };
  }))) return done();
  copyFileSync(paths.xcconfig, join(dir, "clients/apple/Local.xcconfig"));
  for (const platform of ["tvos", "ios"]) {
    const ok = await result.step(`archive.sh ${platform}`, async () => {
      const out = await exec(join(dir, "clients/apple/archive.sh"), [platform], { cwd: dir, log: result.log, timeoutMs: 75 * MINUTE });
      const build = /Uploaded build (\S+?);/.exec(out.output)?.[1] ?? null;
      if (build) result.builds[platform] = { build, processed: out.code === 0 && /is processed/.test(out.output) };
      return { ok: out.code === 0, output: out.output };
    });
    if (!ok) return done();
  }
  return done();
}

export function describe(result) {
  const steps = result.steps.filter((step) => step.ms >= 1000).map((step) => `${step.name} ${seconds(step.ms)}`).join(", ");
  const total = seconds((result.finishedAt ?? Date.now()) - result.startedAt);
  if (result.failed) return `Failed at ${result.failed.step} after ${total}${steps ? ` (${steps})` : ""}`;
  const parts = [];
  const builds = Object.entries(result.builds).map(([platform, { build, processed }]) => `${platform === "ios" ? "iOS" : "tvOS"} ${build}${processed ? "" : " uploaded"}`);
  if (result.lane === "apple") parts.push(`TestFlight ${builds.join(", ")}`);
  else if (result.live) parts.push(result.live);
  else parts.push("Checks passed");
  parts.push(`in ${total}${steps ? ` (${steps})` : ""}`);
  return parts.join(" ");
}

async function status(state, sha, context, value, description) {
  await exec("gh", ["api", "--method", "POST", `repos/${state.repository}/statuses/${sha}`, "-f", `state=${value}`, "-f", `context=${context}`, "-f", `description=${description.slice(0, 139)}`], { timeoutMs: MINUTE });
}

// Records the job, reports it, and opens an issue for a failure, with the
// log's tail redacted, since the repository is public. Main and the Apple
// lane keep one open issue each, which later failures comment on and the
// next pass closes.
async function finish(paths, state, result) {
  result.finished = new Date().toISOString();
  result.finishedAt = Date.now();
  const description = describe(result);
  await status(state, result.sha, result.lane === "apple" ? APPLE_CONTEXT : CONTEXT, result.failed ? "failure" : "success", description);
  const prefix = result.lane === "apple" ? APPLE_ISSUE : result.tag ? null : MAIN_ISSUE;
  const open = await openIssues(state);
  if (result.failed) {
    const ref = result.lane === "apple" ? `the Apple apps at ${result.sha.slice(0, 8)}` : result.tag ?? `main ${result.sha.slice(0, 8)}`;
    const body = [
      `The release builder on the maintainer's Mac could not build ${ref} (${result.sha}): it failed at \`${result.failed.step}\`.`,
      "",
      "```",
      redact(result.failed.output, secrets(paths)).slice(-6000),
      "```",
      "",
      ...result.notes.map((note) => `- ${note}`),
      `The whole log stays on that Mac. ${result.tag ? `After a fix, a new tag builds by itself; to build ${result.tag} again, run \`npm run yolo -- builder retry ${result.tag}\` there.` : "The next commit builds by itself, and closes this issue when it passes."}`,
    ].join("\n");
    const existing = prefix ? open.find((issue) => issue.title.startsWith(prefix)) : null;
    const issue = existing
      ? await exec("gh", ["issue", "comment", String(existing.number), "--repo", state.repository, "--body", body], { timeoutMs: MINUTE })
      : await exec("gh", ["issue", "create", "--repo", state.repository, "--title", `${prefix ?? `Release builder: ${result.tag}`} failed at ${result.failed.step}`, "--body", body], { timeoutMs: MINUTE });
    result.issue = issue.code === 0 ? issue.output.trim().split("\n").pop() : null;
  } else {
    for (const issue of open.filter((each) => (prefix ? each.title.startsWith(prefix) : false) || (result.lane === "web" && each.title.startsWith(MAIN_ISSUE)))) {
      await exec("gh", ["issue", "close", String(issue.number), "--repo", state.repository, "--comment", `Passes again at ${result.sha}: ${description}.`], { timeoutMs: MINUTE });
    }
  }
  appendFileSync(result.log, `\n${description}\n`);
  state.jobs = [...(state.jobs ?? []), {
    lane: result.lane, sha: result.sha, tag: result.tag ?? null, started: result.started, finished: result.finished,
    ms: result.finishedAt - result.startedAt, steps: result.steps, failed: result.failed?.step ?? null, builds: result.builds,
    live: result.live ?? null, release: result.release ?? null, issue: result.issue ?? null, log: result.log,
  }].slice(-50);
  writeState(paths, state);
  console.log(`${result.finished} ${result.lane === "apple" ? "apple" : result.tag ?? "main"} ${result.sha.slice(0, 8)}: ${description}`);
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
  const listed = await git(paths.repo, ["for-each-ref", "--format=%(refname:short) %(*objectname)%(objectname)", "refs/tags/v*"]);
  const tags = [];
  for (const line of listed.output.split("\n")) {
    const [tag, objects] = line.trim().split(" ");
    if (!TAG.test(tag ?? "") || state.tags[tag]) continue;
    tags.push({ tag, sha: objects.slice(0, 40) });
  }
  const order = (tag) => tag.slice(1).split(".").map(Number);
  tags.sort((a, b) => {
    const [x, y] = [order(a.tag), order(b.tag)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
  const onMain = [];
  for (const entry of tags) {
    const ancestor = await git(paths.repo, ["merge-base", "--is-ancestor", entry.sha, "origin/main"]);
    if (ancestor.code === 0) onMain.push(entry);
    else state.tags[entry.tag] = { sha: entry.sha, result: "skipped: not on main" };
  }
  return onMain;
}

async function touchesApple(paths, from, to) {
  if (!from) return true;
  const diff = await git(paths.repo, ["diff", "--name-only", from, to, "--", ...APPLE_PATHS]);
  return diff.code !== 0 || diff.output.trim() !== "";
}

// What origin's main and release tags point at, cheaply: one ls-remote.
async function remoteRefs(paths) {
  const out = await git(paths.repo, ["ls-remote", "origin", "refs/heads/main", "refs/tags/v*"], { timeoutMs: MINUTE });
  return out.code === 0 ? out.output.trim() : null;
}

async function fetch(paths) {
  const fetched = await git(paths.repo, ["fetch", "--prune", "--prune-tags", "--tags", "--force", "--quiet", "origin", "+refs/heads/main:refs/remotes/origin/main"]);
  if (fetched.code !== 0) throw new Error(`git fetch failed: ${tail(fetched.output, 5)}`);
}

// The web lane: every new tag, then main if it moved. A main commit a tag
// job already checked is not checked again.
export async function webPass(paths, state) {
  const results = [];
  for (const { tag, sha } of await newTags(paths, state)) {
    const result = await webJob(paths, state, { tag, sha });
    state.tags[tag] = { sha, result: result.failed ? `failed at ${result.failed.step}` : "built" };
    writeState(paths, state);
    results.push(result);
  }
  const main = (await git(paths.repo, ["rev-parse", "origin/main"])).output.trim();
  if (main && main !== state.main) {
    if (!state.passed.includes(main)) results.push(await webJob(paths, state, { sha: main }));
    else state.good = main;
    state.main = main;
    writeState(paths, state);
  }
  return results;
}

// The Apple lane: one upload from the newest commit that passed, when the
// Apple apps changed since the last upload.
export async function applePass(paths, state) {
  const target = state.good;
  if (!target || target === state.apple || target === state.appleTried) return null;
  if (!(await touchesApple(paths, state.apple, target))) return null;
  if (!existsSync(join(paths.apple, ".git"))) {
    const added = await git(paths.repo, ["worktree", "add", "--force", "--detach", paths.apple, target]);
    if (added.code !== 0) throw new Error(`git worktree add failed: ${tail(added.output, 5)}`);
  }
  state.appleTried = target;
  const result = await appleJob(paths, state, target);
  if (!result.failed) state.apple = target;
  writeState(paths, state);
  return result;
}

// A builder.js newer on main than the running copy replaces it, once a web
// job passed with the clone at main; the loop then exits so launchd starts
// the new one.
function updateSelf(paths, state) {
  if (state.good !== state.main) return false;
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

// One state object for both lanes; `builder retry` and `builder live`
// write to the file while the loop runs, so each pass reads back what they
// changed.
function merge(paths, state) {
  const disk = readState(paths);
  state.live = disk.live;
  for (const tag of Object.keys(state.tags)) if (!disk.tags[tag]) delete state.tags[tag];
  if (disk.main === null) state.main = null;
  if (disk.apple === null) state.apple = null;
  if (disk.appleTried === null) state.appleTried = null;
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
  const state = readState(paths);
  if (!state.repository) {
    console.error(`No repository in ${paths.state}: run npm run yolo -- builder install`);
    process.exit(1);
  }
  const before = readFileSync(running, "utf8");
  let seen = null;
  let apple = null;
  const kickApple = () => {
    if (apple) return;
    apple = applePass(paths, state)
      .catch((error) => console.error(`${new Date().toISOString()} apple: ${error.message}`))
      .finally(() => {
        apple = null;
      });
  };
  for (;;) {
    try {
      merge(paths, state);
      // Fetch only when origin moved; the pass itself is cheap and also
      // picks up what `builder retry` cleared.
      const refs = await remoteRefs(paths);
      if (refs !== null && (refs !== seen || mode === "once")) {
        await fetch(paths);
        seen = refs;
      }
      await webPass(paths, state);
      kickApple();
      if (mode === "once") {
        await apple;
        return;
      }
    } catch (error) {
      console.error(`${new Date().toISOString()} ${error.message}`);
    }
    if (updateSelf(paths, state) || readFileSync(running, "utf8") !== before) {
      await apple;
      console.log(`${new Date().toISOString()} builder.js changed; restarting`);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv[2]).then(() => process.exit(0));
}
