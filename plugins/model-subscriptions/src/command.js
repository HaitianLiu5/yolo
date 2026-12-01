import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { childEnv, findCommand, usualPlaces } from "@useyolo/plugin-api/node";

// Running the owner's agent CLIs, codex and claude, as the borrowed sources do
// (Agent Note 2026-10-25-models-for-plugins).

// Where installers put the CLIs; Claude Code's own also under ~/.claude/local.
export const findCli = (command, { env = process.env } = {}) => findCommand(command, {
  env,
  elsewhere: [...usualPlaces(command, env.HOME || homedir()), ...(command === "claude" ? [join(env.HOME || homedir(), ".claude/local/claude")] : [])],
});

// The child's environment: the node's, without Yolo's secrets. The CLIs sign
// in with their own logins; an explicit CLAUDE_CODE_OAUTH_TOKEN is that
// login, a subscription's token, so it stays, as for Ask. CODEX_API_KEY does
// not: it would bill the owner's API account for every call other plugins
// make, where this plugin borrows the subscription Codex signed in with. The
// Codex agent plugin keeps it: there it is the login the owner gave the agent.
export const cliEnv = (env = process.env) => childEnv(env, { keep: ["CLAUDE_CODE_OAUTH_TOKEN"] });

const MAX_OUTPUT = 4 * 1024 * 1024;

/**
 * Runs `command` with `args`, writes `input` to its stdin and closes it (a
 * CLI waiting on an open stdin never ends), and resolves with its exit code
 * and output. `signal` kills it.
 */
export function runCommand(command, args, { input = "", env = process.env, cwd, signal } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, cwd, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const kill = () => child.kill("SIGKILL");
    signal?.addEventListener("abort", kill, { once: true });
    child.stdout.setEncoding("utf8").on("data", (chunk) => { if (stdout.length < MAX_OUTPUT) stdout += chunk; });
    child.stderr.setEncoding("utf8").on("data", (chunk) => { if (stderr.length < MAX_OUTPUT) stderr += chunk; });
    child.on("error", (error) => {
      signal?.removeEventListener("abort", kill);
      reject(error);
    });
    child.on("close", (code) => {
      signal?.removeEventListener("abort", kill);
      if (signal?.aborted) reject(signal.reason);
      else resolve({ code, stdout, stderr });
    });
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}
