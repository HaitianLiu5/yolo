import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { agentInstructions } from "@useyolo/plugin-api";
import { childEnv } from "@useyolo/plugin-api/node";

// How the plugin runs the owner's Codex CLI: what it passes, what the child
// process inherits, and how its JSONL events become Yolo's agent events
// (Agent Note 2026-10-18-agent-from-the-screen).

// Yolo's tools that delete things: a screen in a moving car is not where the
// owner removes devices or clears a queue, so the agent never gets them.
export const DESTRUCTIVE_TOOLS = Object.freeze(["remove_device", "queue_remove", "queue_clear", "playlist_delete"]);
// Codex features that run commands, edit files, drive a browser or the
// computer, or reach the owner's other apps and plugins. Without them the
// agent has Yolo's tools and web search, and nothing else.
export const DISABLED_FEATURES = Object.freeze([
  "shell_tool", "unified_exec", "code_mode_host", "apps", "plugins", "browser_use", "computer_use",
  "in_app_browser", "image_generation", "memories", "multi_agent", "goals", "tool_suggest",
]);

// The child's environment: the node's, without Yolo's secrets. Codex signs
// in with its own login under CODEX_HOME; an explicit CODEX_API_KEY is that
// login, so it stays.
export const agentEnv = (env = process.env) => childEnv(env, { keep: ["CODEX_API_KEY"] });

// A server name Codex can take in a dotted config path.
export const SERVER_NAME = /^[A-Za-z0-9_-]{1,64}$/;

// One TOML string value: a basic "…" string with its escapes, or a literal
// '…' one.
function tomlString(raw) {
  const value = raw.trim();
  if (value.startsWith("'")) {
    const end = value.indexOf("'", 1);
    return end > 0 ? value.slice(1, end) : null;
  }
  if (!value.startsWith('"')) return null;
  const match = /^"((?:[^"\\]|\\.)*)"/.exec(value);
  if (!match) return null;
  try {
    return JSON.parse(`"${match[1]}"`);
  } catch {
    return null;
  }
}

// The owner's own entry for Yolo's MCP server in Codex's user config
// ($CODEX_HOME/config.toml, ~/.codex by default), as `codex mcp add yolo
// --url …` writes it: { url, enabled }, or null. The agent runs with this
// server alone, and the same name and url find the OAuth token `codex mcp
// login` keeps for it.
export function serverConfig(server, { env = process.env } = {}) {
  if (!SERVER_NAME.test(server)) return null;
  let text;
  try {
    text = readFileSync(join(env.CODEX_HOME || join(env.HOME || homedir(), ".codex"), "config.toml"), "utf8");
  } catch {
    return null;
  }
  const headers = new Set([`[mcp_servers.${server}]`, `[mcp_servers."${server}"]`]);
  let inside = false;
  let entry = null;
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith("[")) {
      inside = headers.has(trimmed.replace(/\s+/g, ""));
      if (inside) entry ??= { url: null, enabled: true };
      continue;
    }
    if (!inside) continue;
    const pair = /^([A-Za-z0-9_-]+)\s*=\s*(.+)$/.exec(trimmed);
    if (!pair) continue;
    if (pair[1] === "url") entry.url = tomlString(pair[2]);
    if (pair[1] === "enabled") entry.enabled = !/^false\b/.test(pair[2].trim());
  }
  return entry?.url ? entry : null;
}

// The CLI's arguments. The request itself goes in on stdin (`-`), so nothing
// a person says is read as a flag. The owner's config is not loaded: Yolo's
// server comes in by `-c`, and Codex still signs in from CODEX_HOME.
export function cliArgs({ server = "yolo", mcp, device = null, language = null, model = null, resume = null }) {
  const config = (key, value) => ["-c", `${key}=${JSON.stringify(value)}`];
  return [
    "exec",
    ...(resume ? ["resume"] : []),
    "--json",
    "--skip-git-repo-check",
    "--ignore-user-config",
    "--ignore-rules",
    ...config("sandbox_mode", "read-only"),
    // Nothing is ever asked: no one answers a prompt here.
    ...config("approval_policy", "never"),
    ...config("web_search", "live"),
    ...config("developer_instructions", agentInstructions({ server, device, language })),
    ...config(`mcp_servers.${server}.url`, mcp.url),
    ...config(`mcp_servers.${server}.disabled_tools`, DESTRUCTIVE_TOOLS),
    ...DISABLED_FEATURES.flatMap((feature) => ["--disable", feature]),
    ...(model ? ["-m", model] : []),
    ...(resume ? [resume] : []),
    "-",
  ];
}

// A tool's name as a screen shows it: Yolo's own as they are, web search as
// the other agents name it.
export function toolName(item, server) {
  if (item.type === "web_search") return "WebSearch";
  return item.server === server ? String(item.tool) : `${item.server}.${item.tool}`;
}

// What a Codex error says about Yolo's MCP server, or null: it did not start,
// or it needs `codex mcp login`.
function serverProblem(message, server) {
  const text = String(message);
  if (!new RegExp(`\\b${server}\\b`).test(text) || !/mcp/i.test(text)) return null;
  return /login|auth|401|unauthori[sz]ed/i.test(text) ? "needs-auth" : "failed";
}

// Reads one JSONL event into what it means for the request:
// { session?, mcp?, events: [], message?, result? }. `seen` holds the ids of
// tool calls already shown, since Codex reports a call as it starts and
// again when it completes.
export function readLine(line, { server, seen = new Set() }) {
  let event;
  try {
    event = JSON.parse(line);
  } catch {
    return { events: [] };
  }
  if (!event || typeof event !== "object") return { events: [] };
  if (event.type === "thread.started") return { session: event.thread_id ?? null, events: [] };
  if (event.type === "item.started" || event.type === "item.completed") {
    const item = event.item ?? {};
    if (item.type === "mcp_tool_call" || item.type === "web_search") {
      if (item.id && seen.has(item.id)) return { events: [] };
      if (item.id) seen.add(item.id);
      return { events: [{ type: "tool", name: toolName(item, server) }] };
    }
    if (event.type === "item.completed" && item.type === "agent_message" && typeof item.text === "string" && item.text.trim()) {
      return { events: [{ type: "text", text: item.text.trim() }], message: item.text.trim() };
    }
    if (event.type === "item.completed" && item.type === "error") {
      const problem = serverProblem(item.message, server);
      return problem ? { mcp: problem, events: [], error: String(item.message) } : { events: [] };
    }
    return { events: [] };
  }
  if (event.type === "turn.completed") return { events: [], result: { ok: true } };
  if (event.type === "turn.failed") return { events: [], result: { ok: false, text: String(event.error?.message ?? "") } };
  if (event.type === "error") {
    const problem = serverProblem(event.message, server);
    return { events: [], error: String(event.message ?? ""), ...(problem ? { mcp: problem } : {}) };
  }
  return { events: [] };
}
