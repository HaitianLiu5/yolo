import { toYoloError, YoloError } from "@useyolo/core";
import { createNodeClient } from "../node-client.js";
import { mediaDnsConfigured, mediaDnsProvider, openMediaDns, waitForTxt as publicTxt } from "./dns.js";
import { createEdgeRun } from "./lease.js";
import { acmeDirectory, backOff, issueIfDue, nameInZone, renewAt } from "./names.js";

// LAN direct play's control plane side (Agent Note 2026-10-12-lan-direct-play).
// With a DNS provider (dns.js: the MEDIA_DNS_TOKEN Worker secret for the
// built-in Cloudflare zone, or a plugin's provider,
// Agent Note 2026-10-14-dns-provider-plugins), maintainLan() runs every few
// minutes (the Worker's cron trigger) and when the owner asks in settings:
//
// 1. The node's name: one label in the provider's zone, outside the passkey
//    relying party (PUBLIC_ORIGIN's host), chosen once (names.js).
// 2. The node, through nodeFetch(): its name and the page origin it allows;
//    it answers its private address, its certificate's validity, and a
//    certificate request for its own key.
// 3. A DNS-only A record from the name to that address, moved when the
//    address changes.
// 4. A Let's Encrypt certificate by ACME DNS-01 when the node has none for
//    the name, or two thirds of its lifetime have passed; the chain goes to
//    the node. Failures back off up to a day.
//
// maintainTailnet() does the same for the node's listener on its Tailscale
// address (Agent Note 2026-12-26-tailnet-direct-play), under a name and a
// certificate of its own, and only while the node says it has one.
//
// Everything of a path lives in one KV value (LAN_STATE_KEY, TAILNET_STATE_KEY), including the ACME
// account key. Nothing is written when nothing changed, except once an hour.

export const LAN_STATE_KEY = "yolo:lan";
export const TAILNET_STATE_KEY = "yolo:tailnet";
const QUIET_WRITE_MS = 60 * 60_000;

const consoleLog = (record) => console.log(record);

