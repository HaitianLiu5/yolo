// Adaptive quality (ABR) for both engines (Agent Note
// 2026-10-11-adaptive-quality). The canvas engine cannot switch variants
// inside a stream, and most of Yolo's streams have one variant, so a lower
// rate is a new stream from Yolo: a rebuild with `reason: "quality"` and
// `maxVideoKbps`, at the current position. A rebuild throws the buffer away,
// so only a stream that already suffers is rebuilt, and a higher rate waits
// for the next stream (Agent Note 2026-10-21-smooth-playback-first):
//
// - Down: the measured throughput is below what the stream needs (its
//   bitrate plus 15%) while the player is stalled for 8 seconds, or while a
//   short buffer (under 20 seconds) drains for 20 seconds. The new cap leaves
//   a quarter of the measured throughput spare and is rounded down to a
//   ladder rung, and the stream is rebuilt. That rung is this item's, chosen
//   in a bad moment: it becomes where this screen's later streams on the path
//   start only once it has played 90 seconds without a stall, and not when
//   the source had nothing lower, since then it never played.
// - Up: one rung, after throughput has stayed comfortably above the next
//   rung (its bitrate × 1.6) with a healthy buffer for 90 seconds. Nothing is
//   rebuilt: the rung becomes the rate this screen's next stream on this
//   media path starts at, kept by Yolo per screen and path (the report's
//   `health.rate`) and sent with this page's own rebuilds. Another 90
//   seconds of headroom over the rung after it keeps that one instead. Since
//   nothing is rebuilt, any stream can teach it: a live one, whose buffer
//   ends at the live edge, counts as healthy while it does not stall, and a
//   stream whose bitrate its source does not name counts too.
// - Up, `eager` (the <video> engine; never the canvas engine, whose long
//   buffer is a car's way through a dead spot): a stream far below what the
//   link carries is replaced soon instead of played to its end. Ten seconds
//   of 1.6 times the headroom for a rung at least twice the cap, on a stream
//   that nearly fills its cap, rebuild it at the highest such rung; at most
//   twice an item, and not in the ten minutes after a step down. The rung is
//   kept once it has played 90 seconds without a stall, as a step down's is.
//   The rate kept after 90 seconds of headroom is then also the highest rung
//   the link carried throughout, rather than one rung more.
// - The viewport/device ceiling (capabilities.maxHeight) and the node's own
//   bitrate ceiling still apply on top: a cap only ever lowers quality.
// - Where the <video> engine's hls.js switches between a playlist's variants
//   by itself (`adaptive` samples), the variant is the browser's to choose:
//   Yolo never rebuilds such a stream for quality, and only keeps a higher
//   rate for the next one.
// - Faster than normal speed, the stream needs that much more throughput,
//   and a cap leaves that much more of it spare. A slower speed needs no
//   less: the owner can go back to normal at any moment.
// - The measurement must be current: when no download has finished for 30
//   seconds and none is in flight, the buffer drains because nothing is being
//   fetched, which a lower bitrate does not fix. And near the end (under 20
//   seconds left, or the rest of the item already buffered) no rebuild is
//   worth its pause.

// The rungs above 4000 serve the paths with a higher ceiling than the relay's
// (LAN and remote direct play): a stall there need not drop to 4 Mbps.
export const QUALITY_LADDER_KBPS = Object.freeze([400, 700, 1000, 1500, 2200, 3000, 4000, 6000, 9000, 13000]);

