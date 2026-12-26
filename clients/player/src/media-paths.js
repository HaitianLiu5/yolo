import { readStored, writeStored } from "./stored.js";

// This screen's media path (Agent Note 2026-10-13-media-off-the-worker). The
// Hub's welcome lists the node's listeners a device may use (`lan`, `tailnet`,
// `wan`) and the owner's mode for the relay through the Worker: `auto` (the
// default) and `on` allow it, as the last path, and `off` never. The screen
// probes every listener at once and takes the first path that answers in
// the order lan, tailnet, wan, relay, waiting for a higher path only until its
// probe's timeout, so the relay carries media only when no direct path
// works; it tells the Hub (`network`), and its own stream requests name the
// path, so the node prepares the next stream there.
//
// - "Play over the home network" in settings governs `lan` per screen
//   (Agent Note 2026-10-12-lan-direct-play): on until the owner turns it off
//   on that screen, except in the car, where it is off until the owner
//   turns it on: a car plays away from home, and a prompt there would wait
//   on the driver. Where the browser asks for Local Network Access
//   (Chrome, Firefox), the first LAN probe brings up its prompt and waits
//   up to PROMPT_PROBE_TIMEOUT_MS for the answer while plays take the next
//   path; a browser without that permission (Safari) probes with no prompt.
//   Once the prompt is answered a probe has only its own timeout left, so a
//   LAN that is not there holds up neither the tailnet nor the plays.
//   No probe fetches while the permission is denied.
// - `tailnet` is the node's Tailscale address
//   (Agent Note 2026-12-26-tailnet-direct-play), which only the owner's
//   devices on the same tailnet reach. The browser counts it as the local
//   network, so it follows the same switch and permission as `lan`.
//   Its bandwidth is measured before the screen settles on it: a stream that
//   a source transcodes comes no faster than it is made, so playing says
//   little about the path. The Hub starts streams there
//   (Agent Note 2026-10-11-adaptive-quality).
//   Where it carries less than a 720p stream needs, as it can far from home,
//   the relay is timed too, by the way its media goes, and carries the
//   streams while it measures RELAY_GAIN times faster. The tailnet has them
//   back once it is no slower: both are timed again every ten minutes while
//   nothing plays, and a stream that plays keeps its path.
// - `wan` resolves to a public address: no permission and no switch.
//   Without a domain it is the home's public address itself, and a screen
//   at home reaches it only where the router loops back to its own address
//   (NAT loopback, "hairpin"). The Hub marks the `wan` entry `home: true`
//   for a screen that connects from the home's address; that screen's
//   `wan` probe answers whether the router loops back (`hairpin`: "ok" or
//   "failed"), in its `media_probe` events and its `network` reports.
// - Probes run on the welcome, on the Hub's `media` message (the paths
//   changed: a new home address), on the browser's `online` event, when the
//   owner turns the switch on or asks again, and 30 seconds after a stream
//   failed on its path.
// - A play does not wait out every probe's timeout (playback.js asks
//   `settled()`). The screen remembers which path its last complete round
//   took on each network (the listeners and whether the welcome placed it
//   at home): a direct path that worked there is waited for; where none
//   did, the play takes the relay at once; on a network it has not seen, it
//   waits at most PLAY_PROBE_WAIT_MS, then takes the best path that has
//   answered, else the relay. The round goes on, and the next stream takes
//   what it finds. With the relay `off`, a play waits for the round.
// - A stream that fails on its path moves the screen down the order at once
//   (`failed()`): the recovery that follows asks for the next path at the
//   same position. A stream that plays never moves up; the next one takes
//   the best path.
// - Telemetry: `media_probe` for each probe (outcome, trigger, time, the LAN
//   permission), `media_path` for each change of path with every probe's
//   outcome, and `media_path_fallback` for each move down.

