import { readFileSync } from "node:fs";
import { Hono } from "hono";
import {
  acceptsProtocol,
  errorBody,
  LOAD_REASONS,
  mediaPath,
  NODE_PROTOCOL,
  normalizeCapabilities,
  normalizeSource,
  OWNER_PROFILE,
  sourceKey,
  PROTOCOL_HEADER,
  requestProtocol,
  selectTracks,
  toYoloError,
  verifyNodeRequest,
  YoloError,
} from "@useyolo/core";
import { createAgentRegistry, normalizeAgentRequest } from "./agents.js";
import { createFrames } from "./media/frames.js";
import { createCommentStore } from "./comments.js";
import { playable } from "./media/playable.js";
import { createOwnerCodes } from "./owner-code.js";
import { createThumbnails } from "./thumbnails.js";
import { createTranscripts, searchCues, sliceCues } from "./transcripts.js";
import { createVoiceInput } from "./voice.js";
import { createWarmer, WARM_MAX_SOURCES } from "./warm.js";
import { createMetadata } from "./metadata.js";
import { createFeed } from "./feed.js";
import { createHome } from "./home.js";
import { speedResponse } from "./edge.js";

// The node's internal API (Agent Note 2026-10-07-node-internal-api). Only the
// control plane calls it, through Workers VPC; every request must also carry a
// valid NODE_SECRET signature (defense in depth). Media (/m/{token}/…) is the
// exception: the control plane passes it through, and the media token in the
// path is the credential (media/pipeline.js).

// Yolo's one version: the repository's package.json, which every package
// matches (Agent Note 2026-10-13-versions-and-releases).
export const NODE_VERSION = JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf8")).version;

const ids = (list) => (Array.isArray(list) ? list.map(String) : []);

const SESSION_ID = /^[A-Za-z0-9_-]{1,64}$/;
// A share link's id (Agent Note 2026-10-20-share-links).
const SHARE_ID = /^shr_[A-Za-z0-9_-]{1,64}$/;

// The prepare context's chooseTracks
// (Agent Note 2026-10-11-node-media-pipeline): an explicit choice wins;
// otherwise the user's saved preferences for this source, then the latest
// choice on any source (the `default` row), matched by language.
export function trackChooser({ preferences = {}, subtitles, audio } = {}) {
  const saved = preferences?.saved ?? null;
  const fallback = preferences?.fallback ?? null;
  return (available = {}) => {
    const subtitleTracks = available.subtitles || [];
    const audioTracks = available.audio || [];
    const has = (tracks, id) => tracks.some((track) => String(track.id) === String(id));
    const chosenSubtitles = Array.isArray(subtitles)
      ? ids(subtitles).filter((id) => has(subtitleTracks, id))
      : (selectTracks({ saved: saved?.subtitles ?? null, fallback: fallback?.subtitles ?? null, available: subtitleTracks }) || []).map((track) => String(track.id));
    let chosenAudio = null;
    if (audio != null) {
      chosenAudio = has(audioTracks, audio) ? String(audio) : null;
    } else if (audio === undefined) {
      const preference = saved ? saved.audio : fallback?.audio;
      const match = preference ? selectTracks({ saved: saved ? [preference] : null, fallback: saved ? null : [preference], available: audioTracks }) : null;
      chosenAudio = match?.[0] ? String(match[0].id) : null;
    }
    return { subtitles: chosenSubtitles, audio: chosenAudio };
  };
}

function baseApp(secret) {
  if (!secret) throw new Error("NODE_SECRET is required");
  const app = new Hono();
  app.onError((error, c) => {
    const yolo = toYoloError(error);
    if (yolo.code === "internal") console.error("node request failed", error);
    return c.json(errorBody(yolo), yolo.status);
  });
  app.notFound((c) => c.json(errorBody(new YoloError("not_found", "No such endpoint")), 404));
  return app;
}

const requireSignature = (secret) => async (c, next) => {
  const url = new URL(c.req.url);
  const body = ["GET", "HEAD"].includes(c.req.method) ? "" : await c.req.raw.clone().text();
  const ok = await verifyNodeRequest(secret, {
    method: c.req.method,
    path: url.pathname + url.search,
    body,
    headers: c.req.raw.headers,
  });
  if (!ok) return c.json(errorBody(new YoloError("unauthorized", "Bad or missing request signature")), 401);
  await next();
};

