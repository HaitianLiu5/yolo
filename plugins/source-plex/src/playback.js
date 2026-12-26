import { randomBytes } from "node:crypto";
import { YoloError } from "@useyolo/plugin-api";
import { itemFromMetadata, subtitleLabel, tracksFromPart } from "./plex.js";
import {
  describePlexSubtitle,
  extractEmbeddedPlexSubtitle,
  isEmbeddedPlexTextSubtitle,
  isPlexTextSubtitle,
  PlexSubtitleCache,
  plexSubtitleStreamsForPart,
  plexSubtitleVersionInfo,
  readPlexSubtitleFile,
  resolvePlexSubtitleDelivery,
  SubtitleExtractionQueue,
  SubtitleWindows,
  vttCues,
  windowVtt,
} from "./subtitles.js";

// Playing a Plex item through Yolo's media pipeline (the source's prepare(),
// Agent Note 2026-10-11-node-media-pipeline):
//
// - For the car's canvas engine, Plex transcodes at one of the checked rungs
//   below: 720p at the configured bitrate (4–4.8 Mbps), or 480p at 1500 kbps
//   under a lower cap (limits.maxVideoKbps: the device's adaptive-quality
//   cap, or where its streams on the path start).
// - A <video> or native device gets the original's own video, copied by Plex
//   into HLS, wherever it decodes it and the stream's limit carries it, on
//   every path (Agent Note 2026-10-07-capability-negotiation). Anything else
//   is transcoded at the device's picture size where the limit carries more
//   than 720p, and at the car's rungs under a lower one.
// - HEVC goes to a device that decodes it as HEVC, copied or transcoded:
//   Plex makes a 2160p picture of an HDR film only in HEVC. HDR itself is
//   always converted to SDR, since capabilities say nothing of the display.
// - Text subtitles go to the player as WebVTT (converted here, cached by the
//   file they come from), so Plex's transcoder never has to burn one in and
//   copies the video where it can. A text track embedded in the media file
//   is extracted in the background, which reads the whole file; until then
//   it is a growing track, whose windows around the screen's position are
//   read from the file at once (Agent Note
//   2026-10-07-capability-negotiation). Image subtitles, and a subtitle
//   file Yolo cannot convert, are burned in by Plex's transcoder.
// - Plex keeps its own watch position (viewOffset). Yolo keeps its own too;
//   a null startTime means Yolo has none, so playback resumes at Plex's.
// - Transcode sessions are stopped when Yolo is done with them, and Yolo's
//   pipeline asks health() when a segment is missing, to tell a slow
//   transcoder from one Plex already dropped.
// - On the home network (`network: "lan"`,
//   Agent Note 2026-10-12-lan-direct-play) the original file plays as it is
//   when the device takes its container and codecs (Yolo's playable()), no
//   subtitle is burned in, and the chosen audio is the file's default: the
//   node proxies Plex's part by byte range, so the token stays on the node.