export const PATH_ORDER = Object.freeze(["lan", "tailnet", "wan", "relay"]);
const RELAY_MODES = Object.freeze(["auto", "on", "off"]);
const LAN_CHOICE_KEY = "yolo.lan";
export const PROBE_TIMEOUT_MS = Object.freeze({ lan: 2_000, tailnet: 4_000, wan: 5_000 });
/** The paths straight from the node, best first. */
export const DIRECT_PATHS = Object.freeze(PATH_ORDER.filter((path) => path !== "relay"));
// The paths the browser counts as the local network: one switch, one permission.
const LOCAL_PATHS = new Set(["lan", "tailnet"]);
// A LAN probe the browser's permission prompt may hold waits this long for
// the answer: the owner's own, or any while the permission is to be asked.
export const PROMPT_PROBE_TIMEOUT_MS = 60_000;
export const REPROBE_AFTER_FAILURE_MS = 30_000;
// The longest a play waits for probes on a network the screen has not seen.
const PLAY_PROBE_WAIT_MS = 1_000;
const PERMISSION_POLL_MS = 250;
// A measurement of the tailnet's bandwidth: how long it reads, and a play
// waits for it; what it skips while the connection speeds up, which far from
// home takes seconds; the least it times after that; when it gives up on
// more speed; and how long its answer stands.
const SPEED_READ_MS = 1_200;
const SPEED_SKIP_BYTES = 512 * 1024;
const SPEED_TIMED_MS = 600;
const SPEED_MAX_MS = 4_000;
const SPEED_KEPT_MS = 10 * 60_000;
// A tailnet at least this fast is never compared with the relay, whose
// ceiling is 720p; how much faster the relay must be to take over, so that
// two paths about as fast do not take turns; how long the answer holds for a
// page opened later on the same network; and when a comparison that a stream
// cut short is tried again.
const TAILNET_ENOUGH_KBPS = 4_000;
const RELAY_GAIN = 1.5;
const RELAY_FASTER_KEPT_MS = 24 * 60 * 60_000;
const SPEED_RETRY_MS = 60_000;
// The path each network's last complete round took, `faster` for a relay
// taken in place of a slower tailnet: { [network]: { path, at, faster? } }.
const LAST_PATHS_KEY = "yolo.paths.last";
const LAST_PATHS_KEPT = 8;

/** Chrome's Local Network Access permission ("local-network" since 145), or null where the browser has none. */
export async function localNetworkPermission(nav = globalThis.navigator) {
  for (const name of ["local-network", "local-network-access"]) {
    try {
      const status = await nav?.permissions?.query({ name });
      if (status?.state) return status.state;
    } catch {
      // Not a permission this browser knows.
    }
  }
  return null;
}

// Why a probe that threw failed. A timeout is no answer at all (another
// network, a firewall, a router that does not forward the port). On the LAN
// a quick failure with the permission granted and a valid certificate means
// the name did not reach the node, usually because the router's DNS
// rebinding protection dropped its private answer.
// What a probe at the home's own address says about the router's loopback.
const hairpinOf = (outcome) => (outcome === "ok" ? "ok" : outcome === "timeout" || outcome === "failed" ? "failed" : null);

export function probeFailure(error, { path = "lan", permission, notAfter, now }) {
  if (error?.name === "TimeoutError" || error?.name === "AbortError") return "timeout";
  if (notAfter && notAfter <= now) return "certificate";
  if (!LOCAL_PATHS.has(path)) return "failed";
  if (permission === "denied") return "permission_denied";
  if (permission === "prompt") return "permission_prompt";
  return path === "lan" ? "dns_rebinding" : "failed";
}

/**
 * What a path carries, in kbps, from the bytes `url` sends, or null
 * when it did not say: an older node has no such answer, or `stopped()` cut
 * it short. A connection that never got through the bytes it skips is slow:
 * its second half is the answer.
 */