// After the signature: the control plane's protocol must be this node's or
// the one before (NODE_PROTOCOL in @useyolo/core). A mismatch names both
// sides, so the owner knows which one to upgrade.
const requireProtocol = async (c, next) => {
  const protocol = requestProtocol(c.req.header(PROTOCOL_HEADER));
  if (protocol === null || !acceptsProtocol(protocol)) {
    const behind = protocol !== null && protocol < NODE_PROTOCOL;
    const message = `This media node runs Yolo ${NODE_VERSION} (internal protocol ${NODE_PROTOCOL}, accepting ${NODE_PROTOCOL - 1} and ${NODE_PROTOCOL}); the control plane speaks protocol ${protocol ?? "?"}. `
      + (behind ? "Deploy the control plane from the same release (npm run yolo -- upgrade)." : "Upgrade the media node to the control plane's release (npm run yolo -- upgrade).");
    return c.json(errorBody(new YoloError("node_offline", message, { retryable: false })), 503);
  }
  await next();
};

// The owner's match for an item, as the control plane passes it:
// { plugin, candidate } or { none: true } (Agent Note 2026-10-25-metadata-plugins).
// Titles one request may ask for in a screen's language.
const MAX_TITLES = 200;

function matchQuery(c) {
  const raw = c.req.query("match");
  if (!raw) return null;
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new YoloError("invalid_request", "match must be JSON");
  }
  if (value?.none === true) return { none: true };
  if (typeof value?.plugin === "string" && value.candidate && typeof value.candidate === "object") return { plugin: value.plugin, candidate: value.candidate };
  throw new YoloError("invalid_request", "match is { plugin, candidate } or { none: true }");
}

// The Source of a library item id, `<plugin>:<local id>`.
function libraryItemSource(itemId) {
  const at = String(itemId).indexOf(":");
  if (at < 1) throw new YoloError("invalid_request", "An item id is the plugin, a colon, and its id");
  return normalizeSource({ plugin: itemId.slice(0, at), id: itemId.slice(at + 1) });
}

// A Source passed as JSON in the query string (`?source=`).
function sourceQuery(c) {
  try {
    return normalizeSource(JSON.parse(c.req.query("source") || "null"));
  } catch (error) {
    throw error instanceof YoloError ? error : new YoloError("invalid_request", "source must be a Source JSON object");
  }
}

// A transcript page is at most this many characters, so one answer stays a
// few thousand tokens.
const TRANSCRIPT_MAX_CHARS = 20_000;
const TRANSCRIPT_DEFAULT_CHARS = 6_000;

const json = async (c) => {
  try {
    return await c.req.json();
  } catch {
    throw new YoloError("invalid_request", "Request body must be JSON");
  }
};

// `plugins` is the plugin host from loadPlugins(): its source registry
// answers every source and library call, and its status goes into /health.
// `media` is the delivery pipeline (media/pipeline.js).
// The lowest cap a device may ask for; below it nothing is watchable.
const MIN_VIDEO_KBPS = 200;

// The bitrate a stream may use: the node's ceiling for its media path
// (LAN_MAX_VIDEO_KBPS on the LAN path, TAILNET_MAX_VIDEO_KBPS on the
// tailnet, WAN_MAX_VIDEO_KBPS on remote direct play, STREAM_MAX_VIDEO_BITRATE_KBPS on the relay through Cloudflare),
// lowered by the device's adaptive-quality cap when the Hub passes one
// (Agent Note 2026-10-11-adaptive-quality).
function effectiveLimits(requested, ceilingKbps) {
  const cap = Number(requested?.maxVideoKbps);
  const maxVideoKbps = Number.isFinite(cap) && cap > 0
    ? Math.max(MIN_VIDEO_KBPS, Math.min(ceilingKbps, Math.floor(cap)))
    : ceilingKbps;
  return { maxVideoKbps, ceilingKbps, capped: maxVideoKbps < ceilingKbps };
}

