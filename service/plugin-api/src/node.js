// Helpers for a plugin's node entry, which runs on the owner's machine
// (Agent Note 2026-12-01-canonical-implementations): a cached JSON client
// for public APIs, and finding and running the owner's CLIs without Yolo's
// secrets. The control entry runs in the Worker and imports none of this.

import { accessSync, constants, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { delimiter, isAbsolute, join } from "node:path";
import { YoloError } from "@useyolo/core";

const CACHE_MS = 30 * 86_400_000;
const TIMEOUT_MS = 8000;
export const USER_AGENT = "Yolo/1.0 (https://useyolo.app; a self-hosted media server)";

/**
 * GET (or POST) JSON from a public API, kept for 30 days in memory and in
 * the plugin's `cacheDir`, so a show asked about again, or its next episode,
 * costs no request. A 404 is an answer too: null. `secret` is left out of
 * the cache's keys and files (an API key in the query). `rejected` is the
 * message for a 401 or 403, which names the setting to fix.
 */
export function createJsonClient({ name, fetch = globalThis.fetch, cacheDir = null, headers = {}, secret = null, rejected = null, now = Date.now }) {
  const memory = new Map();
  const file = (key) => (cacheDir ? join(cacheDir, `${createHash("sha256").update(key).digest("hex").slice(0, 32)}.json`) : null);

  function cached(key) {
    let entry = memory.get(key);
    if (!entry && cacheDir) {
      try {
        entry = JSON.parse(readFileSync(file(key), "utf8"));
      } catch {
        entry = null;
      }
    }
    return entry && entry.expires > now() ? entry.value : undefined;
  }

  function store(key, value) {
    const entry = { expires: now() + CACHE_MS, value };
    memory.set(key, entry);
    if (memory.size > 2000) memory.delete(memory.keys().next().value);
    if (!cacheDir) return;
    try {
      mkdirSync(cacheDir, { recursive: true });
      writeFileSync(`${file(key)}.tmp`, JSON.stringify(entry));
      renameSync(`${file(key)}.tmp`, file(key));
    } catch {}
  }

  return async function getJson(url, { method = "GET", body = null, headers: extra = {} } = {}) {
    const shown = secret ? String(url).replaceAll(secret, "…") : url;
    const key = `${method} ${shown} ${body ? JSON.stringify(body) : ""} ${JSON.stringify(extra)}`;
    const hit = cached(key);
    if (hit !== undefined) return hit;
    const response = await fetch(url, {
      method,
      headers: { accept: "application/json", "user-agent": USER_AGENT, ...headers, ...extra, ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 404) {
      store(key, null);
      return null;
    }
    if (rejected && (response.status === 401 || response.status === 403)) throw new YoloError("forbidden", rejected);
    if (response.status === 429) throw new YoloError("rate_limited", `${name} asked Yolo to slow down`);
    if (!response.ok) throw new YoloError("resolve_failed", `${name} answered ${response.status}`);
    const value = await response.json();
    store(key, value);
    return value;
  };
}

function executable(path) {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Where installers usually put `command`, for a service whose PATH is not
 * the login shell's (launchd and systemd units read no profile).
 */
export const usualPlaces = (command, home = process.env.HOME || homedir()) => [
  `/opt/homebrew/bin/${command}`, `/usr/local/bin/${command}`, join(home, ".local/bin", command), join(home, ".npm-global/bin", command),
];

/**
 * The command to run: an absolute path as given, else the first match on
 * PATH, else the first of `elsewhere` (usualPlaces(), say); null when there
 * is none.
 */
export function findCommand(command, { env = process.env, elsewhere = [] } = {}) {
  if (isAbsolute(command)) return executable(command) ? command : null;
  for (const dir of String(env.PATH || "").split(delimiter).filter(Boolean)) {
    const path = join(dir, command);
    if (executable(path)) return path;
  }
  return elsewhere.find(executable) ?? null;
}

// Names that hold a secret: Yolo's own and the other credentials in its .env.
const SECRET_NAME = /SECRET|TOKEN|PASSWORD|PASSWD|API_KEY|CREDENTIAL|COOKIE/i;

/**
 * A child's environment: the node's, without Yolo's secrets and other
 * credentials. The owner's CLIs sign in with their own logins; `keep` names
 * the variables that are that login, which stay.
 */
export function childEnv(env = process.env, { keep = [] } = {}) {
  return Object.fromEntries(Object.entries(env).filter(([key, value]) => value !== undefined && (keep.includes(key) || !SECRET_NAME.test(key))));
}

const GROUPS = process.platform !== "win32";

/** Signal a child spawned `detached` and every process it started. */
export function signalAll(child, signal) {
  try {
    if (GROUPS && child.pid) process.kill(-child.pid, signal);
    else child.kill(signal);
  } catch {
    child.kill(signal);
  }
}