export async function measureSpeed(url, { fetchImpl, now, stopped = () => false, init = { credentials: "omit", mode: "cors" } }) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), SPEED_MAX_MS);
  const startedAt = now();
  let total = 0;
  let since = null;
  let last = 0;
  let timed = 0;
  let late = 0;
  try {
    const response = await fetchImpl(url, { ...init, cache: "no-store", signal: stop.signal });
    if (!response.ok || !response.body) return null;
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (stopped()) return null;
      const at = now();
      total += value.length;
      if (at - startedAt >= SPEED_MAX_MS / 2) late += value.length;
      if (since == null) {
        if (total >= SPEED_SKIP_BYTES) since = at;
        continue;
      }
      timed += value.length;
      last = at;
      if (at - startedAt >= SPEED_READ_MS && at - since >= SPEED_TIMED_MS) break;
    }
  } catch {
    // Out of time: what came until then is the measurement.
  } finally {
    clearTimeout(timer);
    stop.abort();
  }
  if (stopped()) return null;
  if (last > since && since != null) return Math.round((timed * 8) / (last - since));
  const lateMs = now() - startedAt - SPEED_MAX_MS / 2;
  return late && lateMs > 0 ? Math.round((late * 8) / lateMs) : null;
}

/**
 * @param {object} options
 * @param {(message: object) => boolean} options.send  the realtime channel's send
 * @param {(type: string, fields: object) => void} [options.record]  device telemetry
 * @param {() => void} [options.onChange]  the path or a probe changed
 * @param {() => boolean} [options.playing]  whether a stream plays here now
 * @param {() => { url: string, headers: object } | null} [options.relayTest]
 *   the bytes to time the relay with, or null for a page that cannot ask
 * @param {() => string | number} [options.quality]  the owner's quality here: "auto", "highest", or kbps
 * @param {() => boolean} [options.lanByDefault]  whether the home network is
 *   on for a screen whose owner never chose (false in the car)
 */