// `lan`, `tailnet`, and `wan` are the media listeners (lan.js, tailnet.js, wan.js), or null on a
// node without them.
// `comments` is the node's comment store (comments.js), which the media
// pipeline shares. `metadataCacheDir` keeps identifications and lookups
// (metadata.js), in `metadataLanguage`.
export function createNodeApp({
  secret, plugins, media, lan = null, tailnet = null, wan = null, ownerCodes = createOwnerCodes(), startedAt = Date.now(), frames = null,
  comments = createCommentStore({ sources: plugins.sources }), metadataCacheDir = null, metadataLanguage = "en", logger = console,
  pluginManager = null, feed = createFeed({ sources: plugins.sources, logger }),
}) {
  const app = baseApp(secret);
  app.use("/internal/*", requireSignature(secret));
  app.use("/internal/*", requireProtocol);
  const sources = plugins.sources;
  const transcripts = createTranscripts({ sources, media });
  const ceilingKbps = media?.maxVideoKbps ?? 4800;
  const egress = plugins.egress ?? null;
  const pictures = frames ?? createFrames({ sources, media, maxVideoKbps: ceilingKbps, ...(egress ? { fetchImpl: egress.fetch, proxyFor: egress.proxyFor } : {}) });
  if (pictures.preview) media?.setPreviews?.(pictures.preview);
  const v1 = new Hono();
  const warmer = createWarmer({ sources });
  const metadata = plugins.metadata
    ? createMetadata({ registry: plugins.metadata, sources, models: plugins.models?.forPlugin("metadata") ?? null, cacheDir: metadataCacheDir, language: metadataLanguage, logger })
    : null;

  // What a play asks of a source: the device's capabilities, and the limits
  // of the media path it gets. `path` asks for a media path (Agent Note
  // 2026-10-13-media-off-the-worker): a direct one applies only while its
  // listener serves, and the stream then says the listener's origin;
  // anything else is the relay. A source plugin sees `network` "lan" on the
  // LAN path and "tunnel" on every other.
  const listeners = { lan, tailnet, wan };
  function playRequest({ capabilities, viewport = null, reason = "play", tracks = {}, limits = null, path: asked = "relay" }) {
    const path = Object.hasOwn(listeners, asked) && listeners[asked]?.ready() ? asked : "relay";
    const applied = effectiveLimits(limits, listeners[path]?.maxVideoKbps ?? ceilingKbps);
    return { capabilities: normalizeCapabilities(capabilities), viewport, reason, tracks, limits: applied, network: path === "lan" ? "lan" : "tunnel", path };
  }

  // Resolve a source with its plugin and serve it in session `sessionId`.
  // With `share`, the session is a friend's for that share link, admitted
  // before the source resolves anything (Agent Note 2026-10-20-share-links).
  async function openMedia({ sessionId, mediaToken, source, capabilities, viewport = null, startTime = null, reason = "play", tracks = {}, limits = null, path: asked = "relay", share = null, replaces = null }) {
    if (!media) throw new YoloError("resolve_failed", "This node has no media pipeline");
    if (share) media.admitShare({ share, replaces, sessionId });
    const request = playRequest({ capabilities, viewport, reason, tracks, limits, path: asked });
    const { path, limits: applied } = request;
    const descriptor = await sources.prepare(source, {
      capabilities: request.capabilities,
      viewport,
      startTime,
      reason,
      limits: { maxVideoKbps: applied.maxVideoKbps },
      network: request.network,
      playable: (description) => playable(description, { capabilities: request.capabilities, limits: applied }),
      chooseTracks: trackChooser(tracks),
    });
    const stream = await media.open({ sessionId, mediaToken, source, descriptor, request, share });
    // The comments where playback starts, read while the device loads.
    if (stream.comments) comments.prefetch(source, Number(stream.startTime) || 0);
    // The show and season the item belongs to, for the owner's history; a
    // friend's share link gets none.
    const parents = share ? [] : descriptor.parents;
    // The work's title when the caches already hold a match, else the
    // identification queued; never waited for (Agent Note 2026-10-25-metadata-plugins).
    const named = metadata && !share
      ? await metadata.describe(source, { title: stream.title ?? null }, () => sources.details(source)).catch(() => null)
      : null;
    return {
      ...stream,
      ...(named?.title ? { title: named.title } : {}),
      network: path,
      origin: path === "relay" ? null : listeners[path].origin(),
      ...(parents.length ? { parents } : {}),
    };
  }

  // Bytes a screen times through the relay, as the tailnet's listener has
  // them at /edge/speed (Agent Note 2026-10-13-media-off-the-worker).
  v1.get("/speed", (c) => speedResponse(c.req.query("bytes")));

  v1.get("/health", async (c) => {
    return c.json({
      version: NODE_VERSION,
      protocol: NODE_PROTOCOL,
      uptime: Math.floor((Date.now() - startedAt) / 1000),
      media: media ? media.status() : null,
      comments: comments.status(),
      sources: await sources.health(),
      plugins: plugins.status(),
      ...(plugins.models ? { models: await plugins.models.status() } : {}),
      ...(metadata?.available() ? { metadata: await metadata.status() } : {}),
      lan: lan ? lan.status() : null,
      tailnet: tailnet ? tailnet.status() : null,
      wan: wan ? wan.status() : null,
      egress: egress?.status() ?? null,
    });
  });

  // --- LAN listener (Agent Note 2026-10-12-lan-direct-play) ---------------
  // The control plane names the listener and allows its page's origin; the
  // answer carries a certificate request for that name. The chain it then
  // obtains is installed without a restart.
  const requireLan = () => {
    if (!lan) throw new YoloError("not_found", "This node has no LAN listener");
    return lan;
  };
  v1.put("/lan", async (c) => c.json(await requireLan().configure(await json(c))));
  v1.put("/lan/certificate", async (c) => c.json(await requireLan().install(await json(c))));

  // --- Tailnet listener (Agent Note 2026-12-26-tailnet-direct-play) --------
  // The same on the machine's Tailscale address. The control plane reads the
  // status first: `address: null` without Tailscale, and it names nothing.
  const requireTailnet = () => {
    if (!tailnet) throw new YoloError("not_found", "This node has no tailnet listener");
    return tailnet;
  };
  v1.get("/tailnet", (c) => c.json(requireTailnet().status()));
  v1.put("/tailnet", async (c) => c.json(await requireTailnet().configure(await json(c))));
  v1.put("/tailnet/certificate", async (c) => c.json(await requireTailnet().install(await json(c))));

  // --- Remote listener (Agent Note 2026-10-13-media-off-the-worker) --------
  // The same for the remote name, with `enabled`: the owner's remote access
  // switch. Turned off, the listener stops and the router mapping goes.
  // Without a domain, `certificate: "ip"` and `acmeDirectory` instead of a
  // name: the node certifies the home's public address itself and answers
  // its status, with no certificate request (wan.js).
  const requireWan = () => {
    if (!wan) throw new YoloError("not_found", "This node has no remote listener");
    return wan;
  };
  v1.put("/wan", async (c) => c.json(await requireWan().configure(await json(c))));
  v1.put("/wan/certificate", async (c) => c.json(await requireWan().install(await json(c))));

  // A URL becomes a Source when the first source plugin claims it.
  v1.post("/claim", async (c) => c.json({ source: await sources.claim((await json(c)).url) }));

  // { source } or { url }; returns the (claimed) source with its metadata.
  v1.post("/metadata", async (c) => {
    const input = await json(c);
    const source = input.source ? normalizeSource(input.source) : await sources.claim(input.url);
    const described = await sources.describe(source);
    return c.json({ source, ...(metadata ? await metadata.describe(source, described, () => sources.details(source)) : described) });
  });

  v1.get("/tracks", async (c) => c.json(await sources.tracks(sourceQuery(c))));

  // The run an item belongs to, from it on: what plays after it when the
  // queue is empty (Agent Note 2026-10-23-up-next).
  v1.get("/sequence", async (c) => c.json({ sequence: await sources.sequence(sources.require(sourceQuery(c))) }));

  // --- What agents read about an item (Agent Note 2026-10-07-remote-mcp-server)
  // The source's details merged with the work it was matched to
  // (Agent Note 2026-10-25-metadata-plugins).
  v1.get("/details", async (c) => {
    const source = sources.require(sourceQuery(c));
    const own = await sources.details(source);
    return c.json(metadata ? await metadata.details(source, own, { match: matchQuery(c), language: c.req.query("language") || null }) : own);
  });
  // Listed items' titles in a screen's language, from what the node already
  // knows; the rest are looked up in the background.
  v1.post("/titles", async (c) => {
    const input = await json(c);
    const items = (Array.isArray(input.items) ? input.items : []).slice(0, MAX_TITLES).map((item) => ({ source: normalizeSource(item?.source), title: String(item?.title ?? ""), kind: item?.kind ?? null, about: item?.about && typeof item.about === "object" ? item.about : null }));
    if (typeof input.language !== "string" || !input.language) throw new YoloError("invalid_request", "language is required");
    return c.json(metadata ? await metadata.titles(items, input.language) : { titles: items.map(() => null), pending: false });
  });
  v1.get("/metadata/search", async (c) => c.json(metadata
    ? await metadata.search({ query: c.req.query("q"), kind: c.req.query("kind") || null, year: c.req.query("year") || null, limit: c.req.query("limit") })
    : { results: [] }));
  v1.get("/chapters", async (c) => c.json(await sources.chapters(sources.require(sourceQuery(c)))));
  // Timed comments between `start` and `end` seconds (Agent Note
  // 2026-10-13-danmaku); devices read them from their media session.
  // `supported: false` when the source has no comments().
  v1.get("/comments", async (c) => {
    const source = sources.require(sourceQuery(c));
    const start = Math.max(0, Number(c.req.query("start")) || 0);
    const end = Number.isFinite(Number(c.req.query("end"))) ? Number(c.req.query("end")) : start + 60;
    if (!sources.hasComments(source)) return c.json({ available: false, supported: false, start, end, complete: true, comments: [] });
    return c.json(await comments.get(source, { start, end }));
  });
  // { source, sessionId?, track?, language?, selected?, from?, to?, maxChars? }
  // → a page of cues as "m:ss text" lines; with `query` (and `limit?`), the
  // cues where it is said. `sessionId` is the session playing this item now,
  // whose subtitle text is read first.
  v1.post("/transcript", async (c) => {
    const input = await json(c);
    const { track, cues } = await transcripts.cues({
      source: input.source,
      sessionId: input.sessionId ?? null,
      track: input.track ?? null,
      language: input.language ?? null,
      selected: Array.isArray(input.selected) ? input.selected : [],
    });
    const last = cues.at(-1)?.end ?? 0;
    if (input.query != null) {
      const matches = searchCues(cues, input.query, { limit: input.limit });
      return c.json({ track, query: String(input.query), matches });
    }
    const maxChars = Math.min(TRANSCRIPT_MAX_CHARS, Math.max(500, Math.floor(Number(input.maxChars) || TRANSCRIPT_DEFAULT_CHARS)));
    const from = Math.max(0, Number(input.from) || 0);
    const to = input.to == null || !Number.isFinite(Number(input.to)) ? null : Math.max(from, Number(input.to));
    const page = sliceCues(cues, { from, to: to ?? Infinity, maxChars });
    return c.json({ track, from, to: page.nextFrom ?? to ?? last, ...page, length: last });
  });

  v1.post("/playlists/expand", async (c) => c.json(await sources.expand((await json(c)).url)));

  // --- Library -------------------------------------------------------------
  v1.get("/library", async (c) => c.json(await sources.libraries()));
  // Items whose source does not know the work show the work they were
  // matched to (Agent Note 2026-10-25-metadata-plugins).
  const matched = async (items) => (metadata ? metadata.listing(items, libraryItemSource) : items);
  // What the home is built from (home.js) stays out of the other listings.
  const brief = ({ about: _about, backdrop: _backdrop, ...item }) => item;
  const listed = async (items) => (await matched(items)).map(brief);
  v1.get("/library/search", async (c) => {
    const found = await sources.search(c.req.query("q"), { type: c.req.query("type") || null, limit: c.req.query("limit") });
    return c.json({ ...found, results: await listed(found.results) });
  });
  v1.get("/library/items/:id/children", async (c) => {
    const found = await sources.children(c.req.param("id"));
    return c.json({ ...found, ...(found.parent ? { parent: brief(found.parent) } : {}), items: await listed(found.items) });
  });
  v1.get("/library/items/:id/artwork", async (c) => {
    const variant = c.req.query("variant");
    const upstream = metadata?.isVariant(variant)
      ? await metadata.image(libraryItemSource(c.req.param("id")), variant)
      : await sources.artwork(c.req.param("id"), variant);
    return new Response(upstream.body, {
      headers: { "content-type": upstream.headers.get("content-type") || "image/jpeg" },
    });
  });
  const home = createHome({ sources, listed: matched, logger });
  v1.post("/home/rows", async (c) => c.json(await home.rows(await json(c))));
  v1.get("/library/rows/:type", async (c) => {
    const row = await sources.row(c.req.param("type"));
    const items = (await matched(row.items)).map((item) => ({ ...brief(item), ...(item.about?.addedAt ? { addedAt: item.about.addedAt } : {}) }));
    return c.json({ ...row, items });
  });
  v1.get("/library/:libraryId/items", async (c) => {
    const page = await sources.items(c.req.param("libraryId"), { offset: c.req.query("offset"), limit: c.req.query("limit") });
    return c.json({ ...page, items: await listed(page.items) });
  });

  // A thumbnail on another host, fetched here so that no image server sees a
  // screen's address; only public http(s) addresses (thumbnails.js).
  const thumbnails = createThumbnails();
  v1.get("/thumbnail", async (c) => {
    const { type, body } = await thumbnails.get(c.req.query("url"));
    return new Response(body, { headers: { "content-type": type, "cache-control": "private, max-age=86400" } });
  });

  // --- Sessions ------------------------------------------------------------
  // A device gets a stream from the media pipeline. Re-preparing an existing sessionId rebuilds that session (node restarts,
  // track changes that need a new stream).
  // A friend's stream from a share link (Agent Note 2026-10-20-share-links)
  // carries the link's id, `share`, and the friend's session it `replaces`,
  // if any; the owner's never do, and their replaced sessions the Hub stops.
  v1.post("/prepare", async (c) => {
    const input = await json(c);
    const source = sources.require(input.source);
    const sessionId = String(input.sessionId || "");
    if (!SESSION_ID.test(sessionId)) throw new YoloError("invalid_request", "sessionId is required");
    const share = input.share ?? null;
    if (share !== null && !(typeof share === "string" && SHARE_ID.test(share))) throw new YoloError("invalid_request", "share must be a share link id");
    const replaces = share === null ? null : input.replaces ?? null;
    if (replaces !== null && !(typeof replaces === "string" && SESSION_ID.test(replaces))) throw new YoloError("invalid_request", "replaces must be a session id");
    const startTime = input.startTime == null ? null : Math.max(0, Number(input.startTime) || 0);
    const reason = LOAD_REASONS.includes(input.reason) ? input.reason : "play";
    return c.json(await openMedia({
      sessionId,
      mediaToken: input.mediaToken,
      source,
      capabilities: input.capabilities,
      viewport: input.viewport ?? null,
      startTime,
      reason,
      tracks: input.tracks ?? {},
      limits: input.limits ?? null,
      path: mediaPath(input.network) ?? "relay",
      share,
      replaces,
    }));
  });
  // Resolve ahead (Agent Note 2026-10-07-node-internal-api): the first few
  // items a device's home screen offers go to their source plugins' warm(),
  // in the background and one at a time, with the context a prepare for
  // that device would get, so a tap on one does not wait for the source.
  v1.post("/warm", async (c) => {
    const input = await json(c);
    const request = playRequest({ capabilities: input.capabilities, viewport: input.viewport ?? null, limits: input.limits ?? null, path: mediaPath(input.network) ?? "relay" });
    const listed = (Array.isArray(input.sources) ? input.sources : []).slice(0, WARM_MAX_SOURCES);
    // Where an item would start, by source key, for another screen's session
    // to continue (Agent Note 2026-10-31-screen-sessions).
    const startTimes = input.startTimes && typeof input.startTimes === "object" ? input.startTimes : {};
    let warming = 0;
    for (const raw of listed) {
      let source;
      try {
        source = normalizeSource(raw);
      } catch {
        continue;
      }
      const startTime = Number(startTimes[sourceKey(source)]);
      if (sources.canWarm(source) && warmer.add(source, { ...request, startTime: startTime > 0 ? startTime : null })) warming += 1;
    }
    return c.json({ warming });
  });
  // What Yolo finds by itself (Agent Note 2026-11-04-living-home-and-media-pool):
  // each profile's digest from the control plane → the interests its plays
  // propose, and the rows of a home.
  v1.post("/feed/digest", async (c) => c.json(feed.digest((await json(c)).profiles)));
  v1.get("/feed/rows", (c) => c.json(feed.rows(c.req.query("profile") || OWNER_PROFILE, { limit: Number(c.req.query("limit")) || undefined })));
  v1.post("/sessions/:id/stop", async (c) => c.json(media ? await media.stop(c.req.param("id")) : { ok: true }));
  // A revoked share link (Agent Note 2026-10-20-share-links): its friends'
  // sessions stop → { stopped }.
  v1.delete("/shares/:id", async (c) => {
    const share = c.req.param("id");
    if (!SHARE_ID.test(share)) throw new YoloError("invalid_request", "Not a share link id");
    return c.json(media ? media.stopShare(share) : { stopped: 0 });
  });
  // Text subtitles switch inside the stream; burned-in subtitles and audio
  // need a new stream, rebuilt in the same session at `position`.
  v1.post("/sessions/:id/tracks", async (c) => {
    const id = c.req.param("id");
    const input = await json(c);
    sources.require(input.source);
    const session = media?.session(id);
    if (!session) throw new YoloError("not_found", `Session ${id} is not active on this node`);
    const current = media.present(id).tracks;
    const wantSubtitles = input.subtitles === undefined ? current.selected.subtitles : ids(input.subtitles);
    const wantAudio = input.audio === undefined ? current.selected.audio : input.audio;
    const burned = (list) => list.some((trackId) => current.subtitles.find((track) => track.id === trackId)?.delivery === "burn");
    const audioChanged = input.audio !== undefined && String(input.audio ?? "") !== String(current.selected.audio ?? "");
    if (!audioChanged && !burned(wantSubtitles) && !burned(current.selected.subtitles)) {
      return c.json({ tracks: media.selectSubtitles(id, wantSubtitles), reload: null });
    }
    const reload = await openMedia({
      sessionId: id,
      mediaToken: session.token,
      source: session.source,
      capabilities: session.request.capabilities,
      viewport: session.request.viewport,
      startTime: Math.max(0, Number(input.position) || 0),
      reason: "tracks",
      tracks: { preferences: session.request.tracks?.preferences, subtitles: wantSubtitles, audio: wantAudio },
      limits: session.request.limits ?? null,
      path: session.request.path ?? "relay",
      share: session.share,
    });
    return c.json({ tracks: reload.tracks, reload });
  });
  // One picture of an item at a time, for agents
  // (Agent Note 2026-10-13-video-frames): { source, time, width?, sessionId? }
  // → { image (base64 JPEG), mimeType, width, height, time, title, duration,
  // input, plugin }. `sessionId` is the session playing the item now, if any.
  v1.post("/frame", async (c) => {
    const input = await json(c);
    const source = sources.require(input.source);
    const sessionId = typeof input.sessionId === "string" && input.sessionId ? input.sessionId : null;
    return c.json(await pictures.frame({ source, time: input.time, width: input.width, sessionId }));
  });

  // A storyboard: `count` evenly spaced frames of an item in one JPEG grid,
  // each labelled with its time (Agent Note 2026-10-13-video-frames):
  // { source, from?, to?, count?, width?, sessionId?, duration? } →
  // { image, mimeType, width, height, title, duration, from, to, step,
  // count, columns, rows, times, missing, origin, input, plugin }.
  v1.post("/storyboard", async (c) => {
    const input = await json(c);
    const source = sources.require(input.source);
    const sessionId = typeof input.sessionId === "string" && input.sessionId ? input.sessionId : null;
    const duration = Number(input.duration) > 0 ? Number(input.duration) : null;
    return c.json(await pictures.storyboard({ source, from: input.from ?? null, to: input.to ?? null, count: input.count, width: input.width, sessionId, duration }));
  });

  // The Hub forwards progress about every 30 seconds; the source may keep
  // its own watch position (prepare()'s progress hook).
  v1.post("/sessions/:id/progress", async (c) => {
    const id = c.req.param("id");
    if (!media) return c.json({ ok: true });
    return c.json(await media.progress(id, await json(c)));
  });

  // --- Agent (Agent Note 2026-10-18-agent-from-the-screen) ----------------
  // Whether a screen can ask, and the request itself: { text, device?,
  // language?, session?, agent? } → NDJSON lines as the agent works, { type: "tool",
  // name } and { type: "text", text }, then { type: "done", text, agent,
  // session? } or { type: "error", error }. The headers go out at once; a
  // closed connection stops the agent.
  const agents = plugins.agents ?? createAgentRegistry();
  const voice = createVoiceInput({ speech: plugins.speech ?? null });
  // `speech`: whether a screen may record a request (voice.js).
  v1.get("/agent", async (c) => c.json({ ...(await agents.status()), ...(voice.available() ? { speech: true } : {}) }));
  v1.post("/agent", async (c) => {
    // A bad request or a missing agent is an error status, not a stream.
    const input = normalizeAgentRequest(await json(c));
    if (!agents.ids().length) throw new YoloError("not_found", "No agent plugin is loaded on this media node");
    const encoder = new TextEncoder();
    const signal = c.req.raw.signal;
    let send;
    const body = new ReadableStream({
      start(controller) {
        let open = true;
        send = (event) => {
          if (!open) return;
          try {
            controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
          } catch {
            open = false;
          }
        };
        agents.ask(input, { emit: send, signal })
          .then(({ text, agent, session }) => send({ type: "done", text, agent, ...(session ? { session } : {}) }))
          .catch((error) => {
            const { code, message, retryable, details } = toYoloError(error);
            if (code === "internal") console.error("agent request failed", error);
            // Other errors' details are the plugin's own, not for a screen.
            send({ type: "error", error: { code, message, retryable, ...(code === "agent_signed_out" && details ? { details } : {}) } });
          })
          .finally(() => {
            if (!open) return;
            open = false;
            controller.close();
          });
      },
    });
    return new Response(body, {
      headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store, no-transform" },
    });
  });

  // Voice input: { audio (base64 WAV), language?, device? } → { text,
  // language }, the words a screen recorded, for it to ask with.
  v1.post("/speech/transcribe", async (c) => c.json(await voice.transcribe(await json(c), { signal: c.req.raw.signal })));

  // --- Plugins (Agent Note 2026-10-31-home-cold-start) ---------------------
  // The catalog, and a plugin or a place turned on or off or its options
  // changed, written to the config and applied in place.
  pluginRoutes(v1, pluginManager);

  // --- Owner pairing code (Agent Note 2026-10-08-passkey-owner-sign-in)
  // The control plane can check and use up a code, never issue one: issuing
  // is only on the local app below.
  v1.post("/owner-code/verify", async (c) => c.json(ownerCodes.verify((await json(c)).code)));
  v1.post("/owner-code/consume", async (c) => c.json(ownerCodes.consume((await json(c)).code)));

  app.route("/internal/v1", v1);

  // Media: the token in the path is the credential.
  app.all("/m/*", (c) => (media ? media.handle(c.req.raw) : c.json(errorBody(new YoloError("not_found", "No media pipeline")), 404)));

  return app;
}