export const PLEX_VIDEO_RESOLUTION = "1280x720";
export const DEFAULT_VIDEO_BITRATE_KBPS = 4800;
const MIN_VIDEO_BITRATE_KBPS = 4000;
const MAX_VIDEO_BITRATE_KBPS = 4800;
// The transcodes below 8 Mbps, highest first, so a higher rate never brings
// a smaller picture (Agent Note 2026-10-21-smooth-playback-first). Plex picks
// its own picture for a bitrate: asked for 1280x720 at 2200 kbps it decoded
// at 720x404, smaller than the 1500 kbps rung's 852x480, so a rung above
// 1500 joins only once its decoded picture was checked against the owner's
// Plex server. The rung under it asks for 640x360, which Plex never decodes
// larger, so the order holds unchecked; without it a link under about
// 1.7 Mbps would stall at 1500. The first rung's bitrate is the configured
// one. A cap under the last rung gets the last rung.
const CHECKED_RUNGS = Object.freeze([
  { kbps: Infinity, width: 1280, height: 720 },
  // Decodes at 852x480.
  { kbps: 1500, width: 854, height: 480 },
  { kbps: 700, width: 640, height: 360 },
]);
// A <video> device's transcode target (Plex's highest 1080p preset); Plex's
// direct stream still copies video up to the stream's limit.
export const DEVICE_TRANSCODE_KBPS = 20_000;
const DEVICE_HEIGHTS = [2160, 1440, 1080, 720];
// The tallest picture a <video> device's transcode gets for the stream's
// limit, after Plex's own presets (1080p from 8 Mbps); below 8 Mbps it gets
// the 720p ladder.
const HEIGHT_FOR_LIMIT = Object.freeze([
  { minKbps: 20_000, height: 2160 },
  { minKbps: 12_000, height: 1440 },
  { minKbps: 8_000, height: 1080 },
]);
// Plex's codec names → Yolo's capability codec ids.
const VIDEO_CODECS = Object.freeze({ h264: "avc1", hevc: "hvc1", h265: "hvc1", vp9: "vp09", av1: "av01" });
const AUDIO_CODECS = Object.freeze({ aac: "mp4a", mp3: "mp3", ac3: "ac-3", eac3: "ec-3", flac: "flac", opus: "opus", dca: "dts", dts: "dts", truehd: "mlpa" });
// What Plex's Chrome profile leaves out: HEVC over HLS, which needs fMP4,
// and its 10-bit profile, without which Plex converts 10-bit video to 8.
const HEVC_PROFILE = "add-transcode-target(type=videoProfile&context=streaming&protocol=hls&container=mp4&videoCodec=h264,hevc&audioCodec=aac&replace=true)";
const HEVC_TEN_BIT = "add-limitation(scope=videoCodec&scopeName=hevc&type=upperBound&name=video.bitDepth&value=10&replace=true)";
const HDR_TRANSFER = /smpte2084|arib-std-b67/i;

// The transcode for this prepare: the highest checked rung within the
// device's cap. The first, 720p, plays at the configured bitrate, or at a cap
// between 4000 kbps and that: a screen that starts at 4000, or whose owner
// chose 720p, gets 720p whatever the configured bitrate is.
function transcodeProfile(videoBitrate, limits = null) {
  const cap = Number(limits?.maxVideoKbps);
  const limit = Number.isFinite(cap) && cap > 0 ? Math.floor(cap) : Infinity;
  const top = Math.min(videoBitrate, Math.max(limit, MIN_VIDEO_BITRATE_KBPS));
  const rungs = CHECKED_RUNGS.map((rung) => ({ ...rung, kbps: Math.min(rung.kbps, top) }));
  const { kbps, width, height } = rungs.find((rung) => rung.kbps <= limit) ?? rungs.at(-1);
  return { videoBitrate: kbps, width, height, videoResolution: `${width}x${height}` };
}
// The transcode for a <video> or native device: its picture size (16:9 of its
// maxHeight) as far as the stream's limit carries it, and that limit as
// `maxVideoBitrate`, so Plex copies the original's video when it fits. The
// limit is the media path's ceiling or the device's lower adaptive-quality
// cap.
export function deviceTranscodeProfile(videoBitrate, capabilities = {}, limits = null) {
  const cap = Number(limits?.maxVideoKbps);
  const limit = Number.isFinite(cap) && cap > 0 ? Math.floor(cap) : 0;
  const carried = HEIGHT_FOR_LIMIT.find((step) => limit >= step.minKbps)?.height;
  if (!carried) return transcodeProfile(videoBitrate, limits);
  const maxHeight = Math.min(Number(capabilities.maxHeight) || 1080, carried);
  const height = DEVICE_HEIGHTS.find((step) => step <= maxHeight) ?? 720;
  const width = Math.round((height * 16) / 9);
  return { videoBitrate: Math.min(limit, DEVICE_TRANSCODE_KBPS), maxVideoBitrate: limit, width, height, videoResolution: `${width}x${height}` };
}

/**
 * What to ask Plex for on a <video> or native device: the original's own
 * video when the device decodes it and the limit carries it, else a
 * transcode (deviceTranscodeProfile()).
 * @param {{ original: object, verdict: { decision: string, reasons: string[] } | null, burn: boolean,
 *   videoBitrate: number, capabilities: object, limits: object | null }} input
 */