export function createMediaPaths({
  send,
  record = () => {},
  onChange = () => {},
  playing = () => false,
  relayTest = () => null,
  quality = () => "auto",
  lanByDefault = () => true,
  win = globalThis,
  fetchImpl = (...args) => globalThis.fetch(...args),
  permission = () => localNetworkPermission(win.navigator),
  now = () => Date.now(),
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (timer) => clearTimeout(timer),
}) {
  let choice = readStored(LAN_CHOICE_KEY);
  // The welcome's listeners and relay mode; null until the first welcome.
  let listeners = { lan: null, tailnet: null, wan: null };
  let relayMode = "auto";
  let relay = true;
  // False on an instance without a domain: no LAN path can exist.
  let domain = true;
  let current = null;
  let decided = false;
  // The latest probe of each listener, and the paths that failed since.
  const probes = { lan: null, tailnet: null, wan: null };
  const failed = new Set();
  let lastPermission = null;
  let round = null;
  let roundResult = Promise.resolve();
  // What a play waits for, and the round in flight: { known, answered }.
  let playReady = Promise.resolve();
  let pending = null;
  let retryTimer = null;
  // The tailnet's last measured bandwidth: { origin, kbps, at }, and the
  // measurement on its way.
  let speed = null;
  let measuring = null;
  // The relay's, { kbps, at }, and whether it carries this network's streams
  // in place of a slower tailnet.
  let relaySpeed = null;
  let relayFaster = false;
  let speedTimer = null;

  const emit = (type, fields) => {
    try {
      record(type, fields);
    } catch {
      // Telemetry never breaks playback.
    }
  };

  // The owner's choice on this screen, else the screen's default.
  const lanWanted = () => choice === "on" || (choice !== "off" && lanByDefault());

  const outcomes = () => Object.fromEntries(Object.entries(probes).filter(([path, probe]) => probe && listeners[path]).map(([path, probe]) => [path, failed.has(path) ? "failed" : probe.outcome]));

  // What the path in use measured to carry, in kbps, or null.
  const carried = () => (current === "tailnet" ? speed?.kbps : current === "relay" && relayFaster ? relaySpeed?.kbps : null) ?? null;

  // Tell the Hub when the path changes, and once per welcome, which may
  // follow a reconnect that the Hub saw with an older answer.
  function report(reason) {
    const hairpin = listeners.wan?.home ? probes.wan?.hairpin ?? null : null;
    send({
      type: "network", path: current, reason, probes: outcomes(), quality: quality(),
      ...(hairpin ? { hairpin } : {}), ...(carried() ? { kbps: carried() } : {}),
    });
  }

  function settle(next, reason, { announce = false } = {}) {
    const from = current;
    const changed = next !== current || !decided;
    current = next;
    decided = true;
    if (changed || announce) report(reason);
    if (changed) {
      emit("media_path", { path: next, from, reason, probes: outcomes() });
      onChange();
    }
  }

  // A probe's time to answer. One the browser's prompt may hold waits for the
  // owner, and has its path's own timeout from the moment they answered.
  function probeDeadline(path, { owner }) {
    const controller = new AbortController();
    const expire = () => controller.abort(new DOMException("No answer", "TimeoutError"));
    const asking = LOCAL_PATHS.has(path) && lastPermission === "prompt";
    const held = asking || (LOCAL_PATHS.has(path) && owner && lastPermission == null);
    let timer = setTimer(expire, held ? PROMPT_PROBE_TIMEOUT_MS : PROBE_TIMEOUT_MS[path]);
    let poll = null;
    let over = false;
    const look = async () => {
      const answered = (await permission()) !== "prompt";
      if (over) return;
      if (!answered) {
        poll = setTimer(look, PERMISSION_POLL_MS);
        return;
      }
      clearTimer(timer);
      timer = setTimer(expire, PROBE_TIMEOUT_MS[path]);
    };
    if (asking) poll = setTimer(look, PERMISSION_POLL_MS);
    return {
      signal: controller.signal,
      clear() {
        over = true;
        clearTimer(timer);
        clearTimer(poll);
      },
    };
  }

  async function probeOne(path, trigger, { owner }) {
    const target = listeners[path];
    const startedAt = now();
    const local = LOCAL_PATHS.has(path);
    let outcome;
    if (local) {
      lastPermission = await permission();
      if (!owner && lastPermission === "denied") outcome = "permission_denied";
    }
    if (!outcome) {
      const deadline = probeDeadline(path, { owner });
      try {
        const response = await fetchImpl(`${target.origin}/edge/probe`, {
          cache: "no-store", credentials: "omit", mode: "cors",
          signal: deadline.signal,
        });
        const body = response.ok ? await response.json().catch(() => null) : null;
        outcome = body?.ok === true ? "ok" : `http_${response.status}`;
      } catch (error) {
        if (local) lastPermission = await permission();
        outcome = probeFailure(error, { path, permission: lastPermission, notAfter: target.notAfter, now: now() });
      } finally {
        deadline.clear();
      }
    }
    if (listeners[path]?.origin !== target.origin) return null;
    const home = path === "wan" && target.home === true;
    probes[path] = { outcome, trigger, at: now(), elapsedMs: now() - startedAt, permission: local ? lastPermission : null, hairpin: home ? hairpinOf(outcome) : null };
    emit("media_probe", {
      path, outcome, trigger, elapsedMs: probes[path].elapsedMs, permission: probes[path].permission, host: new URL(target.origin).host,
      ...(home ? { home: true, hairpin: probes[path].hairpin } : {}),
    });
    return outcome;
  }

  // Measures the tailnet unless it did lately. True when there is a new
  // answer. A stream that starts to play meanwhile ends it.
  function learnSpeed() {
    const { origin } = listeners.tailnet;
    if (speed?.origin === origin && now() - speed.at < SPEED_KEPT_MS) return Promise.resolve(false);
    measuring ??= timeTailnet(origin).finally(() => {
      measuring = null;
    });
    return measuring;
  }

  async function timeTailnet(origin) {
    const kbps = await measureSpeed(`${origin}/edge/speed`, { fetchImpl, now, stopped: playing });
    if (listeners.tailnet?.origin !== origin) return false;
    speed = kbps ? { origin, kbps, at: now() } : null;
    if (kbps) emit("media_speed", { path: "tailnet", kbps });
    if (kbps && relay) await compareRelay();
    return Boolean(kbps);
  }

  // Whether the relay carries more than the tailnet just measured.
  async function compareRelay() {
    if (speed.kbps >= TAILNET_ENOUGH_KBPS) {
      relayFaster = false;
      return;
    }
    // A relay that failed lately is not asked again so soon.
    if (relaySpeed?.kbps === 0 && now() - relaySpeed.at < SPEED_KEPT_MS) return;
    const test = relayTest();
    const kbps = test ? await measureSpeed(test.url, { fetchImpl, now, stopped: playing, init: { headers: test.headers } }) : null;
    // No answer changes nothing: an older Yolo, or a stream that started,
    // after which both are timed anew (watchSpeed()).
    if (!kbps) {
      if (playing()) speed = { ...speed, at: 0 };
      return;
    }
    relaySpeed = { kbps, at: now() };
    emit("media_speed", { path: "relay", kbps });
    relayFaster = kbps > speed.kbps * (relayFaster ? 1 : RELAY_GAIN);
  }

  // The tailnet, or the relay while that is the faster.
  const tailnetOrFaster = () => (relayFaster && relay ? "relay" : "tailnet");

  // Times a slow tailnet again later, when nothing plays and somebody looks.
  function watchSpeed() {
    clearTimer(speedTimer);
    speedTimer = null;
    const slow = relayFaster || !speed || speed.kbps < TAILNET_ENOUGH_KBPS;
    if (!listeners.tailnet || probes.tailnet?.outcome !== "ok" || !slow || !relay || !["tailnet", "relay"].includes(current)) return;
    const wait = speed ? Math.max(SPEED_RETRY_MS, speed.at + SPEED_KEPT_MS - now()) : SPEED_RETRY_MS;
    speedTimer = setTimer(() => {
      speedTimer = null;
      if (playing() || win.document?.hidden) watchSpeed();
      else void probe("speed");
    }, wait);
  }

  // This screen's network, as far as a page can tell: the listeners it was
  // given and whether the welcome placed it at the home's own address.
  const networkKey = () => [listeners.wan?.home ? "home" : "away", listeners.lan?.origin ?? "-", ...(listeners.tailnet ? [listeners.tailnet.origin] : []), listeners.wan?.origin ?? "-"].join(" ");

  function lastPaths() {
    try {
      const value = JSON.parse(readStored(LAST_PATHS_KEY) || "{}");
      return value && typeof value === "object" ? value : {};
    } catch {
      return {};
    }
  }

  function remember(path) {
    const kept = Object.entries({ ...lastPaths(), [networkKey()]: { path: path ?? "none", at: now(), ...(path === "relay" && relayFaster ? { faster: true } : {}) } })
      .sort(([, a], [, b]) => (b?.at ?? 0) - (a?.at ?? 0))
      .slice(0, LAST_PATHS_KEPT);
    writeStored(LAST_PATHS_KEY, JSON.stringify(Object.fromEntries(kept)));
  }

  // One round: every candidate at once; the first in order that answers.
  // `state` collects each probe's answer as it comes, for interim().
  async function runRound(trigger, { owner }, state) {
    failed.clear();
    const localOn = owner || lanWanted();
    if (!localOn && (listeners.lan || listeners.tailnet)) {
      lastPermission = await permission();
      for (const path of LOCAL_PATHS) if (listeners[path]) probes[path] = { outcome: "off", trigger, at: now(), elapsedMs: 0, permission: lastPermission };
    }
    const answered = (path) => (outcome) => {
      state.answered[path] = outcome;
      return outcome;
    };
    const started = Object.fromEntries(DIRECT_PATHS.map((path) => {
      const local = LOCAL_PATHS.has(path);
      return [path, listeners[path] && (!local || localOn) ? probeOne(path, trigger, { owner: local && owner }).then(answered(path)) : null];
    }));
    let chosen = null;
    for (const path of DIRECT_PATHS) {
      if (started[path] && (await started[path]) === "ok") {
        chosen = path;
        break;
      }
    }
    if (chosen !== "tailnet") relayFaster = false;
    else if (state.relayFaster) relayFaster = true;
    if (!chosen && relay) chosen = "relay";
    // Not while a stream plays: the measurement would take from it.
    // Far from home it takes longer than a play should wait, and the Hub
    // hears the answer when it comes.
    let measured = false;
    if (chosen === "tailnet" && !playing()) {
      const learned = learnSpeed();
      let timer = null;
      measured = await Promise.race([learned, new Promise((resolve) => {
        timer = setTimer(() => resolve(null), SPEED_READ_MS);
      })]);
      clearTimer(timer);
      if (measured === null) {
        void learned.then((late) => {
          if (late && ["tailnet", "relay"].includes(current) && probes.tailnet?.outcome === "ok" && !failed.size) {
            settle(tailnetOrFaster(), "speed", { announce: true });
            remember(current);
          }
          watchSpeed();
        });
      }
    }
    if (chosen === "tailnet") chosen = tailnetOrFaster();
    if (Object.values(started).some(Boolean)) remember(chosen);
    if (pending === state) pending = null;
    settle(chosen, "probe", { announce: trigger === "welcome" || measured === true });
    if (measured !== null) watchSpeed();
    // The rest finish for telemetry and the settings sheet.
    void Promise.allSettled(Object.values(started).filter(Boolean)).then(() => onChange());
  }

  // Until the round chooses: the best path that answered so far, else the
  // relay. The round's own choice is what the Hub hears.
  function interim(state) {
    const path = DIRECT_PATHS.find((candidate) => state.answered[candidate] === "ok") ?? "relay";
    if (path === current) return;
    emit("media_path", { path, from: current, reason: "probe_wait", probes: { ...state.answered } });
    current = path;
    onChange();
  }

  // What a play waits for in this round (see the top of this file).
  function readyForPlay(state, done) {
    const whole = done.catch(() => {});
    const known = state.known;
    if (!relay || (DIRECT_PATHS.includes(known) && listeners[known] && (!LOCAL_PATHS.has(known) || lanWanted()))) return whole;
    return new Promise((resolve) => {
      let timer = null;
      const cut = () => {
        if (pending === state) interim(state);
        resolve();
      };
      void whole.then(() => {
        if (timer != null) clearTimer(timer);
        resolve();
      });
      if (known === "relay" || known === "none") cut();
      else timer = setTimer(cut, PLAY_PROBE_WAIT_MS);
    });
  }

  function probe(trigger, { owner = false } = {}) {
    if (!round) {
      const last = lastPaths()[networkKey()];
      const state = { known: last?.path ?? null, relayFaster: last?.faster === true && now() - last.at < RELAY_FASTER_KEPT_MS, answered: {} };
      pending = state;
      round = runRound(trigger, { owner }, state).finally(() => {
        round = null;
      });
      playReady = readyForPlay(state, round);
    }
    roundResult = round;
    return round.then(() => probes.lan ?? null);
  }

  // The path below `path` that the last probes found working.
  function below(path) {
    // A relay taken for its speed has the tailnet under it.
    if (path === "relay") return relayFaster && probes.tailnet?.outcome === "ok" && !failed.has("tailnet") ? "tailnet" : null;
    for (const next of PATH_ORDER.slice(PATH_ORDER.indexOf(path) + 1)) {
      if (next === "relay") return relay ? "relay" : null;
      if (listeners[next] && probes[next]?.outcome === "ok" && !failed.has(next)) return next;
    }
    return null;
  }

  return {
    /** The path the next stream should take: "lan", "tailnet", "wan", "relay", or null for none. */
    network: () => current,

    /** Tells the Hub the owner's quality changed; before the first round, the round's own report does. */
    announce() {
      if (decided) report("quality");
    },

    /** Resolves once a play may ask for its stream: see readyForPlay(). */
    settled: () => playReady,

    // The welcome, or the Hub's `media` message (`trigger` "paths"): `media`
    // ({ paths, relayMode }), or none when the Hub could not read the paths.
    // A mode missing or unknown is `auto`, as the Hub takes it; `relay`, the
    // boolean from before the modes, is not read.
    setPaths(welcome = {}, trigger = "welcome") {
      const media = welcome.media ?? { paths: [] };
      const next = { lan: null, tailnet: null, wan: null };
      for (const entry of media.paths || []) {
        if (DIRECT_PATHS.includes(entry.path) && typeof entry.origin === "string") {
          next[entry.path] = { origin: entry.origin, notAfter: Number(entry.notAfter) || null, home: entry.path === "wan" && entry.home === true };
        }
      }
      for (const path of DIRECT_PATHS) if (next[path]?.origin !== listeners[path]?.origin) probes[path] = null;
      listeners = next;
      relayMode = RELAY_MODES.includes(media.relayMode) ? media.relayMode : "auto";
      relay = relayMode !== "off";
      domain = media.domain !== false;
      return probe(trigger);
    },

    probe,

    // The owner changed the relay's mode from this screen: choose again
    // now, before the Hub's `media` message says the same.
    setRelayMode(mode) {
      if (!RELAY_MODES.includes(mode)) return roundResult.catch(() => {});
      relayMode = mode;
      relay = mode !== "off";
      return probe("settings");
    },

    // The owner's LAN switch for this screen. Turning it on probes at once,
    // which may show the browser's permission prompt.
    async setEnabled(on) {
      choice = on ? "on" : "off";
      writeStored(LAN_CHOICE_KEY, choice);
      onChange();
      return probe("settings", { owner: on });
    },

    /** Whether a stream on `path` has a path below it to fall back to. */
    canFallBack: (path) => below(path) !== null,

    // A stream failed on `path`: the next path down, from now on, until a
    // probe 30 seconds later. Returns that path, or null.
    failed(error, { position = null, path = current } = {}) {
      if (path !== "relay") failed.add(path);
      const next = below(path);
      if (path === "relay" && relayFaster) {
        relayFaster = false;
        relaySpeed = { kbps: 0, at: now() };
        remember("tailnet");
      }
      emit("media_path_fallback", { from: path, to: next, code: error?.code || null, message: String(error?.message || error || "").slice(0, 200), position });
      settle(next, "media_error");
      clearTimer(retryTimer);
      retryTimer = setTimer(() => {
        retryTimer = null;
        void probe("after_failure");
      }, REPROBE_AFTER_FAILURE_MS);
      return next;
    },

    status: () => ({
      choice,
      enabled: lanWanted(),
      origin: listeners.lan?.origin ?? null,
      remoteOrigin: listeners.wan?.origin ?? null,
      relay,
      relayMode,
      network: current,
      permission: lastPermission,
      // The relay in place of a slower tailnet: both, in kbps, or null.
      faster: current === "relay" && relayFaster ? { relay: relaySpeed?.kbps ?? null, tailnet: speed?.kbps ?? null } : null,
      last: probes.lan,
      probes: { ...probes },
      domain,
      // At the home's own address: whether the router loops back to it.
      home: Boolean(listeners.wan?.home),
      hairpin: listeners.wan?.home ? probes.wan?.hairpin ?? null : null,
    }),
  };
}