export const QUALITY_POLICY = Object.freeze({
  requiredHeadroom: 1.15,
  downSafety: 0.75,
  downAfterBufferingMs: 8_000,
  downAfterDrainingMs: 20_000,
  downCooldownMs: 20_000,
  lowBufferSeconds: 20,
  healthyBufferSeconds: 30,
  upHeadroom: 1.6,
  upSustainMs: 90_000,
  // No kept step up for two minutes after a step down. A step down within
  // five minutes of a step up doubles the wait for the next kept step up, to
  // at most fifteen minutes, so a link at the edge of a rung does not swing
  // between it and the next; half an hour without a step down resets it.
  upMinAfterDownMs: 120_000,
  oscillationWindowMs: 300_000,
  upMaxSustainMs: 900_000,
  penaltyResetMs: 1_800_000,
  // The eager step up (see the top of this file).
  eagerSustainMs: 10_000,
  eagerBufferSeconds: 8,
  eagerMinGain: 2,
  // A stream under this share of its cap has nothing more to give for a
  // higher one: its source's best is what plays.
  eagerFilledShare: 0.4,
  eagerPerItem: 2,
  eagerAfterDownMs: 10 * 60_000,
  // How long a step's rate, down or eagerly up, plays without a stall
  // before later streams start there.
  keepAfterMs: 90_000,
  // The monitor looks about every second, and not while paused: a longer gap
  // starts that wait over, since nothing played through it.
  steadyGapMs: 5_000,
  minSamples: 2,
  upMinSamples: 3,
  defaultAudioKbps: 128,
  // While a read-ahead fetches, a download finishes at least every segment
  // (at most 10 seconds of media) or one is in flight. Thirty seconds is
  // more than two such segments and the prefetcher's 12-second inactivity
  // timeout: past it, with nothing in flight, the estimate describes a link
  // nobody is using.
  staleSampleMs: 30_000,
  // A rebuild asks Yolo for a stream, waits for the source's prepare, and
  // plays only once 3 seconds of the new stream are buffered
  // (START_BUFFER_SECONDS); with less than this left, it costs more of the
  // item than it can save.
  minRemainingSeconds: 20,
});

const PENDING_TIMEOUT_MS = 60_000;
const MEDIA_PATHS = new Set(["lan", "tailnet", "wan", "relay"]);

const positive = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
};