// Owner commands run on the home machine (`npm run owner-code`). This app is
// served only on the local Unix socket (local.js), never on the TCP listener
// that the control plane reaches, so no request from Cloudflare can issue a
// code. Requests must still be signed with NODE_SECRET.
// `npm run yolo -- plugins` changes plugins here too: anyone with a shell as
// the node's user can already edit the config.
export function createLocalApp({ secret, ownerCodes, pluginManager = null }) {
  const app = baseApp(secret);
  app.use("*", requireSignature(secret));
  app.post("/local/v1/owner-code", (c) => c.json(ownerCodes.issue()));
  const local = new Hono();
  pluginRoutes(local, pluginManager);
  app.route("/local/v1", local);
  return app;
}

function pluginRoutes(routes, manager) {
  const managed = (handler) => async (c) => {
    if (!manager) throw new YoloError("not_found", "This media node cannot change its plugins");
    return c.json(await handler(c));
  };
  routes.get("/plugins", managed(() => manager.catalog()));
  routes.patch("/plugins/:name", managed(async (c) => {
    const { enabled, options } = await json(c);
    return manager.change(c.req.param("name"), { enabled, options });
  }));
  routes.put("/plugins/places/:id", managed(async (c) => {
    const { enabled, without } = await json(c);
    return manager.setPlace(c.req.param("id"), { enabled, without });
  }));
}
