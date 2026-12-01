import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { agentInstructions } from "@useyolo/plugin-api";
import { childEnv, findCommand } from "@useyolo/plugin-api/node";

// How the plugin runs the owner's Claude Code CLI: what it passes, what the
// child process inherits, and how its stream-json output becomes Yolo's agent
// events (Agent Note 2026-10-18-agent-from-the-screen).

// Yolo's tools that delete things: a screen in a moving car is not where the
// owner removes devices or clears a queue, so the agent never gets them.
export const DESTRUCTIVE_TOOLS = Object.freeze(["remove_device", "queue_remove", "queue_clear", "playlist_delete"]);
// Built-in tools: finding a web video needs search and a page read; nothing
// that runs commands or edits files.
export const BUILT_IN_TOOLS = Object.freeze(["WebSearch", "WebFetch"]);

// The default command also looks where Claude Code's installers put it; a
// command the owner named is looked for on PATH only.
export function findCli(command, { env = process.env } = {}) {
  const home = env.HOME || homedir();
  return findCommand(command, {
    env,
    elsewhere: command === "claude" ? [join(home, ".local/bin/claude"), join(home, ".claude/local/claude"), "/opt/homebrew/bin/claude", "/usr/local/bin/claude", join(home, ".npm-global/bin/claude")] : [],
  });
}

// The child's environment: the node's, without Yolo's secrets. Claude Code
// signs in with its own login; an explicit CLAUDE_CODE_OAUTH_TOKEN is that
// login, so it stays. CLAUDE.md files and auto-memory are off: the cache
// directory sits inside Yolo's checkout, whose coding instructions are not
// for a screen's request.
export function agentEnv(env = process.env) {
  return {
    ...childEnv(env, { keep: ["CLAUDE_CODE_OAUTH_TOKEN"] }),
    CLAUDE_CODE_DISABLE_CLAUDE_MDS: "1",
    CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
  };
}

// The owner's own entry for Yolo's MCP server in Claude Code's user config
// (~/.claude.json, or under CLAUDE_CONFIG_DIR), or null. The agent runs with
// this server alone, and the same name, type, url, and headers find the OAuth
// token Claude Code already keeps for it.
export function serverConfig(server, { env = process.env } = {}) {
  try {
    const entry = JSON.parse(readFileSync(join(env.CLAUDE_CONFIG_DIR || env.HOME || homedir(), ".claude.json"), "utf8"))?.mcpServers?.[server];
    return entry && typeof entry === "object" ? entry : null;
  } catch {
    return null;
  }
}

// The CLI's arguments. The request itself goes in on stdin, so nothing a
// person says is read as a flag.
export function cliArgs({ server = "yolo", mcp, device = null, language = null, model = null, resume = null }) {
  return [
    "-p",
    "--output-format", "stream-json",
    "--verbose",
    "--append-system-prompt", agentInstructions({ server, device, language, search: "WebSearch" }),
    // Only Yolo's server, none of the owner's other MCP servers or plugins,
    // and none of their settings files, whose allow rules would otherwise add
    // to the ones below.
    "--strict-mcp-config",
    "--mcp-config", JSON.stringify({ mcpServers: { [server]: mcp } }),
    "--setting-sources", "",
    "--tools", BUILT_IN_TOOLS.join(","),
    "--allowedTools", [`mcp__${server}`, ...BUILT_IN_TOOLS].join(","),
    "--disallowedTools", DESTRUCTIVE_TOOLS.map((name) => `mcp__${server}__${name}`).join(","),
    // Whatever is not allowed above is refused, never asked: no one answers
    // a permission prompt here.
    "--permission-mode", "dontAsk",
    ...(model ? ["--model", model] : []),
    ...(resume ? ["--resume", resume] : []),
  ];
}

// A tool's name as a screen shows it: Yolo's own without the server prefix.
export function toolName(name, server) {
  const prefix = `mcp__${server}__`;
  return String(name).startsWith(prefix) ? String(name).slice(prefix.length) : String(name);
}

// Reads one stream-json line into what it means for the request:
// { session?, mcp?, signedOut?, events: [], result? }.
export function readLine(line, { server }) {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return { events: [] };
  }
  if (!message || typeof message !== "object") return { events: [] };
  if (message.type === "system" && message.subtype === "init") {
    const servers = Array.isArray(message.mcp_servers) ? message.mcp_servers : [];
    const found = servers.find((entry) => entry?.name === server);
    return { session: message.session_id ?? null, mcp: found ? String(found.status ?? "unknown") : "missing", events: [] };
  }
  if (message.type === "assistant") {
    const content = Array.isArray(message.message?.content) ? message.message.content : [];
    const events = [];
    for (const block of content) {
      if (block?.type === "tool_use") events.push({ type: "tool", name: toolName(block.name, server) });
      else if (block?.type === "text" && typeof block.text === "string" && block.text.trim()) events.push({ type: "text", text: block.text.trim() });
    }
    // The CLI's structured code for a sign-in it could not use or renew.
    return message.error === "authentication_failed" ? { events: [], signedOut: true } : { events };
  }
  if (message.type === "result") {
    return {
      session: message.session_id ?? null,
      events: [],
      result: { ok: !message.is_error && message.subtype === "success", text: typeof message.result === "string" ? message.result.trim() : "", subtype: message.subtype ?? null },
    };
  }
  return { events: [] };
}