export async function readState(kv, key) {
  const text = await kv?.get(key);
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export const readLanState = (kv) => readState(kv, LAN_STATE_KEY);
export const readTailnetState = (kv) => readState(kv, TAILNET_STATE_KEY);

// What tells the two paths apart.
const LAN = Object.freeze({
  kind: "lan", key: LAN_STATE_KEY, prefix: "yolo-lan-", endpoint: "/internal/v1/lan", comment: "Yolo LAN direct play (managed by Yolo)",
});
const TAILNET = Object.freeze({
  kind: "tailnet", key: TAILNET_STATE_KEY, prefix: "yolo-tail-", endpoint: "/internal/v1/tailnet", comment: "Yolo tailnet direct play (managed by Yolo)",
});

// Writes `state` when something worth keeping changed, or once an hour, so
// a 5-minute cron stays far inside Workers Free's 1,000 KV writes a day. The
// times of the last check, the last outside reach, and the last failure of
// an unchanged error are not changes; the hourly write keeps them fresh.
const essence = ({ checkedAt: _checked, step: _step, reachedAt: _reached, error, ...rest } = {}) => JSON.stringify({
  ...rest,
  error: error ? { step: error.step, message: error.message } : error,
});
export async function saveState(kv, key, state, previous, now) {
  state.checkedAt = now;
  delete state.step;
  if (essence(state) !== essence(previous) || !(previous.checkedAt > now - QUIET_WRITE_MS)) await kv.put(key, JSON.stringify(state));
}

// Before a certificate order, which can take minutes: the zone, the name,
// and its records as they are now, written only when they changed, so a run
// that starts meanwhile finds them rather than naming the node again.
export async function saveBeforeOrder(kv, key, state, previous) {
  const { step: _step, ...rest } = state;
  if (essence(rest) !== essence(previous)) await kv.put(key, JSON.stringify(rest));
}

/** What a device's welcome says about the LAN origin, or the tailnet's, or null. */
export function lanWelcome(state, now = Date.now()) {
  if (!state?.ready || !state.origin || !(state.notAfter > now)) return null;
  return { origin: state.origin, notAfter: state.notAfter };
}

/** The owner's view in settings: never the account key. */
export function presentLan(state, env, now = Date.now()) {
  const configured = mediaDnsConfigured(env);
  const welcome = lanWelcome(state, now);
  return {
    configured,
    status: !configured ? "off" : state?.error ? "error" : welcome ? "ready" : "pending",
    zone: state?.zone?.name ?? null,
    name: state?.name ?? null,
    origin: state?.origin ?? null,
    address: state?.address ?? null,
    notAfter: state?.notAfter ?? null,
    renewAt: state?.notAfter ? renewAt(state) : null,
    checkedAt: state?.checkedAt ?? null,
    error: state?.error ?? null,
    retryAt: state?.retryAt ?? null,
  };
}

/**
 * @param {object} env  the Worker's env (MEDIA_DNS_TOKEN, or MEDIA_DNS_PROVIDER, MEDIA_DNS_ZONE, and the
 *   provider's secret; PUBLIC_ORIGIN, LAN_ACME_DIRECTORY, OAUTH_KV, node bindings)
 * @param {object} [options]  `providers`, the plugins' DNS providers (plugins.js); `run`, the cron
 *   run this is part of (lease.js), else it is a run of its own; either way it chooses no name and
 *   orders nothing while another run's order holds the lease. `interactive` when a person waits on
 *   it (the owner's check), which leaves a slow provider's naming and order to the cron run; the
 *   rest are test seams
 */
export const maintainLan = (env, options) => maintainPath(LAN, env, options);

/** maintainLan() for the tailnet listener. A node without Tailscale, or from before it, gets no name. */
export const maintainTailnet = (env, options) => maintainPath(TAILNET, env, options);

async function maintainPath(path, env, {
  providers = [],
  run = null,
  interactive = false,
  node = createNodeClient(env),
  fetchImpl = (...args) => fetch(...args),
  sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
  waitForTxt = (name, value, options) => publicTxt(name, value, { fetchImpl, sleep, now, ...options }),
  now = () => Date.now(),
  log = consoleLog,
} = {}) {
  if (!mediaDnsConfigured(env)) return presentLan(null, env, now());
  const kv = env.OAUTH_KV;
  // Alone, as the owner's check, this is a run of its own (lease.js).
  const own = run ? null : createEdgeRun(kv, { now, interactive });
  try {
    return await maintainPathRun(path, env, { providers, run: run ?? own, node, fetchImpl, sleep, waitForTxt, now, log });
  } finally {
    await own?.done();
  }
}

// The node's tailnet listener as it is, or null where there is nothing to
// name: no Tailscale, or a node from before the path.
async function tailnetOf(node) {
  try {
    const status = await node.get(TAILNET.endpoint, undefined, { timeoutMs: 10_000 });
    return status?.address ? status : null;
  } catch (error) {
    if (toYoloError(error).code === "not_found") return null;
    throw error;
  }
}

async function maintainPathRun(path, env, { providers, run, node, fetchImpl, sleep, waitForTxt, now, log }) {
  const kv = env.OAUTH_KV;
  const previous = (await readState(kv, path.key)) ?? {};
  const state = { ...previous };
  const directory = acmeDirectory(env);
  const pageOrigin = new URL(env.PUBLIC_ORIGIN).origin;
  let issued = false;
  try {
    if (path === TAILNET) {
      state.step = "node";
      const listener = await tailnetOf(node).catch((error) => {
        // An offline node says nothing about a tailnet nobody named yet.
        if (previous.name) throw error;
        return null;
      });
      if (!listener) {
        // Tailscale stopped: the name and certificate stay for its return.
        if (!previous.name) return presentLan(null, env, now());
        Object.assign(state, { ready: false, error: null });
        await saveState(kv, path.key, state, previous, now());
        return presentLan(state, env, now());
      }
    }
    state.step = "zone";
    const dns = await openMediaDns(env, { providers, fetchImpl, sleep });
    // No name yet, and this run may not choose one: it changes and saves nothing.
    if (!(await nameInZone(state, { dns, pageHost: new URL(pageOrigin).hostname, prefix: path.prefix, run }))) return presentLan(previous, env, now());

    state.step = "node";
    let lan = await node.request(path.endpoint, { method: "PUT", body: { name: state.name, allowOrigin: pageOrigin }, timeoutMs: 10_000 });
    if (!lan.address) throw new YoloError("resolve_failed", path === LAN ? "The node has no private IPv4 address on the home network" : "The node has no Tailscale address");

    state.step = "dns";
    if (state.record?.name !== state.name || state.record?.address !== lan.address) {
      const record = await dns.setAddress(state.zone, state.name, "A", lan.address, { comment: path.comment });
      if (state.record?.address && state.record.address !== lan.address) {
        log({ kind: path.kind, event: "address_changed", name: state.name, from: state.record.address, to: lan.address });
      }
      state.record = { id: record?.id ?? null, name: state.name, address: lan.address };
    }

    const installed = await issueIfDue(state, {
      listener: lan, dns, directory, fetchImpl, sleep, waitForTxt, now, run,
      persist: () => saveBeforeOrder(kv, path.key, state, previous),
      install: (chain) => node.request(`${path.endpoint}/certificate`, { method: "PUT", body: { name: state.name, chain }, timeoutMs: 10_000 }),
    });
    if (installed) {
      lan = installed;
      issued = true;
    }

    Object.assign(state, {
      address: lan.address,
      origin: lan.origin,
      notBefore: lan.notBefore,
      notAfter: lan.notAfter,
      ready: Boolean(lan.listening && lan.notAfter > now()),
      error: lan.error ? { step: "listener", message: String(lan.error).slice(0, 300), at: now() } : null,
    });
  } catch (error) {
    const yolo = toYoloError(error);
    state.error = { step: state.step, message: yolo.message.slice(0, 300), at: now() };
    if (state.step === "certificate" || state.step === "install") backOff(state, now());
    // A failed step keeps what the node last said: its certificate serves
    // until it expires.
    state.ready = Boolean(state.ready && state.notAfter > now());
    log({ kind: path.kind, event: "error", provider: mediaDnsProvider(env), step: state.error.step, message: state.error.message, failures: state.failures ?? 0, retryAt: state.retryAt ?? null });
  }
  if (issued) log({ kind: path.kind, event: "certificate", provider: mediaDnsProvider(env), name: state.name, notAfter: state.notAfter, directory });
  await saveState(kv, path.key, state, previous, now());
  return presentLan(state, env, now());
}
