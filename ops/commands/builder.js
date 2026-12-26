import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { homePaths, readState, seconds, writeState } from "../builder/builder.js";
import { overall } from "../lib/output.js";
import { run as exec } from "../lib/run.js";
import { installService, manager, nodeBinary, servicePath, serviceStatus, uninstallService } from "../lib/service.js";

// The maintainer's release builder on one of their own Macs, in place of
// GitHub Actions (Agent Note 2026-12-26-local-release-builder): a
// LaunchAgent that checks every new commit on main, uploads the Apple apps
// for TestFlight when they changed, and builds, publishes, and, with live
// upgrades on, puts live every new release tag.

export const summary = "Maintainers: the release builder on this Mac, which checks main, uploads the Apple apps for TestFlight, and publishes release tags and puts them live";
export const usage = "builder install|status|once|retry <vX.Y.Z|main>|live on|off|uninstall [--home <dir>] [--xcconfig <path>] [--live <deploy checkout>] [--apple]";
export const options = {
  home: { type: "string" },
  xcconfig: { type: "string" },
  live: { type: "string" },
  apple: { type: "boolean" },
};

export const LABEL = "app.useyolo.builder";

function spec(paths) {
  return {
    role: "builder",
    label: LABEL,
    description: "Yolo release builder",
    program: [nodeBinary(), paths.script, "run"],
    workingDirectory: paths.home,
    environment: { HOME: process.env.HOME, PATH: servicePath(), YOLO_BUILDER_HOME: paths.home },
    log: join(paths.logs, "builder.log"),
  };
}

async function repository(root) {
  const view = await exec("gh", ["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"], { cwd: root, timeoutMs: 60_000 });
  return view.code === 0 ? view.stdout.trim() : null;
}

// Clones the repository into the builder's home, copies builder.js and the
// signing settings there, marks what exists now as built, and starts the
// LaunchAgent. Run again, it updates builder.js and the xcconfig and keeps
// the state.
async function install({ values, p, paths }) {
  const steps = [];
  if (manager() !== "launchd") return { command: "builder install", status: "failed", summary: "The release builder runs on macOS, where Xcode builds the Apple apps" };
  const gh = await exec("gh", ["auth", "status"], { timeoutMs: 30_000 });
  if (gh.code !== 0) return { command: "builder install", status: "needs_human", summary: "gh is not signed in to GitHub", next: ["gh auth login"] };
  const name = await repository(p.root);
  if (!name) return { command: "builder install", status: "failed", summary: "gh cannot tell this checkout's GitHub repository" };
  mkdirSync(paths.logs, { recursive: true });
  if (!existsSync(join(paths.repo, ".git"))) {
    const url = (await exec("git", ["remote", "get-url", "origin"], { cwd: p.root, timeoutMs: 30_000 })).stdout.trim();
    const clone = await exec("git", ["clone", "--quiet", url, paths.repo], { timeoutMs: 15 * 60_000 });
    if (clone.code !== 0) return { command: "builder install", status: "failed", summary: `git clone failed: ${clone.stderr.trim()}` };
    steps.push({ id: "clone", status: "done", message: `Cloned ${name} into ${paths.repo}` });
  } else {
    steps.push({ id: "clone", status: "unchanged", message: `${paths.repo} exists` });
  }
  copyFileSync(join(p.root, "ops/builder/builder.js"), paths.script);
  steps.push({ id: "script", status: "done", message: `Copied builder.js to ${paths.script}` });

  const xcconfig = values.xcconfig ? resolve(values.xcconfig) : join(p.root, "clients/apple/Local.xcconfig");
  if (existsSync(xcconfig)) {
    copyFileSync(xcconfig, paths.xcconfig);
    steps.push({ id: "xcconfig", status: "done", message: `Copied ${xcconfig} to ${paths.xcconfig}` });
  } else if (existsSync(paths.xcconfig)) {
    steps.push({ id: "xcconfig", status: "unchanged", message: `${paths.xcconfig} exists` });
  } else {
    steps.push({ id: "xcconfig", status: "warn", message: "No Local.xcconfig: jobs check main but cannot build the Apple apps", fix: "npm run yolo -- builder install --xcconfig <path to Local.xcconfig>" });
  }

  const state = readState(paths);
  if (!state.repository) {
    const fetched = await exec("git", ["fetch", "--quiet", "--tags", "--force", "origin"], { cwd: paths.repo, timeoutMs: 5 * 60_000 });
    if (fetched.code !== 0) return { command: "builder install", status: "failed", summary: `git fetch failed: ${fetched.stderr.trim()}`, steps };
    const main = (await exec("git", ["rev-parse", "origin/main"], { cwd: paths.repo, timeoutMs: 30_000 })).stdout.trim();
    const tags = (await exec("git", ["tag", "-l", "v*"], { cwd: paths.repo, timeoutMs: 30_000 })).stdout.split("\n").filter(Boolean);
    state.repository = name;
    state.main = null;
    state.apple = main;
    state.tags = Object.fromEntries(tags.map((tag) => [tag, { result: "before the builder" }]));
    writeState(paths, state);
    steps.push({ id: "state", status: "done", message: `Counted ${tags.length} existing tags as built; the first pass checks main at ${main.slice(0, 8)}, and the Apple apps upload once a commit touches clients/apple/` });
  } else {
    steps.push({ id: "state", status: "unchanged", message: `Keeps ${paths.state}` });
  }
  const fresh = readState(paths);
  const live = values.live ? resolve(values.live) : fresh.live.root ?? (existsSync(join(homedir(), "Projects/yolo/yolo.instance.json")) ? join(homedir(), "Projects/yolo") : null);
  if (live && live !== fresh.live.root) {
    fresh.live = { root: live, enabled: fresh.live.enabled };
    writeState(paths, fresh);
  }
  steps.push({ id: "live", status: "info", message: live ? `Release tags upgrade ${live}: ${fresh.live.enabled ? "on" : "off until npm run yolo -- builder live on"}` : "No deploy checkout for live upgrades; give one with --live <path>" });
  steps.push(await installService(spec(paths), { restart: true }));
  return { command: "builder install", status: overall(steps), summary: `The release builder runs from ${paths.home}`, steps, next: ["npm run yolo -- builder status"] };
}