const knownNumber = (value) => {
  if (value == null) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

/**
 * What the controller observes, from an engine's getStats() and the
 * playback state.
 * @param {object | null} stats
 * @param {{ buffering?: boolean, duration?: number, currentTime?: number, isLive?: boolean, playbackRate?: number }} [playback]
 */
export function qualitySample(stats, { buffering = false, duration = 0, currentTime = 0, isLive = false, playbackRate = 1 } = {}) {
  const downloads = knownNumber(stats?.hlsActiveDownloads);
  return {
    throughputKbps: Math.round((Number(stats?.bandwidth) || 0) / 1000),
    sampleCount: Number(stats?.hlsThroughputSampleCount) || 0,
    bufferedAheadSeconds: Number(stats?.hlsBufferedAheadSeconds) || 0,
    buffering: Boolean(buffering),
    // hls.js switches between the stream's own variants by itself.
    adaptive: stats?.adaptsWithinStream === true,
    sampleAgeMs: knownNumber(stats?.hlsThroughputSampleAgeMs),
    downloading: downloads == null ? null : downloads > 0,
    remainingSeconds: !isLive && Number(duration) > 0 ? Math.max(0, Number(duration) - (Number(currentTime) || 0)) : null,
    restBuffered: stats?.hlsAllRemainingSegmentsCached === true,
    playbackRate: positive(playbackRate) || 1,
  };
}

/**
 * @param {object} [options]
 * @param {() => number} [options.now]
 * @param {typeof QUALITY_POLICY} [options.policy]
 * @param {readonly number[]} [options.ladder]
 * @param {number | null} [options.chosen]  the owner's quality, kept from before (`chosen`)
 */
export function createQualityController({ now = () => Date.now(), policy = QUALITY_POLICY, ladder = QUALITY_LADDER_KBPS, chosen: kept = undefined } = {}) {
  // The device's cap (maxVideoKbps) for the stream that plays, or null for
  // the source's best within the node's ceiling. `known` turns true once a
  // stream said which applied. `path` is the media path that stream came by
  // ("lan", "tailnet", "wan", "relay"), which the cap was learned on.
  let cap = null;
  let known = false;
  let ceilingKbps = null;
  let path = null;
  // A rate kept for the next stream, a step up or a step down that worked:
  // { maxVideoKbps } (null for no cap), or null when there is none since this
  // stream started.
  let next = null;
  // The cap is a step's, down or eagerly up, that has not worked yet: this
  // item plays at it, and Yolo keeps it only when it has (`next`).
  let trial = false;
  // The owner's own cap: undefined for Auto, null for the most the path
  // carries, or kbps. Streams ask for it, and nothing goes above it; on a
  // connection that cannot carry it the steps below it still apply.
  let chosen = kept;
  let steadySince = 0;
  let observedAt = 0;
  let stream = null;
  let itemKey = null;
  let floorKbps = null;
  let pending = null;
  let pendingAt = 0;
  let bufferingSince = 0;
  let insufficientSince = 0;
  let headroomSince = 0;
  // The least throughput since headroomSince, and the same for the eager step.
  let headroomKbps = Infinity;
  let eagerSince = 0;
  let eagerKbps = Infinity;
  let eagerSteps = 0;
  let trialDirection = "down";
  let lastDownAt = -Infinity;
  let lastUpAt = -Infinity;
  let sustainMs = policy.upSustainMs;
  const history = [];

  const rungBelow = (kbps) => [...ladder].reverse().find((rung) => rung < kbps) ?? null;
  const rungAtOrBelow = (kbps) => [...ladder].reverse().find((rung) => rung <= kbps) ?? null;
  // The rate the next stream of this item on this path asks for: a kept
  // rate, else the cap this one plays with.
  const startCap = () => (next ? next.maxVideoKbps : cap);
  // The connection holds this item under the owner's own cap.
  const heldBelow = () => chosen !== undefined && known && cap != null && (chosen === null || cap < chosen);

  function note(decision) {
    history.push({ ...decision, at: now() });
    if (history.length > 10) history.shift();
    return decision;
  }

  function decide(decision) {
    pending = decision;
    pendingAt = now();
    return note(decision);
  }

  // `speed`: how many seconds of the stream play each second.
  function downTarget(throughputKbps, speed) {
    const videoKbps = stream.videoKbps;
    if (floorKbps != null && videoKbps <= floorKbps * 1.05) return null;
    const wanted = Math.floor((throughputKbps * policy.downSafety) / speed - stream.audioKbps);
    let rung = rungAtOrBelow(wanted) ?? ladder[0];
    // A step must be worth a rebuild: at least 15% below what plays now.
    if (rung >= videoKbps * 0.85) rung = rungBelow(Math.min(videoKbps * 0.85, rung));
    if (rung == null || (cap != null && rung >= cap)) return null;
    return rung;
  }

  function upTarget() {
    const from = startCap();
    if (from == null) return undefined;
    return stepsAbove(from)[0];
  }

  // The rates above `from`, lowest first. Past the ladder, or at the node's
  // ceiling: no device cap at all.
  function stepsAbove(from) {
    const top = positive(ceilingKbps);
    const rungs = ladder.filter((rung) => rung > from && (!top || rung < top) && !(chosen > 0 && rung > chosen)).map((rung) => ({ maxVideoKbps: rung, kbps: rung }));
    if (chosen > 0 && !(top && chosen >= top)) return rungs;
    return [...rungs, { maxVideoKbps: null, kbps: top || Math.max(from * 1.5, ladder.at(-1)) }];
  }

  // The highest rate above `from` that `throughputKbps` carries comfortably.
  const carried = (from, throughputKbps, speed) => stepsAbove(from)
    .filter((step) => throughputKbps >= (step.kbps + stream.audioKbps) * speed * policy.upHeadroom).at(-1);

  return {
    /** The cap this device plays with, or null (the source's best). */
    get cap() {
      return cap;
    },

    /**
     * What a request for a new stream of this item should say: a number,
     * null for no cap, or undefined when this page has not learned it yet
     * or learned it on another media path than `requestPath` (Yolo then
     * uses what it keeps for this screen and that path). A kept step up
     * counts: the next stream starts there.
     * @param {string | null} [requestPath] the path the request names
     */
    requestCap(requestPath = undefined) {
      const moved = requestPath !== undefined && path && requestPath !== path;
      if (chosen !== undefined && (moved || !heldBelow())) return chosen;
      if (!known || moved) return undefined;
      return startCap();
    },

    /** The owner's quality: undefined for Auto, null for the highest, or a cap in kbps. */
    get chosen() {
      return chosen;
    },

    /** The rungs the owner may choose: those under the playing path's ceiling, and the one they chose. */
    get choices() {
      return ladder.filter((rung) => !positive(ceilingKbps) || rung < ceilingKbps || rung === chosen);
    },

    /** Whether the connection holds this item under the owner's quality. */
    get heldBelow() {
      return heldBelow();
    },

    /** The playing stream, as its source describes it: { original, width, height, videoKbps }, or null. */
    get stream() {
      return stream && { original: stream.original, width: stream.width, height: stream.height, videoKbps: stream.videoKbps };
    },

    /**
     * The owner chose a quality. A cap is a new stream the caller asks for;
     * Auto goes on from what plays.
     * @param {number | null | undefined} value
     */
    choose(value) {
      chosen = value;
      pending = null;
      next = null;
      trial = false;
      insufficientSince = 0;
      headroomSince = 0;
      eagerSince = 0;
      if (value !== undefined) {
        known = true;
        cap = value;
      }
    },

    /**
     * The rate of a step down whose stream has not loaded, or undefined. A
     * request in place of that stream, whose `load` may have been lost, asks
     * for it, since Yolo keeps a step down only once it has worked.
     */
    get stepDownCap() {
      return pending?.direction === "down" ? pending.maxVideoKbps : undefined;
    },

    /**
     * The rate this screen's next stream on the playing stream's path
     * starts at, for the report's `health.rate`, while a rate kept since
     * this stream started has not started a stream yet: { path, kbps } (kbps
     * null for no cap), or null.
     */
    rate() {
      return next && path ? { path, kbps: next.maxVideoKbps } : null;
    },

    /**
     * A new stream started. `limits` is what the node applied
     * ({ maxVideoKbps, ceilingKbps, capped }); `profile` is the source's
     * description of the stream (videoKbps, audioKbps); `path` the media
     * path it came by.
     */
    load({ profile = null, limits = null, isLive = false, key = null, path: streamPath = null } = {}) {
      const capBefore = cap;
      const sameItem = key === itemKey;
      if (limits && typeof limits === "object") {
        known = true;
        ceilingKbps = positive(limits.ceilingKbps) || ceilingKbps;
        cap = limits.capped ? positive(limits.maxVideoKbps) || null : null;
      }
      path = MEDIA_PATHS.has(streamPath) ? streamPath : null;
      next = null;
      if (!sameItem) {
        floorKbps = null;
        eagerSteps = 0;
      }
      itemKey = key;
      stream = {
        videoKbps: positive(profile?.videoKbps),
        audioKbps: positive(profile?.audioKbps) || policy.defaultAudioKbps,
        isLive: Boolean(isLive),
        // The source's own video: no higher cap brings a better one.
        original: profile?.original === true,
        width: positive(profile?.width),
        height: positive(profile?.height),
        startedAt: now(),
      };
      // The source had nothing lower: do not ask again for this item.
      const steppedDown = pending?.direction === "down";
      const nothingLower = steppedDown && stream.videoKbps && stream.videoKbps >= pending.fromVideoKbps * 0.95;
      if (nothingLower) floorKbps = stream.videoKbps;
      // A step down's stream tries its rate, and so does a new stream of the
      // item at that rate (a seek's, a recovery's).
      const steppedUp = pending?.direction === "up";
      trial = sameItem && (steppedUp || (steppedDown ? cap != null && !nothingLower : trial && cap === capBefore));
      if (steppedUp || steppedDown) trialDirection = steppedUp ? "up" : "down";
      pending = null;
      bufferingSince = 0;
      insufficientSince = 0;
      headroomSince = 0;
      headroomKbps = Infinity;
      eagerSince = 0;
      eagerKbps = Infinity;
      steadySince = 0;
      observedAt = 0;
    },

    /** The request for the last decision failed; try again later. */
    abandon() {
      const failed = pending;
      pending = null;
      // A failed step down may be asked for again in 10 seconds.
      if (failed?.direction === "down") lastDownAt = now() - policy.downCooldownMs + 10_000;
    },

    /**
     * One look at the network, about every second. `sampleAgeMs` (how
     * long ago the newest throughput sample finished), `downloading`,
     * `remainingSeconds` and `restBuffered` are left out (null) by an engine
     * that does not know them; each rule that needs one then applies as if
     * it did not exist. `stallsOnly` holds a step down until playback
     * stalls (a new stream would close the system's fullscreen player). `eager`
     * lets a step up replace a stream far below what the link carries.
     * A step down is a rebuild the caller asks Yolo for (`rebuild: true`);
     * a step up, or a step down's rate that has worked (`why: "sustained"`),
     * is kept for the next stream (`rebuild: false`).
     * @param {{ throughputKbps: number, sampleCount: number, bufferedAheadSeconds: number,
     *   buffering: boolean, adaptive?: boolean, sampleAgeMs?: number | null, downloading?: boolean | null,
     *   remainingSeconds?: number | null, restBuffered?: boolean, playbackRate?: number, stallsOnly?: boolean, eager?: boolean }} sample
     * @returns {null | { direction: "down" | "up", rebuild: boolean, maxVideoKbps: number | null, fromVideoKbps: number,
     *   throughputKbps: number, mediaKbps: number, why: string, path?: string | null }}
     */
    observe({
      throughputKbps = 0, sampleCount = 0, bufferedAheadSeconds = 0, buffering = false, adaptive = false,
      sampleAgeMs = null, downloading = null, remainingSeconds = null, restBuffered = false, playbackRate = 1, stallsOnly = false, eager = false,
    } = {}) {
      const t = now();
      if (buffering) bufferingSince ||= t;
      else bufferingSince = 0;
      if (buffering || t - observedAt > policy.steadyGapMs) steadySince = t;
      observedAt = t;
      if (t - lastDownAt > policy.penaltyResetMs) sustainMs = policy.upSustainMs;
      // A requested stream that never came is given up after a minute.
      if (pending && t - pendingAt > PENDING_TIMEOUT_MS) pending = null;
      if (!stream || pending) return null;
      // Near the end, or with the rest of the item buffered, a new stream
      // only costs a pause, and the estimate soon goes stale.
      const remaining = remainingSeconds == null ? NaN : Number(remainingSeconds);
      if (restBuffered === true || (Number.isFinite(remaining) && remaining < policy.minRemainingSeconds)) {
        insufficientSince = 0;
        headroomSince = 0;
        return null;
      }
      // No download finished for a while and none in flight: nothing is
      // being fetched, so the estimate says nothing about the link now.
      const age = sampleAgeMs == null ? NaN : Number(sampleAgeMs);
      const stale = Number.isFinite(age) && age > policy.staleSampleMs && downloading === false;
      const throughput = positive(throughputKbps);
      const samples = positive(sampleCount);
      const buffered = positive(bufferedAheadSeconds);
      const mediaKbps = stream.videoKbps + stream.audioKbps;
      const speed = Math.max(1, positive(playbackRate) || 1);

      // --- Down: a new stream now, never for a stream the browser adapts, a
      // live one, or one whose bitrate is unknown ---
      const insufficient = !stream.isLive && stream.videoKbps > 0 && !adaptive && !stale && samples >= policy.minSamples && throughput > 0
        && throughput < mediaKbps * speed * policy.requiredHeadroom
        && (buffering || buffered < policy.lowBufferSeconds);
      if (insufficient) insufficientSince ||= t;
      else insufficientSince = 0;
      const stalledLongEnough = buffering && bufferingSince && t - bufferingSince >= policy.downAfterBufferingMs;
      const drainedLongEnough = !stallsOnly && insufficientSince && t - insufficientSince >= policy.downAfterDrainingMs;
      if (insufficient && (stalledLongEnough || drainedLongEnough) && t - lastDownAt >= policy.downCooldownMs) {
        const target = downTarget(throughput, speed);
        if (target != null) {
          if (t - lastUpAt < policy.oscillationWindowMs) sustainMs = Math.min(policy.upMaxSustainMs, sustainMs * 2);
          lastDownAt = t;
          headroomSince = 0;
          next = null;
          return decide({
            direction: "down", rebuild: true, maxVideoKbps: target, fromVideoKbps: stream.videoKbps, throughputKbps: Math.round(throughput),
            mediaKbps, why: stalledLongEnough ? "stalled" : "draining",
          });
        }
      }

      // --- A step down that worked: kept for the next stream --------------
      if (trial && t - steadySince >= policy.keepAfterMs) {
        trial = false;
        next = { maxVideoKbps: cap };
        return note({
          direction: trialDirection, rebuild: false, maxVideoKbps: cap, fromVideoKbps: stream.videoKbps, throughputKbps: Math.round(throughput),
          mediaKbps, why: "sustained", path,
        });
      }

      // --- Up now, eagerly: a stream far below what the link carries -------
      const fast = eager && !stallsOnly && !adaptive && !stream.isLive && !stream.original && !stale && !buffering && cap != null
        && samples >= policy.upMinSamples && buffered >= policy.eagerBufferSeconds
        && stream.videoKbps >= cap * policy.eagerFilledShare
        && eagerSteps < policy.eagerPerItem && t - lastDownAt >= policy.eagerAfterDownMs;
      eagerKbps = fast ? Math.min(eagerKbps, throughput) : Infinity;
      const leap = fast ? carried(cap, eagerKbps, speed) : null;
      if (leap && leap.kbps >= cap * policy.eagerMinGain) {
        eagerSince ||= t;
        if (t - eagerSince >= policy.eagerSustainMs) {
          eagerSteps += 1;
          lastUpAt = t;
          next = null;
          return decide({
            direction: "up", rebuild: true, maxVideoKbps: leap.maxVideoKbps, fromVideoKbps: stream.videoKbps, throughputKbps: Math.round(throughput),
            mediaKbps, why: "far_below", path,
          });
        }
      } else {
        // The next second starts over, from what it measures alone.
        eagerSince = 0;
        eagerKbps = Infinity;
      }

      // --- Up: kept for the next stream, from any stream ------------------
      const up = upTarget();
      if (!up) {
        headroomSince = 0;
        return null;
      }
      const comfortable = !stale && samples >= policy.upMinSamples && !buffering
        && (stream.isLive || buffered >= policy.healthyBufferSeconds)
        && throughput >= (up.kbps + stream.audioKbps) * speed * policy.upHeadroom;
      if (!comfortable) {
        headroomSince = 0;
        headroomKbps = Infinity;
        return null;
      }
      headroomSince ||= t;
      headroomKbps = Math.min(headroomKbps, throughput);
      if (t - headroomSince < sustainMs || t - stream.startedAt < sustainMs || t - lastDownAt < policy.upMinAfterDownMs) return null;
      const kept = (eager && carried(startCap(), headroomKbps, speed)) || up;
      headroomSince = 0;
      headroomKbps = Infinity;
      lastUpAt = t;
      trial = false;
      next = { maxVideoKbps: kept.maxVideoKbps };
      return note({
        direction: "up", rebuild: false, maxVideoKbps: kept.maxVideoKbps, fromVideoKbps: stream.videoKbps, throughputKbps: Math.round(throughput),
        mediaKbps, why: "headroom", path,
      });
    },

    /** For telemetry and /diag. */
    snapshot() {
      return {
        cap,
        chosen,
        known,
        ceilingKbps,
        path,
        next: next ? next.maxVideoKbps : undefined,
        trial,
        floorKbps,
        videoKbps: stream?.videoKbps ?? null,
        audioKbps: stream?.audioKbps ?? null,
        pending: pending ? { direction: pending.direction, maxVideoKbps: pending.maxVideoKbps } : null,
        history: history.map((entry) => ({ ...entry })),
      };
    },
  };
}
