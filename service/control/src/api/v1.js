import { Hono } from "hono";
import { errorBody, isHttpUrl, LANGUAGE_HEADER, MAX_DEVICE_EVENTS_BODY_BYTES, normalizeSource, normalizeSourceRef, sourceFromRef, toYoloError, YoloError } from "@useyolo/core";
import { allowDeviceEvents, logDeviceEvents, parseDeviceEvents } from "../device-events.js";

// HTTP API under /v1 (Agent Note 2026-10-07-v1-http-api). OAuthProvider has
// already validated the bearer token; `getContext(c)` supplies { services,
// scopes, userId, deviceId }. deviceId is set for a paired device's credential
// (auth/device.js), which may do what a player needs but not manage devices.

const MAX_THUMBNAIL_URL = 2048;
// 30 seconds of 16 kHz mono 16-bit WAV, and a little slack.
const MAX_VOICE_BYTES = 1_000_000;
const NDJSON_HEADERS = { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store, no-transform" };

// Keeps a write alive after the response; tests have no execution context.
function waitUntil(c, promise) {
  try {
    c.executionCtx.waitUntil(promise);
  } catch {
    promise.catch(() => {});
  }
}

function sourceParam(value) {
  if (!value) return null;
  if (value.startsWith("{")) {
    try {
      return normalizeSourceRef(JSON.parse(value));
    } catch {
      throw new YoloError("invalid_request", "source must be a Source JSON object, a URL, or an item id");
    }
  }
  return sourceFromRef(value);
}

async function body(c) {
  if (!(c.req.header("content-type") || "").includes("application/json")) return {};
  try {
    const value = await c.req.json();
    return value && typeof value === "object" ? value : {};
  } catch {
    throw new YoloError("invalid_request", "Request body must be JSON");
  }
}

// The language the asking screen shows, or null for a client that says none.
export function shownLanguage(request) {
  const tag = request.headers.get(LANGUAGE_HEADER) ?? "";
  return /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(tag) && tag.length <= 35 ? tag : null;
}

// `log` writes device events (one Workers Logs line each); tests capture it.
export function createV1App({ getContext, issueRealtimeTicket, measureRelay, log = (record) => console.log(record) }) {
  const app = new Hono().basePath("/v1");

  app.onError((error, c) => {
    const yolo = toYoloError(error);
    if (yolo.code === "internal") console.error("v1 request failed", error);
    return c.json(errorBody(yolo), yolo.status);
  });
  app.notFound((c) => c.json(errorBody(new YoloError("not_found", "No such endpoint")), 404));

  app.use("*", async (c, next) => {
    const context = await getContext(c);
    c.set("services", context.services);
    c.set("scopes", context.scopes || []);
    c.set("userId", context.userId);
    c.set("deviceId", context.deviceId ?? null);
    await next();
  });

  const need = (scope) => async (c, next) => {
    if (!c.get("scopes").includes(scope)) throw new YoloError("forbidden", `This token lacks the "${scope}" scope`);
    await next();
  };
  const read = need("read");
  const control = need("control");
  const manage = need("manage");
  const notDevice = async (c, next) => {
    if (c.get("deviceId")) throw new YoloError("forbidden", "A device credential cannot manage devices");
    await next();
  };
  const svc = (c) => c.get("services");

  app.get("/me", read, async (c) => c.json(await svc(c).me()));
  // Who may be watching (Agent Note 2026-10-31-screen-sessions); the
  // owner's pages change the list under /v1/owner/profiles.
  app.get("/profiles", read, async (c) => c.json(await svc(c).profiles()));

  // --- Devices -----------------------------------------------------------
  app.get("/devices", read, async (c) => c.json(await svc(c).devices()));
  // A paired device forgets itself ("Forget this screen"): its record and
  // credential go, as when the owner removes it. Only its own credential can.
  app.delete("/devices/self", manage, async (c) => {
    const deviceId = c.get("deviceId");
    if (!deviceId) throw new YoloError("forbidden", "Only a paired device's credential can remove itself");
    return c.json(await svc(c).deleteDevice(deviceId));
  });
  // The owner's name and type (car, browser, phone, tv, other) for a
  // device, and its default profile, a profile's id.
  app.patch("/devices/:id", manage, notDevice, async (c) => {
    const { name, kind, profile } = await body(c);
    return c.json(await svc(c).renameDevice(c.req.param("id"), { name, kind, profile }));
  });
  // Removing a device revokes its credential and disconnects it.
  app.delete("/devices/:id", manage, notDevice, async (c) => c.json(await svc(c).deleteDevice(c.req.param("id"))));
  // A paired device's telemetry: logged, not stored (device-events.js).
  app.post("/devices/self/events", async (c) => {
    const deviceId = c.get("deviceId");
    if (!deviceId) throw new YoloError("forbidden", "Only a paired device's credential can send device events");
    if (Number(c.req.header("content-length")) > MAX_DEVICE_EVENTS_BODY_BYTES) {
      throw new YoloError("invalid_request", `A batch of device events is limited to ${MAX_DEVICE_EVENTS_BODY_BYTES} bytes`);
    }
    if (!allowDeviceEvents(deviceId)) throw new YoloError("rate_limited", "Too many device event batches; send at most one every 10 seconds");
    const batch = parseDeviceEvents(await c.req.text());
    return c.json(logDeviceEvents({ userId: c.get("userId"), deviceId, batch, log }), 202);
  });

  // --- The home's cold start (Agent Note 2026-10-31-home-cold-start) ------
  // Whether the owner answered "Where do you usually watch?", kept per
  // owner, and the places to choose. Any paired screen reads it and may skip
  // the guide, finish it, or show it again; choosing a place is the owner's,
  // behind the passkey (/v1/owner/places/:id).
  app.get("/setup", read, async (c) => c.json(await svc(c).setup()));
  app.put("/setup", manage, async (c) => {
    const { state } = await body(c);
    return c.json(await svc(c).setSetup(state));
  });

  // --- Playback ----------------------------------------------------------
  // Each screen has its own session (Agent Note 2026-10-31-screen-sessions).
  // A request for one names it with `deviceId`; without it, a paired
  // screen's own credential is for its own session, and anything else for
  // the default rule's (services.js, HubCore.resolveScreen()).
  const device = (value) => (typeof value === "string" && value ? value : null);
  app.get("/playback", read, async (c) => c.json(await svc(c).playbackState({ device: device(c.req.query("deviceId")) })));
  // Every screen's session that has an item.
  app.get("/playback/sessions", read, async (c) => c.json(await svc(c).sessions()));
  // What next would play after an item, for a screen's end screen.
  app.get("/playback/up-next", read, async (c) => c.json(await svc(c).upNext({
    after: c.req.query("after") || null, device: device(c.req.query("deviceId")),
  })));
  app.post("/playback/play", control, async (c) => {
    const input = await body(c);
    return c.json(await svc(c).play({
      source: input.source ? normalizeSourceRef(input.source) : undefined,
      itemId: input.itemId,
      url: input.url,
      queueItemId: input.queueItemId,
      device: input.deviceId ?? null,
      startAt: input.startTime ?? null,
      // A player rebuilding its own stream (recovery, seek, quality) says
      // which session it replaces, and whether it was paused.
      reason: input.reason ?? "play",
      autoplay: input.autoplay !== false,
      replaces: input.sessionId ?? null,
      // The device's adaptive-quality cap: a number of kbps, null for none,
      // absent to let the Hub use what this device last asked for.
      maxVideoKbps: input.maxVideoKbps,
      // false: that cap is for this stream only, and the Hub keeps it for the
      // path only when a report's health.rate says it worked.
      keepRate: input.keepRate !== false,
      // The media path the device takes now ("lan", "tailnet", "wan", or "relay"; null
      // for none); absent to let the Hub use its last `network` report.
      network: input.network,
      // A named screen someone else is using is refused with screen_busy
      // unless the person confirmed.
      replace: input.replace === true,
    }));
  });
  // A share link for a friend (Agent Note 2026-10-20-share-links): the url,
  // item, or source given, else what plays now. Listing and revoking links
  // is the owner's, under /v1/owner/shares.
  app.post("/shares", control, async (c) => {
    const input = await body(c);
    return c.json(await svc(c).share({
      source: input.source ? normalizeSourceRef(input.source) : null, itemId: input.itemId, url: input.url,
    }), 201);
  });

  // The first items a screen's home offers, to resolve ahead for it
  // (Agent Note 2026-10-07-v1-http-api). Only a device asks, for itself.
  // An entry is a Source, or { source, startTime } for another screen's
  // session that would continue there (Agent Note 2026-10-31-screen-sessions).
  app.post("/playback/warm", control, async (c) => {
    const input = await body(c);
    const sources = (Array.isArray(input.sources) ? input.sources.slice(0, 3) : []).flatMap((entry) => {
      try {
        if (entry?.source && typeof entry.source === "object") {
          const startTime = Number(entry.startTime);
          return [{ source: normalizeSource(entry.source), ...(startTime > 0 ? { startTime } : {}) }];
        }
        return [normalizeSource(entry)];
      } catch {
        return [];
      }
    });
    return c.json(await svc(c).warm({ sources, network: input.network }));
  });
  for (const action of ["pause", "resume", "stop", "next", "previous"]) {
    app.post(`/playback/${action}`, control, async (c) => c.json(await svc(c).control(action, { device: device((await body(c)).deviceId) })));
  }
  app.post("/playback/seek", control, async (c) => {
    const input = await body(c);
    return c.json(await svc(c).seek(input.position, { device: device(input.deviceId) }));
  });
  // "Continue here" and "Move to": `from`'s session (else the default
  // rule's) continues on `deviceId`, and `from` pauses. A screen someone
  // is using asks first (screen_busy) unless `replace`, or the request is
  // made at that screen.
  app.put("/playback/device", control, async (c) => {
    const input = await body(c);
    return c.json(await svc(c).transfer({ device: device(input.deviceId), from: device(input.from), replace: input.replace === true }));
  });
  app.put("/playback/tracks", control, async (c) => {
    const { subtitles, audio, deviceId } = await body(c);
    return c.json(await svc(c).setTracks({ subtitles, audio, device: device(deviceId) }));
  });
  app.get("/tracks", read, async (c) => {
    const source = sourceParam(c.req.query("source"));
    return c.json(await svc(c).listTracks({ ...(source ? { source } : {}), device: device(c.req.query("deviceId")) }));
  });

  // Bytes through the relay, for a screen to time
  // (Agent Note 2026-10-13-media-off-the-worker).
  app.get("/media/speed", read, async (c) => {
    if (!measureRelay) throw new YoloError("not_found", "No such endpoint");
    return measureRelay(c.env, c.get("userId"), { signal: c.req.raw.signal });
  });

  // One picture of a video (Agent Note 2026-10-13-video-frames): the JPEG,
  // with the time used and the source in headers. `source` is an item id, a
  // URL, or a Source as JSON; without it, the item playing now.
  app.get("/frame", read, async (c) => {
    const width = c.req.query("width");
    const frame = await svc(c).frame({
      source: sourceParam(c.req.query("source")),
      time: c.req.query("time") ?? null,
      ...(width ? { width: Number(width) } : {}),
    });
    const bytes = Uint8Array.from(atob(frame.image), (char) => char.charCodeAt(0));
    return new Response(bytes, {
      headers: {
        "content-type": frame.mimeType,
        "cache-control": "no-store",
        "x-yolo-frame-time": String(frame.time),
        "x-yolo-frame-title": encodeURIComponent(frame.title ?? ""),
        "x-yolo-frame-source": frame.plugin,
        "x-yolo-frame-input": frame.input,
      },
    });
  });

  // A storyboard (Agent Note 2026-10-13-video-frames): one JPEG of `count`
  // evenly spaced frames, with their times, comma-separated seconds, in
  // x-yolo-storyboard-times.
  app.get("/storyboard", read, async (c) => {
    const number = (name) => (c.req.query(name) ? Number(c.req.query(name)) : undefined);
    const board = await svc(c).storyboard({
      source: sourceParam(c.req.query("source")),
      from: c.req.query("from") ?? null,
      to: c.req.query("to") ?? null,
      count: number("count"),
      width: number("width"),
    });
    return new Response(Uint8Array.from(atob(board.image), (char) => char.charCodeAt(0)), {
      headers: {
        "content-type": board.mimeType,
        "cache-control": "no-store",
        "x-yolo-storyboard-times": board.times.join(","),
        "x-yolo-storyboard-origin": board.origin,
        "x-yolo-frame-title": encodeURIComponent(board.title ?? ""),
        "x-yolo-frame-source": board.plugin,
      },
    });
  });

  // --- Queue -------------------------------------------------------------
  // One per screen: `deviceId`'s, by default the asking screen's.
  app.get("/queue", read, async (c) => c.json(await svc(c).listQueue({ device: device(c.req.query("deviceId")) })));
  app.post("/queue", manage, async (c) => {
    const input = await body(c);
    return c.json(await svc(c).addToQueue({
      source: input.source ? normalizeSourceRef(input.source) : undefined,
      url: input.url,
      itemId: input.itemId,
      position: input.position ?? "end",
      count: input.count ?? 1,
      device: device(input.deviceId),
    }), 201);
  });
  app.post("/queue/reorder", manage, async (c) => {
    const input = await body(c);
    return c.json(await svc(c).reorderQueue(input.ids, { device: device(input.deviceId) }));
  });
  app.delete("/queue/:id", manage, async (c) => c.json(await svc(c).removeFromQueue(c.req.param("id"), { device: device(c.req.query("deviceId")) })));
  app.delete("/queue", manage, async (c) => c.json(await svc(c).clearQueue({ device: device(c.req.query("deviceId")) })));

  // --- Playlists ---------------------------------------------------------
  app.get("/playlists", read, async (c) => c.json(await svc(c).listPlaylists()));
  app.post("/playlists", manage, async (c) => c.json(await svc(c).createPlaylist(await body(c)), 201));
  app.post("/playlists/import", manage, async (c) => {
    const { url, name, enqueue } = await body(c);
    return c.json(await svc(c).importPlaylist({ url, name, enqueue: enqueue === true }), 201);
  });
  app.get("/playlists/:id", read, async (c) => c.json(await svc(c).getPlaylist(c.req.param("id"))));
  app.patch("/playlists/:id", manage, async (c) => {
    const { name, description } = await body(c);
    return c.json(await svc(c).updatePlaylist(c.req.param("id"), { name, description }));
  });
  app.delete("/playlists/:id", manage, async (c) => c.json(await svc(c).deletePlaylist(c.req.param("id"))));
  app.post("/playlists/:id/items", manage, async (c) => {
    const input = await body(c);
    return c.json(await svc(c).addToPlaylist(c.req.param("id"), {
      source: input.source ? normalizeSourceRef(input.source) : undefined,
      url: input.url,
      itemId: input.itemId,
    }), 201);
  });
  app.delete("/playlists/:id/items/:itemId", manage, async (c) => (
    c.json(await svc(c).removeFromPlaylist(c.req.param("id"), c.req.param("itemId")))
  ));
  app.post("/playlists/:id/reorder", manage, async (c) => c.json(await svc(c).reorderPlaylist(c.req.param("id"), (await body(c)).ids)));
  app.post("/playlists/:id/enqueue", manage, async (c) => {
    const input = await body(c);
    return c.json(await svc(c).enqueuePlaylist(c.req.param("id"), { position: input.position ?? "end", device: device(input.deviceId) }));
  });

  // --- History -----------------------------------------------------------
  // Screens continue a show from one entry (services.history's `byShow`).
  // A profile's: `profile`, by default the asking screen's default one.
  app.get("/history", read, async (c) => c.json(await svc(c).history({
    limit: c.req.query("limit"), byShow: true, profile: c.req.query("profile") || null,
  })));
  app.delete("/history", manage, async (c) => {
    const input = await body(c);
    return c.json(await svc(c).deleteHistory({ sourceKey: input.sourceKey ?? null, withShow: true, profile: input.profile ?? null }));
  });

  // --- What Yolo finds by itself (Agent Note 2026-11-04-living-home-and-media-pool)
  app.get("/home/rows", read, async (c) => c.json(await svc(c).homeRows()));
  app.get("/feed/rows", read, async (c) => c.json(await svc(c).feedRows({ limit: c.req.query("limit") })));
  app.post("/feed/feedback", control, async (c) => c.json(await svc(c).feedFeedback(await body(c))));

  // --- Library (proxied to the node; no provider names in the routes) ----
  app.get("/library", read, async (c) => c.json(await svc(c).browse({})));
  app.get("/library/search", read, async (c) => {
    const q = c.req.query("q");
    if (isHttpUrl(q)) throw new YoloError("invalid_request", "Use the MCP search tool or POST /v1/queue to resolve URLs");
    return c.json(await svc(c).search({ query: q, type: c.req.query("type") || null }));
  });
  // Titles in the language the screen shows, for what the Hub's messages
  // name in one (Agent Note 2026-10-25-metadata-plugins).
  app.post("/titles", read, async (c) => c.json(await svc(c).titles(await body(c))));
  // What plays after it: its run (a show's episodes, a video's parts) from
  // the item on, for a player's list (Agent Note 2026-10-23-up-next).
  app.get("/library/items/:id/sequence", read, async (c) => c.json(await svc(c).sequence({ itemId: c.req.param("id") })));
  app.get("/library/items/:id/children", read, async (c) => c.json(await svc(c).browse({ itemId: c.req.param("id") })));
  // An item's details, as MCP get_item gives them: any source key, a web
  // video's included (Agent Note 2026-10-25-metadata-plugins).
  app.get("/library/items/:id", read, async (c) => c.json(await svc(c).item({ itemId: c.req.param("id") })));
  app.get("/library/items/:id/artwork", read, async (c) => {
    const upstream = await svc(c).artwork(c.req.param("id"), c.req.query("variant") || "poster");
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        "content-type": upstream.headers.get("content-type") || "image/jpeg",
        "cache-control": "private, max-age=86400",
      },
    });
  });
  // A thumbnail on another host (a web video's), fetched by the node, so a
  // screen loads every image from Yolo's own origin with its credential.
  app.get("/thumbnail", read, async (c) => {
    const url = c.req.query("url");
    if (!isHttpUrl(url) || url.length > MAX_THUMBNAIL_URL) throw new YoloError("invalid_request", "url must be an http(s) URL");
    const upstream = await svc(c).thumbnail(url);
    return new Response(upstream.body, {
      headers: {
        "content-type": upstream.headers.get("content-type") || "image/jpeg",
        "cache-control": "private, max-age=86400",
        "x-content-type-options": "nosniff",
      },
    });
  });
  app.get("/library/rows/:type", read, async (c) => c.json(await svc(c).libraryRow({
    type: c.req.param("type"), offset: c.req.query("offset"), limit: c.req.query("limit"),
  })));
  app.get("/library/:libraryId/items", read, async (c) => c.json(await svc(c).browse({
    libraryId: c.req.param("libraryId"),
    offset: Number(c.req.query("offset")) || 0,
    limit: Number(c.req.query("limit")) || 50,
  })));

  // The agent on the node (Agent Note 2026-10-18-agent-from-the-screen): a
  // request in words streams back as NDJSON. A screen's own credential makes
  // it the screen the agent plays on by default.
  app.get("/agent", read, async (c) => c.json(await svc(c).agentStatus()));
  app.post("/agent", control, async (c) => {
    const { text, language, agent } = await body(c);
    const answer = await svc(c).askAgent({ text, language, agent, deviceId: c.get("deviceId") });
    return new Response(answer.body, { headers: NDJSON_HEADERS });
  });
  // Voice input: the screen's recording as the body (audio/wav, 16 kHz mono,
  // at most 30 seconds), the browser's language as `?language=`; answers
  // { text, language }. Nothing is kept.
  app.post("/agent/transcriptions", control, async (c) => {
    if (!(c.req.header("content-type") || "").startsWith("audio/wav")) throw new YoloError("invalid_request", "The body must be audio/wav");
    if (Number(c.req.header("content-length")) > MAX_VOICE_BYTES) throw new YoloError("invalid_request", "The recording is longer than 30 seconds");
    const audio = new Uint8Array(await c.req.arrayBuffer());
    if (audio.length > MAX_VOICE_BYTES) throw new YoloError("invalid_request", "The recording is longer than 30 seconds");
    return c.json(await svc(c).transcribeVoice({ audio, language: c.req.query("language") || null, deviceId: c.get("deviceId"), signal: c.req.raw.signal }));
  });
  // Conversations with it, kept for the owner rather than a screen. A
  // question's answer streams as above, after a { type: "conversation" } line;
  // `new` as the id starts one.
  app.get("/agent/conversations", read, async (c) => c.json({
    conversations: await svc(c).agentConversations({ limit: Number(c.req.query("limit")) || 50 }),
  }));
  app.get("/agent/conversations/:id", read, async (c) => c.json(await svc(c).agentConversation(c.req.param("id"))));
  app.delete("/agent/conversations/:id", control, async (c) => c.json(await svc(c).deleteAgentConversation(c.req.param("id"))));
  app.post("/agent/conversations/:id/messages", control, async (c) => {
    const { text, language, agent } = await body(c);
    const answer = await svc(c).askInConversation({
      conversationId: c.req.param("id"),
      text,
      language,
      agent,
      deviceId: c.get("deviceId"),
      waitUntil: (promise) => waitUntil(c, promise),
    });
    return new Response(answer, { headers: NDJSON_HEADERS });
  });

  // --- Realtime ----------------------------------------------------------
  // Browsers cannot set Authorization on a WebSocket, so trade the token for
  // a one-time ticket first (Agent Note 2026-10-07-oauth-authorization-server).
  // This screen's agent canvas and what the person does to it (Agent Note
  // 2026-10-21-agent-canvas); only a paired screen's own credential has one.
  app.get("/canvas", read, async (c) => c.json(await svc(c).screenCanvas(c.get("deviceId"))));
  app.post("/canvas/events", control, async (c) => {
    const { objectId, gesture, payload = null } = await body(c);
    return c.json(await svc(c).canvasGesture(c.get("deviceId"), { objectId, gesture, payload }));
  });
  // The person dragged an object to another anchor of its surface.
  app.patch("/canvas/objects/:id", control, async (c) => {
    const { layout } = await body(c);
    return c.json(await svc(c).canvasMove(c.get("deviceId"), { objectId: c.req.param("id"), anchor: layout?.anchor }));
  });

  app.post("/realtime/ticket", read, async (c) => c.json(await issueRealtimeTicket(c.env, c.get("userId"), { deviceId: c.get("deviceId") })));

  return app;
}