async function status({ paths }) {
  const state = readState(paths);
  const service = await serviceStatus(LABEL);
  const checks = [
    { id: "service", status: service.running ? "ok" : "fail", message: `${LABEL}: ${service.detail}`, fix: "npm run yolo -- builder install" },
    { id: "repository", status: state.repository ? "ok" : "fail", message: state.repository ? `Builds ${state.repository} in ${paths.repo}` : "Not installed", fix: "npm run yolo -- builder install" },
    { id: "main", status: "info", message: `main built at ${state.main?.slice(0, 8) ?? "nothing yet"}; Apple apps last uploaded from ${state.apple?.slice(0, 8) ?? "nothing yet"}` },
    { id: "live", status: "info", message: state.live?.root ? `Live upgrades ${state.live.enabled ? "on" : "off"} for ${state.live.root}` : "No deploy checkout for live upgrades" },
    ...(state.jobs ?? []).slice(-8).map((job, index) => ({
      id: `job-${index}`,
      status: job.failed ? "warn" : "ok",
      message: `${job.finished} ${job.lane === "apple" ? "Apple" : job.tag ?? "main"} ${job.sha.slice(0, 8)}: ${job.failed ? `failed at ${job.failed}` : job.live ?? "passed"}${job.ms ? ` in ${seconds(job.ms)}` : ""}${job.steps?.length ? ` (${job.steps.map((step) => `${step.name} ${seconds(step.ms)}`).join(", ")})` : ""}${Object.keys(job.builds ?? {}).length ? `, TestFlight ${Object.entries(job.builds).map(([platform, { build }]) => `${platform} ${build}`).join(", ")}` : ""}`,
    })),
  ];
  return { command: "builder status", status: overall(checks), summary: "Release builder", checks };
}

// Builds a tag again, or main with --apple uploading the Apple apps, at the
// next pass.
async function retry({ positionals, values, paths }) {
  const ref = positionals[1];
  const state = readState(paths);
  if (ref === "main") {
    state.main = null;
    state.passed = (state.passed ?? []).filter((sha) => sha !== state.good);
    if (values.apple) {
      state.apple = null;
      state.appleTried = null;
    }
  } else if (ref && state.tags?.[ref]) {
    delete state.tags[ref];
  } else {
    return { command: "builder retry", status: "failed", summary: `Give main or a tag the builder knows: ${Object.keys(state.tags ?? {}).slice(-3).join(", ")}` };
  }
  writeState(paths, state);
  return { command: "builder retry", status: "ok", summary: `The next pass builds ${ref}${ref === "main" && values.apple ? " and uploads the Apple apps" : ""}; it starts within two minutes, or now with npm run yolo -- builder once` };
}

async function once({ paths }) {
  const result = await exec(nodeBinary(), [paths.script, "once"], { env: { ...process.env, YOLO_BUILDER_HOME: paths.home }, timeoutMs: 4 * 60 * 60_000, onOutput: (text) => process.stderr.write(text) });
  if (result.code === 75) return { command: "builder once", status: "failed", summary: "The builder's service is in the middle of a pass; see npm run yolo -- builder status" };
  return { command: "builder once", status: result.code === 0 ? "ok" : "failed", summary: "One pass done", next: ["npm run yolo -- builder status"] };
}

export async function run({ values, positionals, p }) {
  const paths = homePaths(values.home ? resolve(values.home) : undefined);
  const action = positionals[0] ?? "status";
  if (action === "install") return install({ values, p, paths });
  if (action === "status") return status({ paths });
  if (action === "retry") return retry({ positionals, values, paths });
  if (action === "once") return once({ paths });
  if (action === "live") {
    const state = readState(paths);
    const value = positionals[1];
    if (!["on", "off"].includes(value)) return { command: "builder live", status: "failed", summary: "Use builder live on or builder live off" };
    if (value === "on" && !state.live.root) return { command: "builder live", status: "failed", summary: "No deploy checkout: npm run yolo -- builder install --live <path>" };
    state.live.enabled = value === "on";
    writeState(paths, state);
    return { command: "builder live", status: "ok", summary: value === "on" ? `Each new release tag that passes now upgrades ${state.live.root}, and rolls it back if the upgrade fails` : "Release tags no longer upgrade the instance" };
  }
  if (action === "uninstall") {
    const step = await uninstallService(spec(paths));
    return { command: "builder uninstall", status: overall([step]), summary: `Stopped the release builder; ${paths.home} stays`, steps: [step] };
  }
  return { command: "builder", status: "failed", summary: `Usage: npm run yolo -- ${usage}` };
}