export function deviceProfile({ original, verdict, burn, videoBitrate, capabilities, limits }) {
  const { video, kbps } = original;
  const hevc = video?.codec === "hvc1" && (capabilities.video || []).includes("hvc1");
  // A taller original is still copied to a device that decodes HEVC: every
  // hardware HEVC decoder takes 2160p, and copying costs no transcode.
  const plays = verdict && (verdict.decision !== "transcode"
    || (hevc && video.height <= 2160 && verdict.reasons.every((reason) => reason === "resolution")));
  const profileExtra = hevc ? [HEVC_PROFILE, ...(video.hdr ? [] : [HEVC_TEN_BIT])].join("+") : null;
  if (plays && !burn && kbps && video?.width && video.height) {
    // Plex compares the original's peaks with the limit it is given, so it
    // gets room above the average that Yolo already found to fit.
    const room = Math.max(Number(limits?.maxVideoKbps) || 0, kbps * 2);
    return { videoBitrate: room, maxVideoBitrate: room, width: video.width, height: video.height, videoResolution: `${video.width}x${video.height}`, profileExtra, copyKbps: kbps };
  }
  const profile = deviceTranscodeProfile(videoBitrate, capabilities, limits);
  // The checked rungs below 1080p stay H.264, as they were checked.
  return { ...profile, profileExtra: profile.height > 720 ? profileExtra : null };
}

const lower = (value) => String(value ?? "").trim().toLowerCase();

// The audio the file plays when nothing chooses: the default stream, else the first.
const fileAudio = (part) => {
  const audio = (part?.Stream || []).filter((stream) => stream.streamType === 2);
  return audio.find((stream) => stream.default) ?? audio[0] ?? null;
};

// Plex's description of a part, in the terms of Yolo's playable().
export function describeOriginal(media, part) {
  const video = (part?.Stream || []).find((stream) => stream.streamType === 1) ?? null;
  const audio = fileAudio(part);
  return {
    container: lower(part?.container || media?.container),
    video: video ? {
      codec: VIDEO_CODECS[lower(video.codec)] ?? lower(video.codec),
      profile: video.profile ?? null,
      bitDepth: Number(video.bitDepth) || 8,
      hdr: HDR_TRANSFER.test(video.colorTrc || "") || Boolean(video.DOVIPresent),
      width: Number(video.width || media?.width) || null,
      height: Number(video.height || media?.height) || null,
    } : null,
    audio: audio ? [{ codec: AUDIO_CODECS[lower(audio.codec)] ?? lower(audio.codec), channels: Number(audio.channels) || null }] : [],
    kbps: Number(media?.bitrate) || null,
  };
}

const MAX_SUBTITLE_BYTES = 20 * 1024 * 1024;
const PRODUCT = "Yolo";

export function normalizeVideoBitrate(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= MIN_VIDEO_BITRATE_KBPS && parsed <= MAX_VIDEO_BITRATE_KBPS
    ? Math.floor(parsed)
    : DEFAULT_VIDEO_BITRATE_KBPS;
}

function transcodeParams(ratingKey, { subtitleStreamID, audioStreamID, offsetSec, session, videoBitrate, maxVideoBitrate = videoBitrate, videoResolution = PLEX_VIDEO_RESOLUTION, profileExtra = null }) {
  return new URLSearchParams({
    hasMDE: "1",
    path: `/library/metadata/${ratingKey}`,
    mediaIndex: "0",
    partIndex: "0",
    protocol: "hls",
    fastSeek: "1",
    directPlay: "0",
    directStream: "1",
    directStreamAudio: "1",
    videoResolution,
    maxVideoBitrate: String(maxVideoBitrate),
    videoBitrate: String(videoBitrate),
    subtitleSize: "100",
    subtitles: subtitleStreamID ? "burn" : "none",
    audioBoost: "280",
    location: "lan",
    addDebugOverlay: "0",
    autoAdjustQuality: "0",
    autoAdjustSubtitle: "0",
    mediaBufferSize: "102400",
    ...(audioStreamID ? { audioStreamID: String(audioStreamID) } : {}),
    ...(offsetSec ? { offset: String(offsetSec) } : {}),
    session,
    "X-Plex-Incomplete-Segments": "1",
    "X-Plex-Client-Identifier": `yolo-${session}`,
    "X-Plex-Product": PRODUCT,
    "X-Plex-Features": "external-media,indirect-media,hub-style-list",
    "X-Plex-Platform": "Chrome",
    "X-Plex-Platform-Version": "136.0",
    "X-Plex-Device": "Linux",
    "X-Plex-Device-Name": "Yolo",
    "X-Plex-Model": "bundled",
    ...(profileExtra ? { "X-Plex-Client-Profile-Extra": profileExtra } : {}),
  });
}

// The picture Plex's decision says it will send, or null when it does not say.
function decidedVideo(container) {
  const video = container?.Metadata?.[0]?.Media?.[0]?.Part?.[0]?.Stream?.find((stream) => stream.streamType === 1);
  if (!video?.decision) return null;
  return {
    copied: video.decision === "copy",
    codec: VIDEO_CODECS[lower(video.codec)] ?? null,
    width: Number(video.width) || null,
    height: Number(video.height) || null,
  };
}

// Plex's transcode inventory says whether a session still exists (the same
// check python-plexapi uses). A failed or odd answer is unknown, not proof
// that the session is gone.
function sessionHealth(data, session) {
  const container = data?.MediaContainer;
  if (!session || !container) return "unknown";
  const sessions = container.TranscodeSession;
  if (!Array.isArray(sessions)) return container.size === 0 ? "expired" : "unknown";
  if (sessions.some((entry) => entry.key === session || entry.key === `/transcode/sessions/${session}`)) return "alive";
  if (sessions.some((entry) => typeof entry.key !== "string")) return "unknown";
  return "expired";
}

const streamId = (trackId) => String(trackId ?? "").replace(/^plex:/, "");

export function createPlayback({ plex, cacheDir = null, videoBitrate = DEFAULT_VIDEO_BITRATE_KBPS, burnSubtitles = true, logger = console }) {
  const subtitleCache = cacheDir ? new PlexSubtitleCache(`${cacheDir}/subtitles`) : null;
  const extraction = new SubtitleExtractionQueue({ maxConcurrent: 1 });
  const windows = new SubtitleWindows();
  // Whole-track extractions that failed, by cache key: a screen reads a
  // growing track every few seconds, and each failed run read the whole file.
  const failedExtractions = new Map();
  const descriptors = new Map();

  function remember(key, descriptor) {
    descriptors.delete(key);
    descriptors.set(key, descriptor);
    while (descriptors.size > 128) descriptors.delete(descriptors.keys().next().value);
  }

  // Where ffmpeg reads an embedded subtitle: its file, when the node can read
  // the path Plex reports, else Plex's copy of the part, with the token in a
  // header; null when neither is known.
  function embeddedInput(stream, versionInfo) {
    if (versionInfo.sourceAvailable) return { path: stream.sourceFile };
    if (!stream.sourceKey) return null;
    return { url: new URL(stream.sourceKey, plex.url).href, headers: { "X-Plex-Token": plex.token } };
  }

  async function loadSubtitleBuffer(stream) {
    const local = await readPlexSubtitleFile(stream);
    if (local) return local;
    if (isEmbeddedPlexTextSubtitle(stream)) return extractEmbeddedPlexSubtitle(stream, { input: embeddedInput(stream, await plexSubtitleVersionInfo(stream)) });
    if (!stream.key) throw new Error("Plex subtitle stream has no downloadable source");
    const response = await plex.raw(stream.key, { accept: "*/*", timeout: 30_000 });
    if (!response.ok) throw new Error(`Plex subtitle download answered ${response.status}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > MAX_SUBTITLE_BYTES) throw new Error("Plex subtitle is larger than 20 MiB");
    return buffer;
  }

  // Subtitles of one part, with what Yolo can deliver for each.
  async function listSubtitles(ratingKey, streams) {
    return Promise.all(streams.filter((stream) => stream.streamType === 3).map(async (stream) => {
      const versionInfo = await plexSubtitleVersionInfo(stream);
      const key = `${ratingKey}:${stream.id}:${versionInfo.token}`;
      const known = descriptors.get(key);
      if (known) return known;
      let inferredLanguage = null;
      const title = stream.displayTitle || stream.extendedDisplayTitle || stream.title;
      if (subtitleCache && isPlexTextSubtitle(stream) && (!title || /^unknown$/i.test(title))) {
        try {
          const cached = isEmbeddedPlexTextSubtitle(stream)
            ? await subtitleCache.getCached(ratingKey, stream, versionInfo)
            : await subtitleCache.get(ratingKey, stream, loadSubtitleBuffer, versionInfo);
          inferredLanguage = cached?.inferredLanguage || null;
        } catch (error) {
          logger.warn?.(`could not inspect text subtitle ${stream.id}: ${error.message}`);
        }
      }
      const descriptor = describePlexSubtitle(ratingKey, stream, {
        versionToken: versionInfo.token,
        inferredLanguage,
        // Converting needs the cache; embedded text needs the media file,
        // by its path or through Plex.
        externalAvailable: Boolean(subtitleCache) && (!isEmbeddedPlexTextSubtitle(stream) || Boolean(embeddedInput(stream, versionInfo))),
      });
      remember(key, descriptor);
      return descriptor;
    }));
  }

  // Extracts a whole embedded track in the background, once: the queue
  // holds one run per file and stream, and a run that failed is not tried
  // again for 10 minutes.
  function scheduleExtraction(ratingKey, stream, versionInfo) {
    const key = subtitleCache.cacheKey(ratingKey, stream, versionInfo);
    if (extraction.has(key) || Date.now() - (failedExtractions.get(key) ?? -Infinity) < 10 * 60_000) return;
    const task = extraction.enqueue(key, async () => {
      const cached = await subtitleCache.get(ratingKey, stream, loadSubtitleBuffer, versionInfo);
      descriptors.delete(`${ratingKey}:${stream.id}:${versionInfo.token}`);
      windows.forget(key);
      logger.info?.(`embedded subtitle ${stream.id} of ${ratingKey} is ready as WebVTT`);
      return cached;
    });
    task.catch((error) => {
      for (const [stale, at] of failedExtractions) if (Date.now() - at >= 10 * 60_000) failedExtractions.delete(stale);
      failedExtractions.set(key, Date.now());
      logger.warn?.(`embedded subtitle extraction failed: ${error.message}`);
    });
  }

  const subtitleTrack = (descriptor, growing = false) => ({
    id: `plex:${descriptor.id}`,
    kind: "subtitle",
    language: descriptor.languageCode || descriptor.language || "",
    name: subtitleLabel(descriptor),
    auto: false,
    format: isPlexTextSubtitle(descriptor) ? "text" : "image",
    default: false,
    delivery: descriptor.delivery === "external" ? "vtt" : "burn",
    ...(growing ? { growing: true } : {}),
  });

  // Plex's decision for one request: what it will send, before it starts.
  async function decide(ratingKey, options, signal) {
    const params = transcodeParams(ratingKey, options);
    const decision = await plex.raw(`/video/:/transcode/universal/decision?${params}`, { timeout: 30_000, signal });
    const body = await decision.text().catch(() => "");
    if (!decision.ok) throw new YoloError("resolve_failed", `Plex transcode decision failed with ${decision.status}`);
    let detail = null;
    try {
      detail = JSON.parse(body)?.MediaContainer;
    } catch {
      // Older servers answer XML; the decision itself is what matters.
    }
    const video = decidedVideo(detail);
    const picture = video ? ` (video ${video.copied ? "copied" : "transcoded"}: ${video.codec} ${video.width}x${video.height})` : "";
    logger.info?.(`transcode decision for ${ratingKey}: ${detail?.generalDecisionText || decision.status}${picture}`);
    return { params, video };
  }

  async function startTranscode(ratingKey, options, signal) {
    let { params, video } = await decide(ratingKey, options, signal);
    // Asked for 2160p, Plex makes some films 1080p in H.264, smaller than
    // the 1440p it makes when asked for that.
    if (options.videoResolution === "3840x2160" && video && !video.copied && video.width < 2560) {
      ({ params, video } = await decide(ratingKey, { ...options, videoResolution: "2560x1440" }, signal));
    }
    // Fetching the master playlist starts the transcode before the device
    // asks for its first segment.
    const startPath = `/video/:/transcode/universal/start.m3u8?${params}`;
    const start = await plex.raw(startPath, { accept: "*/*", timeout: 30_000, signal });
    const manifest = await start.text();
    if (!start.ok) throw new YoloError("resolve_failed", `Plex could not start the transcode (${start.status})`);
    return { url: new URL(startPath, plex.url).href, manifest, video };
  }

  // WebVTT of a whole text subtitle, or `{ pending }` while an embedded one is
  // extracted. With `window` (a growing track, read by a screen as it
  // plays), the cues around the screen's position, read from the file at
  // once while the whole track is not ready; without one, every cue made so
  // far.
  async function subtitleText(ratingKey, partStreams, trackId, { growing = false, window = null } = {}) {
    const id = streamId(trackId);
    const stream = partStreams.find((candidate) => candidate.streamType === 3 && String(candidate.id) === id);
    if (!stream) throw new YoloError("not_found", `This item has no subtitle ${trackId}`);
    if (!isPlexTextSubtitle(stream)) throw new YoloError("not_found", "Image subtitles are rendered by Plex");
    if (!subtitleCache) throw new YoloError("not_found", "Text subtitles need the plugin's cache directory");
    const versionInfo = await plexSubtitleVersionInfo(stream);
    let cached = await subtitleCache.getCached(ratingKey, stream, versionInfo);
    if (cached && growing && window) return windowVtt(vttCues(cached.vtt), window);
    if (!cached && isEmbeddedPlexTextSubtitle(stream)) {
      scheduleExtraction(ratingKey, stream, versionInfo);
      if (!growing) return { pending: true, retryAfter: 30 };
      const input = embeddedInput(stream, versionInfo);
      if (!input) throw new YoloError("not_found", "The subtitle's media file cannot be read");
      return windows.read(subtitleCache.cacheKey(ratingKey, stream, versionInfo), stream, input, window);
    }
    cached ||= await subtitleCache.get(ratingKey, stream, loadSubtitleBuffer, versionInfo);
    return cached.vtt;
  }

  // Plex's own watch position, so other Plex apps continue from here.
  async function reportProgress(ratingKey, session, { position, status }) {
    const params = new URLSearchParams({
      key: ratingKey,
      identifier: "com.plexapp.plugins.library",
      time: String(Math.floor(Math.max(0, Number(position) || 0) * 1000)),
      state: status === "paused" ? "paused" : "playing",
    });
    await plex.raw(`/:/progress?${params}`, { accept: "*/*", timeout: 5_000, headers: { "X-Plex-Client-Identifier": `yolo-${session}` } }).catch(() => {});
  }

  async function stopTranscode(session) {
    try {
      await plex.raw(`/video/:/transcode/universal/stop?${new URLSearchParams({ session })}`, { accept: "*/*", timeout: 5_000 });
    } catch (error) {
      logger.warn?.(`could not stop transcode ${session}: ${error.message}`);
    }
  }

  return {
    // WebVTT of a text subtitle while the item is not playing (transcripts).
    async subtitle(ratingKey, trackId) {
      const part = (await plex.metadata(String(ratingKey))).Media?.[0]?.Part?.[0];
      if (!part) throw new YoloError("not_found", "This Plex item has no file");
      return subtitleText(String(ratingKey), plexSubtitleStreamsForPart(part), trackId);
    },

    async prepare(source, { startTime = null, reason = "play", chooseTracks, limits = null, capabilities = {}, network = "tunnel", playable = null } = {}) {
      const ratingKey = String(source.id);
      const meta = await plex.metadata(ratingKey);
      const media = meta.Media?.[0];
      const part = media?.Part?.[0];
      if (!part) throw new YoloError("resolve_failed", "This Plex item has no playable file");

      // A frame for an agent (Agent Note 2026-10-13-video-frames): the node
      // reads the original file itself, so nothing is transcoded, no
      // subtitle is converted, and the part's track selection in Plex stays
      // as the owner left it.
      if (reason === "frame" && part.key) {
        const item = itemFromMetadata(meta);
        return {
          title: item.title,
          artwork: item.artwork,
          duration: Number(meta.duration) > 0 ? Math.round(Number(meta.duration) / 1000) : null,
          isLive: false,
          startTime: Math.max(0, Number(startTime) || 0),
          tracks: { subtitles: [], audio: [], selected: { subtitles: [], audio: null } },
          input: { type: "file", url: new URL(part.key, plex.url).href, headers: { Accept: "*/*", "X-Plex-Token": plex.token }, cache: false },
        };
      }
      const partStreams = plexSubtitleStreamsForPart(part);
      const candidates = await listSubtitles(ratingKey, partStreams);
      const subtitleDescriptors = burnSubtitles ? candidates : candidates.filter((track) => track.delivery === "external");
      const available = { subtitles: subtitleDescriptors.map(subtitleTrack), audio: tracksFromPart(part).audio };
      const chosen = chooseTracks ? chooseTracks(available) : { subtitles: [], audio: null };

      // The player shows one Plex subtitle at a time.
      let chosenSubtitle = chosen.subtitles[0] ? subtitleDescriptors.find((descriptor) => `plex:${descriptor.id}` === String(chosen.subtitles[0])) : null;
      let burnStreamId = null;
      const delivered = new Map(subtitleDescriptors.map((descriptor) => [String(descriptor.id), descriptor]));
      if (chosenSubtitle?.delivery === "external") {
        const stream = partStreams.find((candidate) => candidate.streamType === 3 && String(candidate.id) === String(chosenSubtitle.id));
        const versionInfo = await plexSubtitleVersionInfo(stream);
        if (isEmbeddedPlexTextSubtitle(stream)) {
          // Extracting the whole track reads the whole file, minutes for a
          // large one: it starts now, and the screen reads the track as it
          // grows meanwhile. Burning it in instead would make Plex transcode
          // the video.
          if (!await subtitleCache.getCached(ratingKey, stream, versionInfo)) scheduleExtraction(ratingKey, stream, versionInfo);
        } else {
          const resolved = await resolvePlexSubtitleDelivery(chosenSubtitle, () => subtitleCache.get(ratingKey, stream, loadSubtitleBuffer, versionInfo));
          if (resolved.fallback && !burnSubtitles) {
            logger.warn?.(`text subtitle conversion failed, skipping track: ${resolved.error.message}`);
            delivered.delete(String(stream.id));
            chosenSubtitle = null;
          } else {
            if (resolved.fallback) logger.warn?.(`text subtitle conversion failed, burning in: ${resolved.error.message}`);
            delivered.set(String(stream.id), resolved.subtitle);
            burnStreamId = resolved.burnSubtitleStreamID;
          }
        }
      } else if (chosenSubtitle) {
        burnStreamId = chosenSubtitle.id;
      }
      // Embedded text tracks not extracted yet, chosen or not (choosing one
      // later keeps the stream), are growing tracks.
      const growing = new Set();
      for (const descriptor of subtitleDescriptors) {
        const stream = partStreams.find((candidate) => candidate.streamType === 3 && String(candidate.id) === String(descriptor.id));
        if (descriptor.delivery !== "external" || !isEmbeddedPlexTextSubtitle(stream)) continue;
        if (!await subtitleCache.getCached(ratingKey, stream, await plexSubtitleVersionInfo(stream))) growing.add(String(descriptor.id));
      }
      const subtitle = (trackId, window = null) => subtitleText(ratingKey, partStreams, trackId, { growing: growing.has(streamId(trackId)), window });
      const audioStreamId = chosen.audio ? streamId(chosen.audio) : null;

      // The part's selection is what Plex's transcoder burns in and plays.
      const selection = new URLSearchParams({ allParts: "1", subtitleStreamID: burnStreamId ? String(burnStreamId) : "0" });
      if (audioStreamId) selection.set("audioStreamID", audioStreamId);
      const put = await plex.raw(`/library/parts/${encodeURIComponent(part.id)}?${selection}`, { method: "PUT", accept: "*/*" });
      if (!put.ok) logger.warn?.(`Plex did not accept the track selection (${put.status})`);

      // Yolo's position wins; without one, resume where Plex left off.
      const resumeMs = startTime != null ? Math.max(0, Number(startTime) || 0) * 1000 : Number(meta.viewOffset) || 0;
      const session = `yolo-${randomBytes(8).toString("hex")}`;
      const item = itemFromMetadata(meta);
      const subtitleTracks = [...delivered.values()].map((descriptor) => subtitleTrack(descriptor, growing.has(String(descriptor.id))));
      const common = {
        title: item.title,
        artwork: item.artwork,
        ...(item.parents ? { parents: item.parents } : {}),
        duration: Number(meta.duration) > 0 ? Math.round(Number(meta.duration) / 1000) : null,
        isLive: false,
        startTime: resumeMs / 1000,
        tracks: {
          subtitles: subtitleTracks,
          audio: available.audio,
          selected: { subtitles: chosenSubtitle ? [`plex:${chosenSubtitle.id}`] : [], audio: audioStreamId ? `plex:${audioStreamId}` : null },
        },
      };

      if (network === "lan" && typeof playable === "function" && part.key) {
        const original = describeOriginal(media, part);
        const verdict = playable(original);
        const defaultAudio = fileAudio(part);
        const audioIsDefault = !audioStreamId || String(audioStreamId) === String(defaultAudio?.id);
        const direct = verdict.decision === "direct" && !burnStreamId && audioIsDefault;
        logger.info?.(`LAN decision for ${ratingKey}: ${direct ? "direct play" : `${verdict.decision} (${[...verdict.reasons, ...(burnStreamId ? ["burned subtitle"] : []), ...(audioIsDefault ? [] : ["chosen audio"])].join(", ")})`}`);
        if (direct) {
          return {
            ...common,
            profile: {
              width: original.video?.width ?? null, height: original.video?.height ?? null, videoKbps: original.kbps, audioKbps: 0,
              videoCodec: original.video?.codec ?? null, audioCodec: original.audio[0]?.codec ?? null, split: false, original: true,
            },
            // The token goes as a header from the node; the device sees only /m/… URLs.
            input: { type: "file", url: new URL(part.key, plex.url).href, headers: { Accept: "*/*", "X-Plex-Token": plex.token }, cache: false },
            subtitle,
            progress: (report) => reportProgress(ratingKey, session, report),
          };
        }
      }

      // A <video> page and a native app size the picture from the screen;
      // the car's canvas keeps its fixed profile.
      const quality = capabilities.renderer === "html5-video" || capabilities.renderer === "native"
        ? deviceProfile({
          original: describeOriginal(media, part),
          verdict: typeof playable === "function" ? playable(describeOriginal(media, part)) : null,
          burn: Boolean(burnStreamId),
          videoBitrate, capabilities, limits,
        })
        : transcodeProfile(videoBitrate, limits);
      const transcode = await startTranscode(ratingKey, {
        subtitleStreamID: burnStreamId,
        audioStreamID: audioStreamId,
        offsetSec: resumeMs ? Math.floor(resumeMs / 1000) : 0,
        session,
        videoBitrate: quality.videoBitrate,
        maxVideoBitrate: quality.maxVideoBitrate,
        videoResolution: quality.videoResolution,
        profileExtra: quality.profileExtra,
      });
      // What Plex said it sends, else what it was asked for.
      const { video = null } = transcode;
      const copied = Boolean(quality.copyKbps && video?.copied);

      let stopped = false;
      return {
        ...common,
        profile: {
          width: video?.width ?? quality.width, height: video?.height ?? quality.height,
          videoKbps: copied ? quality.copyKbps : Math.min(quality.videoBitrate, Number(limits?.maxVideoKbps) || Infinity),
          audioKbps: 128, videoCodec: video?.codec ?? "avc1", split: false, ...(copied ? { original: true } : {}),
        },
        input: {
          type: "hls",
          url: transcode.url,
          manifest: transcode.manifest,
          headers: { Accept: "*/*", "X-Plex-Token": plex.token },
          trimToStart: true,
          transcoder: true,
          cache: false,
        },
        subtitle,
        async health() {
          try {
            const response = await plex.raw("/transcode/sessions", { timeout: 2_000 });
            return response.ok ? sessionHealth(await response.json(), session) : "unknown";
          } catch {
            return "unknown";
          }
        },
        progress: (report) => reportProgress(ratingKey, session, report),
        async stop() {
          if (stopped) return;
          stopped = true;
          await stopTranscode(session);
        },
      };
    },
  };
}
