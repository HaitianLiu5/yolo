// First, so every module after it finds what an old engine lacks.
import "./old-engine.js";
import { state } from "./state.js";
import { nextAvailable, previousAvailable, share, sourceKeyOf, subscribe, upNextFor } from "./store.js";
import { createDetails } from "./details.js";
import { initRouter, parseRoute, navigate } from "./router.js";
import { closeMenus, initControls, mediaTitleText, noteInputMode, setMediaTitle, showControls, showPlaybackNotice, updatePlayButton, updateTransport, updateVolumeButton } from "./controls.js";
import { tvName } from "./device-fingerprint.js";
import { initTvRemote } from "./tv-remote.js";
import {
  applyTracks, leavePlayback, play, stop, togglePlayPause, initMediaSession, updateMediaSession,
  reportProgress, setPlayerCallbacks, setRealtime, getPlaybackPosition, noteStreamSelected, setPlaybackEngine, setMediaPaths,
  danmaku, danmakuSettings, openingPlayerMenu, setHoldSpeed, setPlaybackSpeed, keptView, noteHubState, reopenKept, streamLoadingFor,
  remindKept, beginStarting,
} from "./player.js";
import { finishedHere, finishedOnScreen, forgetFinished, forgetPausedHere, noteLeft, pausedHereFor, streamLeftFor } from "./unheard.js";
import { createOnItsWay } from "./on-its-way.js";
import { seekHere, seekToTime } from "./seek.js";
import { rejoinBuilt, rejoinHubItem, rejoinHubStream } from "./stream-recovery.js";
import { clearStartLoading, noteStreamArrived, showLoading, showPlaybackError } from "./player-screens.js";
import { showStatus } from "./status.js";
import { setTitlesListener, shownTitle } from "./titles.js";
import { endedMessage, initUpNext, showingFinished } from "./up-next.js";
import { createOwnActions, createSettledCommands, danmakuToApply, missedCommands, subtitlesToFollow } from "./missed-commands.js";
import {
  clearSearch, dropStartData, dropWaitingTap, forgetShownRows, loadBrowseScreen, openEpisodes, openLibrary, prefetchHome,
  setBrowseContext, showCachedHome, startPlayback, tapsSoFar, continueOnThisScreen,
} from "./browse.js";
import { updateAudioUI, updateSubsUI } from "./track-menus.js";
import { api, authHeaders, getCredential, saveCredential, setUnauthorizedHandler, thisDeviceId } from "./api.js";
import { readStored, writeStored } from "./stored.js";
import { pairDevice } from "./pairing.js";
import { warmAudioOutput } from "./audio-output.js";
import { importHls } from "./engine/native-video-player.js";
import { createMode } from "./mode.js";
import { createAsk } from "./ask.js";
import { canvasCapability, createCanvas } from "./canvas.js";
import { createRemote } from "./remote.js";
import { createSettings } from "./settings.js";
import { startShare } from "./share.js";
import { createMediaPaths } from "./media-paths.js";
import { buildFreshPlaybackSessionRequest } from "./playback-recovery.js";
import { qualityChoice } from "./quality-monitor.js";
import { playOnThisDevice, requestStream, setPlaybackChannel, setPlaybackNetwork } from "./playback.js";
import { createRealtime, describeDevice } from "./realtime.js";
import { resumeDecision } from "./resume-decision.js";
import { createDisplayScale, isEligible } from "./display-scale.js";
import { disableExternalSubtitle, loadSubtitleTrack, renderSubtitle } from "./subtitles.js";
import { deviceEvents, installDeviceTelemetry, recordDeviceEvent } from "./telemetry/device-events.js";
import { createEnvironmentReporter } from "./telemetry/environment.js";
import { createHomeCache, forgetHomeCaches } from "./home-cache.js";
import { createConnectionIndicator } from "./connection-indicator.js";
import { endLaunch, launching, LAUNCH_AT_MOST_MS } from "./launch.js";
import { learnAccountLanguage, t, translateDocument } from "./i18n.js";

// The page's own text in this screen's language, before anything draws.
translateDocument();

// The player's entry point, for car mode and for web mode in a
// computer's or phone's browser (Agent Note 2026-10-11-yolo-web-client):
// the mode, pairing, the realtime channel to Yolo's Hub
// (Agent Note 2026-10-07-hub-and-realtime-channel), routing, settings, and
// the remote. Playback itself is player.js.
//
// A paired screen never waits on the realtime channel to show something
// (Agent Note 2026-10-11-yolo-web-client): it starts on what it showed last
// time (home-cache.js), or, with nothing kept, on the launch mark
// (launch.js) until its first screen is ready, and connects meanwhile.

// --- Player callbacks (break circular dep player↔browse) -------------

// What the owner did on this screen that Yolo may not have heard yet: a
// command a reconnect lost does not overrule it (missed-commands.js).
const ownActions = createOwnActions({ confirm: (heard) => realtime.confirm(heard) });

// A player kept behind the home screen, its picture, or its release: the
// now-playing bar shows it.
setPlayerCallbacks({ keptChanged: () => remote.update(), ownAction: (kind) => ownActions.note(kind) });

initControls({
  // Under "Finished" the centre button plays the item again (up-next.js).
  onTogglePlayPause: () => (showingFinished() ? playAgain() : togglePlayPause()),
  onStop: stop,
  onSeekToTime: seekHere,
  onSetVolume: (v) => { if (state.player) state.player.setVolume(v); },
  onPrevious: () => void playerCommand("/v1/playback/previous", "Previous"),
  onNext: () => void playNext(),
  onHoldSpeed: setHoldSpeed,
  onSetSpeed: setPlaybackSpeed,
  // A car's screen is a touch screen, also when paired as a browser.
  isTouchScreen: () => mode.car || mode.fingerprint.tesla,
  onOpenMenu: openingPlayerMenu,
});

// A TV's remote moves focus and closes what is on top: on a screen paired as
// a TV, or in a smart TV's own engine before it pairs.
const tvRemote = initTvRemote({ enabled: () => mode.kind === "tv" || Boolean(tvName(navigator.userAgent)), showControls });

// --- Previous and next in the player -----------------------------------

// The Hub's `previous` walks back through Yolo's history and `next` forward
// again, then to the queue's head (Agent Note
// 2026-10-07-hub-and-realtime-channel); their buttons show only when there
// is one (store.js decides). Without a walk, previous plays the latest other
// item in history, read here once for each item.
let recentHistory = null;
let transportItem = null;

function updatePlayerTransport() {
  const current = sourceKeyOf(state.source);
  updateTransport({
    previous: previousAvailable({ current, recentHistory }),
    next: nextAvailable({ current }),
  });
}

subscribe(["hub", "queue"], updatePlayerTransport);

initUpNext({
  playNow: () => void playNext(),
  play: (ref, item) => void startHere(() => playOnThisDevice(ref), "Play", item),
  playAgain: () => void playAgain(),
  starting: beginStarting,
  finishedHere,
});

// Asked once for each new item, not for its seeks and rebuilds; a share
// link's page has no history to ask for.
function noteTransportItem() {
  if (parseRoute().view === "share") return;
  const key = sourceKeyOf(state.source);
  if (key === transportItem) {
    updatePlayerTransport();
    return;
  }
  transportItem = key;
  void api("/v1/history?limit=5", { label: "History", retries: 0 }).then((history) => {
    // A show's entry is keyed by the show; it plays its episode.
    recentHistory = (Array.isArray(history) ? history : []).map((entry) => sourceKeyOf(entry.source) ?? entry.sourceKey);
  }, () => {}).finally(updatePlayerTransport);
}

// A press on the player that plays something else here (previous, next,
// Play now, a card on the end screen): the screen answers it at once with
// what it plays, when known (beginStarting), while Yolo prepares the stream;
// a refusal puts the screen back and says why. One at a time.
let pressPending = false;
async function startHere(request, label, item = null) {
  if (pressPending) return;
  pressPending = true;
  const started = beginStarting(item);
  try {
    await request();
  } catch (error) {
    started.cancel();
    showPlaybackNotice(error.message || `${label} failed`);
  } finally {
    pressPending = false;
  }
}

// The player's own previous and next play on this screen, whichever screen
// Yolo counts as active (an offline one, say).
function playerCommand(path, label, item = null) {
  return startHere(() => api(path, { method: "POST", body: { deviceId: state.deviceId }, label, retries: 0 }), label, item);
}

// The item that ended here, from its start (Yolo starts a finished item over).
function playAgain() {
  const source = state.source;
  return source ? startHere(() => playOnThisDevice({ source }), "Play again") : undefined;
}

// Next plays what the Hub's state names (Agent Note 2026-10-23-up-next).
function playNext() {
  return playerCommand("/v1/playback/next", "Next", upNextFor()?.item ?? null);
}

// --- Router ----------------------------------------------------------

let routeTransitionGeneration = 0;
let currentView = parseRoute().view;
// Settings opened from the home screen pushed /settings: closing goes back.
let settingsPushed = false;
let settingsByKeyboard = false;

const homeShown = () => !document.getElementById("overlay").classList.contains("hidden")
  && !document.getElementById("browse-screen").classList.contains("hidden");

// The loading screen of a stream on its way here (on-its-way.js).
const onItsWay = createOnItsWay({ navigate, parseRoute });
// The owner left the start's loading screen before the welcome: the
// welcome resumes nothing.
let startLeft = false;

// Back from the loading screen, before the stream's `load`: the stream is
// left, as Back from the player leaves it. A resume's item waits in the
// now-playing bar (Yolo hears `idle`, and again after a lost report).
function leaveOnItsWay() {
  const left = onItsWay.leave();
  if (startLoading) {
    startLoading = false;
    startLeft = true;
  }
  const resume = left?.resume;
  if (resume?.sessionId) {
    noteLeft(resume.sessionId, resume.position);
    if (state.welcomed) realtime.send({ type: "report", sessionId: resume.sessionId, status: "idle", position: resume.position });
  }
  recordDeviceEvent("left_loading", { resume: Boolean(resume), sent: Boolean(left?.request) });
  clearStartLoading();
}

// The `load` of a stream the owner left while it loaded: Yolo hears it
// left at once, and nothing shows. With a player on screen (a kept one the
// owner showed again), Yolo built that stream in place of the one on
// screen: a new stream of what plays replaces it, where the player is.
function leaveLoad(message) {
  const sessionId = message.stream?.sessionId;
  const position = Number(message.startTime ?? message.stream?.startTime ?? 0) || 0;
  recordDeviceEvent("left_load", { reason: message.reason || null, onScreen: Boolean(state.player) });
  if (!sessionId) return;
  if (state.player) {
    rejoinBuilt(state.player, sessionId, getPlaybackPosition());
    return;
  }
  noteLeft(sessionId, position);
  realtime.send({ type: "report", sessionId, status: "idle", position });
}

initRouter((route, navigation) => {
  const previous = currentView;
  currentView = route.view;
  if (route.view !== "player" && onItsWay.waiting && !state.player) leaveOnItsWay();
  canvas.refresh();
  const generation = ++routeTransitionGeneration;
  if (route.view === "settings") {
    void enterSettingsRoute(generation).catch((error) => console.error("[router] Failed to open settings:", error));
    return;
  }
  settings.close();
  if (previous === "settings") settingsPushed = false;
  // Leaving settings over the home screen keeps the home screen as it was.
  if (previous === "settings" && route.view === "browse" && homeShown()) return;
  if (route.view === "browse") {
    loadRoute(generation, enterBrowseRoute, (error) => t("Failed to load home screen: {error}", { error: error.message }));
    return;
  }
  if (route.view === "library") {
    loadRoute(generation, (next) => enterLibraryRoute(route, next), (error) => t("Failed to load home screen: {error}", { error: error.message }));
    return;
  }
  if (route.view === "show" && navigation?.source === "popstate") {
    loadRoute(generation, (next) => enterShowRoute(route, next), (error) => t("Failed to load show: {error}", { error: error.message }));
    return;
  }
  if (route.view === "player" && navigation?.source === "popstate") {
    // Forward to the player kept behind the home screen: it shows again.
    if (reopenKept({ reason: "history" })) return;
    loadRoute(generation, () => resumeFromHub(), (error) => t("Failed to resume playback: {error}", { error: error.message }));
  }
  // Push navigation to player/show is completed by the action that initiated it.
});

// A route's load, `load(generation)`; when it fails, and nothing newer came
// since, `message(error)` offers to try it again, or the home screen.
function loadRoute(generation, load, message) {
  void load(generation).catch((error) => {
    console.error("[router] Failed to load the route:", error);
    if (generation !== routeTransitionGeneration) return;
    showStatus(message(error), {
      actions: failedActions(() => {
        showStatus("", { waiting: true });
        loadRoute(++routeTransitionGeneration, load, message);
      }),
    });
  });
}

// What a load that failed under the status message offers: trying it
// again, and the home screen when it was not the home screen that failed.
function failedActions(retry) {
  const actions = [{ label: t("Try again"), onClick: retry, primary: true }];
  if (parseRoute().view !== "browse") actions.push({ label: t("Home"), onClick: () => navigate("/") });
  return actions;
}

// Back to the home screen, a show, or settings keeps the player behind it
// for the now-playing bar (player.js).
async function enterBrowseRoute(generation) {
  await leavePlayback({ keep: true });
  const isCurrent = () => generation === routeTransitionGeneration && parseRoute().view === "browse";
  if (!isCurrent()) return;
  await loadBrowseScreen({ isCurrent });
}

async function enterLibraryRoute(route, generation) {
  await leavePlayback({ keep: true });
  if (generation === routeTransitionGeneration) openLibrary(route.type);
}

async function enterSettingsRoute(generation) {
  if (!homeShown()) {
    await leavePlayback({ keep: true });
    await loadBrowseScreen({ isCurrent: () => generation === routeTransitionGeneration });
  }
  if (generation !== routeTransitionGeneration) return;
  await settings.show({ instant: settingsByKeyboard });
  settingsByKeyboard = false;
}

async function enterShowRoute(route, generation) {
  await leavePlayback({ keep: true });
  const isCurrent = () => {
    const current = parseRoute();
    return generation === routeTransitionGeneration && current.view === "show" && current.itemId === route.itemId;
  };
  if (!isCurrent()) return;
  await loadBrowseScreen({ isCurrent, revealBrowse: false });
  if (!isCurrent()) return;
  await openEpisodes({ id: route.itemId }, { updateRoute: false, isCurrent });
}

// --- Sound via user gesture -------------------------------------------

// Playback tries to start with sound by itself (player.js). When the browser
// blocks that, it plays muted with a "tap for sound" hint; the first tap
// anywhere on the page unlocks sound, and while a player is still muted by
// the browser, every tap tries again. A tap never starts or stops playback
// by itself here.
function unlockAudio(event) {
  const firstGesture = !state.audioUnlocked;
  if (!firstGesture && !state.audioBlocked) return;
  state.audioUnlocked = true;
  // The tap that brings sound back should not also mute it.
  if (state.audioBlocked && event?.target?.closest?.("#btn-volume")) event.stopImmediatePropagation();
  if (firstGesture) {
    console.log("[player] Audio unlocked");
    warmAudioOutput({ engine: mode.engine });
  }
  // resume() must start inside the gesture: enableAudioOutput calls it
  // before awaiting anything.
  if (state.player?.enableAudioOutput) {
    void state.player.enableAudioOutput().catch(() => {});
    updateVolumeButton();
  }

  // Sync Media Session after user gesture so Tesla car UI shows correct playback state
  if (state.isPlaying) updateMediaSession();
}

document.addEventListener("click", unlockAudio, true);
document.addEventListener("touchstart", unlockAudio, true);

initMediaSession();

// --- Connection status -----------------------------------------------

// Connecting and reconnecting say nothing; a channel down for a few
// seconds dims the home header's logo (connection-indicator.js) and tells
// screen readers.
const connectionStatus = document.getElementById("connection-status");
const brand = document.querySelector(".home-header .brand");
const connection = createConnectionIndicator({
  show: () => {
    document.getElementById("app").classList.add("offline");
    connectionStatus.textContent = t("Not connected to Yolo. Reconnecting.");
    brand?.setAttribute("title", t("Not connected to Yolo. Reconnecting."));
  },
  hide: () => {
    document.getElementById("app").classList.remove("offline");
    connectionStatus.textContent = "";
    brand?.removeAttribute("title");
  },
});

// Another window of this screen said hello later and plays now; this one
// offers to take over (a new connection makes it the playing one again).
// The owner's own wait follows: the spinner alone until the welcome.
// This screen's own session, as the Hub names it in `state`; before the
// first welcome, its credential says which device it is.
const ownSession = (hub) => !hub?.deviceId || hub.deviceId === thisDeviceId();

// Another screen's session changed: kept by device id while it has an
// item, for the now-playing bar and "Continue from another screen".
function shareSession(session) {
  const sessions = { ...state.sessions };
  if (session.item && session.status !== "idle") sessions[session.deviceId] = session;
  else delete sessions[session.deviceId];
  share({ sessions });
}

// Another window of this screen replaced this one (`deactivate`), until a
// welcome says this window took the screen back.
let replacedHere = false;

function showReplacedState() {
  document.getElementById("browse-screen").classList.add("hidden");
  const takeOver = () => {
    showStatus("", { waiting: true });
    realtime.reconnect();
  };
  showStatus(t("Yolo is open in another window"), {
    actions: [
      { label: t("Take over here"), onClick: takeOver, primary: true, id: "btn-take-over" },
      { label: t("Try again"), onClick: takeOver },
    ],
  });
}

// --- This device: car or web ------------------------------------------

// The mode (mode.js) decides the layout, the display size, where a
// tap plays, and the capabilities in `hello`. Yolo's type for this device
// can change it later (the owner's choice wins over the fingerprint).
const mode = createMode({
  onChange: () => {
    displayScale.setEligible(displayEligible());
    settings.displayChanged();
    remote.update();
    ask.modeChanged();
    noteInputMode();
  },
});
// A computer's mouse gets the desktop player's controls; the car never does.
noteInputMode();
// Each new stream plays with the mode's engine: canvas in a Tesla, whatever
// its type, and the browser's <video> element on the web
// (Agent Note 2026-10-12-two-playback-engines).
setPlaybackEngine(() => ({ engine: mode.engine, native: mode.native }));
// What agents place on this screen (Agent Note 2026-10-21-agent-canvas).
const canvas = createCanvas({ get car() { return mode.car; }, notify: say, onDrawn: () => tvRemote.canvasDrawn() });

// --- Yolo's Hub --------------------------------------------------------

const realtime = createRealtime({
  describe: () => ({ ...describeDevice(), capabilities: { ...mode.capabilities(), canvas: canvasCapability({ car: mode.car }) } }),
  onMessage: handleMessage,
  onStatus: (status) => connection.status(status),
  onRevoked: () => void repair(),
  onEvent: (type, fields) => {
    recordDeviceEvent(type, fields);
    // What this browser is, again, if a reconnect finds it changed (a
    // window resize, fullscreen).
    if (type === "realtime_welcome") void environment.report("reconnect");
  },
});
setRealtime(realtime);
// This device's own play requests wait until the channel is welcomed.
setPlaybackChannel(realtime);

// Resolves once Yolo's Hub has welcomed this page (at once after the first
// welcome): what the page shows from its cache until then is for looking
// only, and a press on it waits for this. Rejects after realtime.js's wait.
const whenWelcomed = () => (state.welcomed ? Promise.resolve() : realtime.whenReady());

// What this screen shows, kept for its next start (home-cache.js), per
// paired device: a new pairing starts a new record.
let homeCache = createHomeCache(getCredential()?.deviceId);
const keepForNextStart = () => homeCache.flush();
window.addEventListener("pagehide", keepForNextStart);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") keepForNextStart();
});

// Media paths (media-paths.js): which of the paths the welcome lists this
// screen's media takes. Play requests and recoveries name it.
const mediaPaths = createMediaPaths({
  send: (message) => realtime.send(message),
  record: recordDeviceEvent,
  onChange: () => settings.pathsChanged(),
  playing: () => Boolean(state.player),
  relayTest: () => (getCredential() ? { url: `${location.origin}/v1/media/speed`, headers: authHeaders() } : null),
  quality: qualityChoice,
  // The car plays away from home: no home network unless the owner turns it on.
  lanByDefault: () => !(mode.car || mode.fingerprint.tesla),
});
setMediaPaths(mediaPaths);
setPlaybackNetwork(mediaPaths);

// Device events to Yolo's logs (telemetry/device-events.js). A wake probes
// the realtime connection at once: it may have died while the page slept,
// and requests wait for the answer (realtime.whenReady).
installDeviceTelemetry({ onWake: () => realtime.probe() });
// What this browser is (`env`): the Tesla browser's user agent no longer
// says so, so its detection is designed from these reports.
const environment = createEnvironmentReporter({ record: recordDeviceEvent });
void environment.report("page_load");

// --- Display size --------------------------------------------------------

// How big everything looks (display-scale.js), in the car only, chosen in
// settings. A change re-lays out the page and is reported, with what the
// browser made of it.
const displayEligible = () => isEligible({ car: mode.car, devicePixelRatio: window.__yoloDisplayBoot?.devicePixelRatio ?? window.devicePixelRatio });
const displayScale = createDisplayScale({
  eligible: displayEligible(),
  record: recordDeviceEvent,
  onChange: (reason) => void environment.report(`display_scale:${reason}`),
});
displayScale.init();

// --- Home notices, the remote, settings ------------------------------------

const homeNotice = document.getElementById("home-notice");
let homeNoticeTimer = null;
function notify(text) {
  homeNotice.textContent = text;
  homeNotice.classList.remove("hidden");
  clearTimeout(homeNoticeTimer);
  homeNoticeTimer = setTimeout(() => homeNotice.classList.add("hidden"), 4_000);
}

// A short line where the owner looks: over the picture while the player
// shows, else over the home screen.
function say(text) {
  if (state.player && document.getElementById("overlay").classList.contains("hidden")) showPlaybackNotice(text);
  else notify(text);
}

const remote = createRemote({
  bar: document.getElementById("now-playing"),
  picker: document.getElementById("device-picker"),
  mode,
  notify,
  play: startPlayback,
  kept: keptView,
  reopen: (sessionId) => reopenKept({ sessionId }),
  welcomed: whenWelcomed,
  continueHere: continueOnThisScreen,
});
setBrowseContext({
  details: (itemId, options) => void details.show(itemId, options),
  mode, remote, notify, remember: (patch) => homeCache.remember(patch), welcomed: whenWelcomed,
  // A tap's stream on its way here, under the loading screen (on-its-way.js):
  // `request` asks for `ref`'s item (its source, item id, or queue entry).
  // It says whether the owner left the loading screen since.
  onItsWay: (request, ref = {}) => {
    const queued = ref.queueItemId ? (state.queue || []).find((entry) => entry.id === ref.queueItemId)?.source : null;
    onItsWay.start({ wants: ref.source || queued ? { source: ref.source || queued } : ref.itemId ? { itemId: ref.itemId } : null });
    onItsWay.sent(request);
    void request.catch(() => onItsWay.arrived(request));
    return () => onItsWay.leftFrom(request);
  },
});

const settings = createSettings({
  dialog: document.getElementById("settings"),
  mode,
  displayScale,
  paths: mediaPaths,
  report: recordDeviceEvent,
  onForget: (options) => forgetThisScreen(options),
  onRequestClose: () => {
    if (settingsPushed) {
      settingsPushed = false;
      history.back();
    } else {
      navigate("/", true);
    }
  },
});

danmakuSettings.subscribe((_settings, reason, changes) => {
  if (reason !== "agent") for (const name of Object.keys(changes || {})) ownActions.note(`danmaku:${name}`);
});

// Asking the owner's agent from the home screen (ask.js). While the
// microphone listens, a player kept behind the home screen plays quietly, so
// its sound does not drown the request.
const ask = createAsk({
  speakFirst: () => mode.car,
  report: recordDeviceEvent,
  duck: (listening) => state.player?.setVolume?.(state.isMuted ? 0 : listening ? 0.1 : 1),
});

document.getElementById("btn-settings").addEventListener("click", (event) => {
  settingsPushed = true;
  settingsByKeyboard = event.detail === 0;
  navigate("/settings");
});

// What plays, in a sheet over it (Agent Note 2026-10-25-metadata-plugins).
const details = createDetails({
  dialog: document.getElementById("details"),
  body: document.getElementById("details-body"),
  closeButton: document.getElementById("details-close"),
});
document.getElementById("btn-details").addEventListener("click", (event) => {
  if (state.source) void details.show(sourceKeyOf(state.source), { instant: event.detail === 0 });
});

// A link for a friend to watch what plays (Agent Note 2026-10-20-share-links),
// for 7 days: through the browser's share sheet where it has one, else
// copied, else shown to copy by hand. The sheet and the clipboard need the
// tap still fresh, which Yolo's answer may outlast.
document.getElementById("btn-share").addEventListener("click", () => void shareWithFriend());

// While Yolo makes the link, the gear's menu stays open and its row says so:
// past the ring's own delay, the loading ring in place of its icon. One at a
// time.
const shareButton = document.getElementById("btn-share");
function shareBusy(busy) {
  if (busy) shareButton.setAttribute("aria-busy", "true");
  else shareButton.removeAttribute("aria-busy");
  shareButton.querySelector(".loading-ring").classList.toggle("on", busy);
}

async function shareWithFriend() {
  if (!state.source || shareButton.hasAttribute("aria-busy")) return;
  let link;
  shareBusy(true);
  try {
    link = await api("/v1/shares", { method: "POST", body: { source: state.source }, timeoutMs: 30_000, retries: 0, label: "Share" });
  } catch (error) {
    showPlaybackNotice(t("Could not share: {error}", { error: error.message }));
    return;
  } finally {
    shareBusy(false);
    closeMenus();
  }
  if (navigator.share) {
    try {
      await navigator.share({ title: link.title, url: link.url });
      return;
    } catch (error) {
      if (error?.name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(link.url);
    showPlaybackNotice(t("Link copied: a friend can watch this for 7 days"));
  } catch {
    window.prompt(t("A friend can watch this for 7 days at"), link.url);
  }
}

// Yolo's device list: names for the remote and settings, and this device's
// type, which may change the mode.
// `profiles`, when the Hub sends them, are the owner's list, and this
// screen's default profile is its device's (Agent Note 2026-10-31-screen-sessions).
function applyDevices(devices, profiles = null) {
  state.devices = Array.isArray(devices) ? devices : [];
  homeCache.remember({ devices: state.devices });
  if (Array.isArray(profiles)) state.profiles = profiles;
  const mine = state.devices.find((device) => device.id === state.deviceId);
  if (mine) mode.setKind(mine.kind);
  if (mine?.profile) state.profile = state.profiles.find((profile) => profile.id === mine.profile) ?? state.profile;
  remote.update();
  settings.devicesChanged();
  // Who watches here decides which sessions the card offers.
  share({ sessions: state.sessions });
}

async function refreshDevices() {
  try {
    const answer = await api("/v1/devices", { label: "Devices", retries: 0 });
    applyDevices(answer.devices, answer.profiles);
  } catch {
    // The `devices` broadcast after this hello brings them too.
  }
}

// The owner removed this device, or it forgot itself: drop the credential
// and pair again. One repair at a time (the 4003 close and a 401 both ask).
let repairing = null;
function repair() {
  repairing ??= (async () => {
    realtime.stop();
    connection.reset();
    saveCredential(null);
    // What this device showed is not the next device's: its record goes,
    // and nothing it would still write (a pending write, a flush as the
    // page hides) brings it back.
    homeCache.discard();
    homeCache = createHomeCache(null);
    forgetHomeCaches();
    // A press that waited for this device's welcome goes with it; the next
    // device's welcome counts only taps made from here on.
    dropWaitingTap();
    remote.dropWaitingPress();
    dropStartData();
    state.welcomed = false;
    state.deviceId = null;
    state.cachedHub = null;
    settings.close();
    remote.closePicker();
    await leavePlayback();
    if (parseRoute().view !== "browse") history.replaceState(null, "", "/");
    currentView = "browse";
    showStatus(t("This screen is no longer paired"));
    await pairDevice({ self: !mode.car });
    homeCache = createHomeCache(getCredential()?.deviceId);
    startScreen({ boot: false });
  })().finally(() => {
    repairing = null;
  });
  return repairing;
}
setUnauthorizedHandler(() => void repair());

// "Forget this screen" in settings: Yolo deletes this device and its
// credential (DELETE /v1/devices/self), then the screen pairs again.
async function forgetThisScreen({ removed = false } = {}) {
  if (!removed) await api("/v1/devices/self", { method: "DELETE", label: "Forget this screen", retries: 0 });
  settingsPushed = false;
  mode.forget();
  await repair();
}

// The last pause or resume and seek this page dealt with for the stream on
// screen or kept, whether heard or named by a welcome: a welcome naming
// them again changes nothing (missed-commands.js).
const settledCommands = createSettledCommands();
// Per danmaku setting, the id of the last change from Yolo applied to it;
// and what the owner did here unheard before the last welcome, against
// which the Hub's danmaku changes sent again after it are read.
const danmakuHeard = {};
let ownAtWelcome = new Set();

// The stream a pause, resume, or seek is for: the one the Hub names on it,
// whatever this screen shows when it arrives (between two streams, none);
// from a Hub that names none, the stream this screen has or is starting
// (onLoad sets it before the player changes), or the kept one.
const commandStream = (message) => (typeof message.sessionId === "string" ? message.sessionId : state.sessionId || keptView()?.sessionId || null);

// A resume or seek that comes ahead of its connection's welcome for another
// stream than the one this screen has, is starting, or keeps: that
// stream's `load` went with the connection before, and the welcome
// switches the screen to it. Done here, it would play or move the stream
// on screen meanwhile. Over a welcomed connection, a stream's `load` comes
// ahead of its commands, so they go (a seek then moves a seek's stream on
// its way). A pause always goes; with no stream here, a resume plays the
// item this screen left (applyResume).
function forAnotherStream(message, { welcomed }) {
  if (welcomed) return false;
  const here = state.sessionId || keptView()?.sessionId || null;
  return typeof message.sessionId === "string" && Boolean(here) && message.sessionId !== here;
}

// The last seek left for another stream, { sessionId, position }: when the
// welcome switches this screen to that stream, it starts there.
let seekForAnother = null;

// `report: false` when a welcome reports once, after everything it changed.
function applyPause({ report = true } = {}) {
  forgetFinished();
  state.playbackIntent = "paused";
  state.player?.pause().catch(() => {});
  state.isPlaying = false;
  updatePlayButton();
  if (report) reportProgress({ force: true });
}

function applyResume() {
  // This device's item, left paused by Back: the kept player shows and
  // plays on, or a new stream plays it here again.
  forgetPausedHere();
  if (!state.player && (reopenKept({ reason: "resume" }) || remote.resumeHere())) return;
  forgetFinished();
  state.playbackIntent = "playing";
  state.player?.play().catch(() => {});
  updatePlayButton();
}

// The account's language (Agent Note 2026-11-06-account-language): a page
// that shows another loads again in it, unless something is on screen here,
// which goes on and leaves that to a later welcome or load. So does a window
// another window of this screen replaced, whose load would say hello and take
// the screen back from the one that plays. A Hub from before it says nothing,
// and the page keeps the language it knows.
function followAccountLanguage(value) {
  if (value === undefined || !learnAccountLanguage(value) || state.player || keptView() || replacedHere) return false;
  location.reload();
  return true;
}

// Yolo knows titles in this screen's language that it lacked: what the Hub
// sent draws again with them, and so does the player's title.
setTitlesListener(() => {
  share({ hub: state.hub, sessions: state.sessions, queue: state.queue });
  const shown = mediaTitleText();
  const title = shownTitle(state.source, shown);
  if (title !== shown) setMediaTitle(title);
});

function handleMessage(message, { welcomed = true } = {}) {
  switch (message.type) {
    case "welcome":
      onWelcome(message);
      break;
    case "load":
      onLoad(message);
      break;
    case "pause":
      settledCommands.settle(commandStream(message), "playback", message.id);
      applyPause();
      break;
    case "resume":
      settledCommands.settle(commandStream(message), "playback", message.id);
      if (!forAnotherStream(message, { welcomed })) applyResume();
      break;
    case "stop":
      void stop({ keep: false }).catch((error) => console.error("[playback] Stop transition failed:", error));
      break;
    case "seek":
      settledCommands.settle(commandStream(message), "seek", message.id);
      if (forAnotherStream(message, { welcomed })) seekForAnother = { sessionId: message.sessionId, position: Number(message.position) || 0 };
      else seekToTime(Number(message.position) || 0);
      break;
    case "tracks":
      applyTracks(message.tracks, message.selected);
      break;
    // An agent changed this screen's danmaku settings (Agent Note 2026-10-13-danmaku),
    // or the Hub sends one again that this screen never acknowledged (`again`).
    case "danmaku": {
      const patch = danmakuToApply(message, { heard: danmakuHeard, own: ownAtWelcome });
      if (typeof message.id === "string") for (const name of Object.keys(message.settings || {})) danmakuHeard[name] = message.id;
      if (Object.keys(patch).length) danmakuSettings.update(patch, "agent");
      break;
    }
    // Another window of this screen took over. Another screen's play no
    // longer deactivates this one: every screen plays on its own (Agent
    // Note 2026-10-31-screen-sessions).
    case "deactivate":
      if (message.reason === "replaced") {
        replacedHere = true;
        void leavePlayback({ report: false, release: "moved" }).then(showReplacedState);
      }
      break;
    // Every screen's session changes come here; this screen's own is `hub`.
    case "state":
      if (ownSession(message.state)) {
        // Another screen just continued the stream on screen here: it
        // paused already (`pause`), and the player goes behind home as
        // Back leaves it, where the bar says "Continued on …" and takes it
        // back in one tap.
        const handed = Boolean(message.state?.handedTo) && !state.hub?.handedTo && state.player && message.state.sessionId === state.sessionId;
        share({ hub: message.state });
        homeCache.remember({ hub: message.state ?? null });
        noteHubState(message.state);
        if (handed) void stop().catch((error) => console.error("[playback] Leaving a continued stream failed:", error));
      } else {
        shareSession(message.state);
      }
      break;
    // Each screen's queue, `{ deviceId, items }`; this screen keeps its own.
    case "queue":
      if (message.deviceId == null || message.deviceId === state.deviceId) share({ queue: message.items ?? message.queue ?? [] });
      break;
    case "devices":
      applyDevices(message.devices, message.profiles);
      break;
    case "playlists":
      share({ playlists: message.playlists || [] });
      break;
    // The media paths changed (a new home address without a domain): probe them again.
    case "media":
      void mediaPaths.setPaths({ media: message.media }, "paths");
      break;
    case "canvas_ops":
      canvas.ops(message);
      break;
    case "language":
      followAccountLanguage(message.language);
      break;
    default:
      break;
  }
}

// A welcome with `upgrade: true`: the Hub no longer serves this page's
// client protocol, so the page loads the release the Worker serves now
// (Agent Note 2026-10-19-client-protocol). Once a minute at most, so a page
// that is itself refused does not reload without end.
const UPGRADE_RELOAD_KEY = "yolo.upgradeReloadAt";
function reloadForUpgrade() {
  // Private mode: reload anyway.
  const last = Number(readStored(UPGRADE_RELOAD_KEY, { session: true })) || 0;
  writeStored(UPGRADE_RELOAD_KEY, String(Date.now()), { session: true });
  if (Date.now() - last > 60_000) location.reload();
}

function onWelcome(message) {
  if (message.upgrade) {
    reloadForUpgrade();
    return;
  }
  replacedHere = false;
  if (followAccountLanguage(message.language)) return;
  // The first welcome (of this page, or since it paired again): what the
  // page showed from its cache gives way to Yolo's own, and a tap made
  // meanwhile plays (below).
  const tappedFirst = !state.welcomed && tapsSoFar() > tapsAtStart;
  state.welcomed = true;
  state.welcomedAt = performance.now();
  state.cachedHub = null;
  state.deviceId = message.deviceId;
  // Client protocol 2: every other screen's session, and who watches here.
  if (Array.isArray(message.profiles)) state.profiles = message.profiles;
  if (message.profile) state.profile = message.profile;
  share({ hub: message.state, sessions: Object.fromEntries((message.sessions || []).filter((session) => session?.deviceId).map((session) => [session.deviceId, session])) });
  homeCache.remember({ hub: message.state ?? null });
  const hub = message.state || {};
  // What Yolo commanded the stream on screen, or kept, that went with the
  // old connection, read against what the owner did here that Yolo may not
  // have heard (missed-commands.js). Either way, the welcome settles them:
  // the next welcome naming them again changes nothing. From this welcome
  // on, what Yolo sends is newer than anything the owner did before it.
  const kept = state.player ? null : keptView();
  const onScreen = state.player ? state.sessionId : kept?.sessionId ?? null;
  ownAtWelcome = ownActions.take();
  const skippedSeek = seekForAnother;
  seekForAnother = null;
  const missed = missedCommands(message, { deviceId: state.deviceId, sessionId: onScreen, settled: settledCommands, own: ownAtWelcome });
  settledCommands.settleWelcome(message, onScreen);
  noteHubState(message.state, { welcome: true });
  void mediaPaths.setPaths(message);
  // The views redraw from what the welcome changed above, with its queue.
  share({ queue: message.queue || [], playlists: message.playlists || [] });
  canvas.welcome(message.canvas);
  void refreshDevices();
  void ask.refresh();
  // Kept still (the state did not release it): it takes the subtitles and
  // the seek it missed, and a resume it missed shows it again; otherwise
  // it tells the Hub again that it is kept, where it now is.
  if (kept && keptView()?.sessionId === kept.sessionId) {
    const subtitles = followSubtitles(hub, kept);
    if (missed.seek != null) seekToTime(missed.seek);
    noteMissed(missed, { subtitles }, { kept: true });
    if (missed.resume && reopenKept({ sessionId: kept.sessionId, reason: "resume" })) return;
    remindKept();
  }
  if (state.player) {
    // Reconnected while playing: keep going if Yolo still has this device
    // playing this stream; otherwise something changed while offline.
    if (hub.deviceId !== state.deviceId || !hub.sessionId) {
      void leavePlayback({ report: false }).then(() => navigate("/", true));
      return;
    }
    // Yolo has another stream for this screen than the one it plays: that
    // stream's `load` went with the old connection (Yolo sends each once),
    // and the one on screen is one Yolo stopped. The screen asks for it
    // first, in place of the Hub's stream, and its `load` switches over: the
    // same item where the screen is, another item (an agent's play here) as
    // a page that just opened would play it (player.js). Only when that
    // request fails does the screen leave the stream on screen.
    if (hub.sessionId !== state.sessionId) {
      const seekTo = skippedSeek?.sessionId === hub.sessionId ? skippedSeek.position : null;
      if (rejoinHubStream(hub, { seekTo })) return;
      const decision = resumeDecision(hub, state.deviceId);
      if (decision?.finished) {
        realtime.send({ type: "ended", sessionId: decision.sessionId });
      } else if (decision) {
        void rejoinHubItem(hub, decision).catch((error) => {
          console.error("[ws] Failed to play what Yolo has for this screen:", error);
          void leavePlayback({ report: false }).then(() => {
            navigate("/", true);
            showPlaybackError(error, {
              retry: () => void resumeFromHub().catch((retryError) => console.error("[playback] Resume failed:", retryError)),
              back: () => {},
            });
          });
        });
      } else {
        reportProgress({ force: true });
      }
      return;
    }
    // The stream on screen is Yolo's: what Yolo has for it wins over what
    // the screen kept doing while its commands went with the connection.
    // The pause or resume, then the seek, then one report of where that
    // left it.
    const subtitles = followSubtitles(hub, { sessionId: state.sessionId, tracks: state.tracks });
    if (missed.pause) applyPause({ report: false });
    else if (missed.resume) applyResume();
    if (missed.seek != null) seekToTime(missed.seek);
    reportProgress({ force: true });
    // It played to its end here and the `ended` may not have reached Yolo:
    // Yolo plays the queue's next item here now, or stops. Not when Yolo
    // said to pause, or a missed seek moved it off its end.
    const ended = !missed.pause && missed.seek == null && !hub.handedTo && finishedOnScreen();
    if (ended) realtime.send(endedMessage(state.sessionId));
    noteMissed(missed, { subtitles, ended });
    // Another screen continued it while the connection was down: it waits
    // behind home, as when this screen hears it live.
    if (hub.handedTo) void stop().catch((error) => console.error("[playback] Leaving a continued stream failed:", error));
    return;
  }
  // noteHubState said `idle` again for a stream this screen left.
  if (streamLeftFor(hub.sessionId)) noteMissed(missed, { idle: true });
  const restore = () => resumeFromHub({ tappedFirst }).catch((error) => {
    console.error("[ws] Failed to restore playback:", error);
    showStatus(t("Connection restored, but the page failed to load: {error}", { error: error.message }), {
      actions: failedActions(() => {
        showStatus("", { waiting: true });
        void restore();
      }),
    });
  });
  void restore();
}

// The subtitles Yolo chose for the stream on screen, or kept, when a
// `tracks` message that went with the old connection would have switched
// them in place. True when it switched them.
function followSubtitles(hub, { sessionId, tracks }) {
  const subtitles = subtitlesToFollow(hub, { deviceId: state.deviceId, sessionId, tracks });
  if (subtitles) applyTracks(null, { ...tracks?.selected, subtitles });
  return Boolean(subtitles);
}

// `hub_missed` (device telemetry): what a welcome made this screen do, or
// leave out, that a dead connection had kept from it; nothing when it made
// it do nothing. `context` only describes it (`kept`).
function noteMissed(missed, done = {}, context = {}) {
  const fields = {
    pause: missed.pause, resume: missed.resume, resumeHeld: missed.resumeHeld, seek: missed.seek, seekHeld: missed.seekHeld, ...done,
  };
  if (Object.values(fields).some((value) => value === true || typeof value === "number")) recordDeviceEvent("hub_missed", { ...fields, ...context });
}

// Web mode's <video> engine plays HLS through hls.js, a chunk of its
// own: once the home screen shows, the page fetches it while the owner
// chooses, so the first tap does not wait for it. The car never loads it.
function preloadEngine() {
  if (mode.engine !== "native" || mode.native?.hls !== "hls.js") return;
  const whenIdle = window.requestIdleCallback ?? ((task) => setTimeout(task, 500));
  whenIdle(() => void importHls().catch(() => {}), { timeout: 2_000 });
}

// A fresh page (reload, the car waking up) while Yolo has this device's
// item: ask for a new stream at the saved position, playing if it was
// playing or was interrupted while playing, however long ago; paused if the
// owner paused it (resume-decision.js). Otherwise show the home or show
// route, where an item left with Back waits in the now-playing bar. The
// request is a recovery: if the player is already asking for one, this
// joins it instead of superseding it. `tappedFirst`: the owner tapped an
// item on this page before its first welcome, which plays instead.
async function resumeFromHub({ tappedFirst = false } = {}) {
  const hub = state.hub;
  // The loading screen a start showed for what it expected to resume
  // (showStart): it goes on into what follows, or goes below.
  const fromStart = startLoading;
  startLoading = false;
  const left = startLeft;
  startLeft = false;
  // That session's `load` came already (just before the welcome), and its
  // stream is starting while the old player goes away: nothing to resume,
  // and no home screen to show with the start's answers.
  if (streamLoadingFor(hub?.sessionId) || tappedFirst) {
    dropStartData();
    return;
  }
  // A player kept behind the home screen waits for the now-playing bar,
  // also when the Hub saw this screen drop while it was playing; so does a
  // stream this screen left whose `idle` Yolo has not heard yet (sent again
  // by noteHubState).
  // The owner paused that stream here before the page went away, and Yolo
  // never heard it (it has the stream playing, or interrupted): Yolo hears
  // it now, and the stream comes back paused where the owner paused it.
  const pausedHere = pausedHereFor(hub);
  const seen = pausedHere ? { ...hub, status: "paused", interruptedAt: undefined, position: pausedHere.position } : hub;
  let decision = left || keptView() || streamLeftFor(hub?.sessionId) ? null : resumeDecision(seen, state.deviceId);
  // A press left while its stream prepared, whose `load` went with a dead
  // connection: the welcome names its item, and it stays left.
  if (decision && onItsWay.takeLeft(hub.item)) {
    noteLeft(decision.sessionId, decision.position);
    realtime.send({ type: "report", sessionId: decision.sessionId, status: "idle", position: decision.position });
    recordDeviceEvent("left_load", { reason: "welcome" });
    decision = null;
  }
  if (decision && pausedHere) realtime.send({ type: "report", sessionId: hub.sessionId, status: "paused", position: pausedHere.position });
  if (decision) {
    recordDeviceEvent("resume_decision", {
      pausedHere: Boolean(pausedHere),
      why: decision.why,
      autoplay: decision.autoplay,
      finished: decision.finished,
      position: Math.round(decision.position * 10) / 10,
      hubStatus: hub.status,
      interruptedForMs: hub.interruptedAt ? Math.max(0, Date.now() - hub.interruptedAt) : null,
    });
  }
  if (decision?.finished) {
    // It played to its end before the page went away: Yolo plays the
    // queue's next item here, or stops, as for any finished item.
    realtime.send({ type: "ended", sessionId: decision.sessionId });
  } else if (decision) {
    dropStartData();
    showLoading({ artwork: hub.item?.thumbnail ?? null });
    onItsWay.start({ resume: { sessionId: decision.sessionId, position: decision.position }, wants: { source: decision.source } });
    const request = buildFreshPlaybackSessionRequest({ meta: { source: decision.source, sessionId: decision.sessionId } }, decision.position, {
      autoplay: decision.autoplay,
      reason: "recovery",
    });
    let sent = null;
    try {
      // Nothing to send if a stream arrived meanwhile or Yolo moved on.
      // Nor if the owner left its loading screen: each try asks whether
      // this resume's own request is still the one awaited.
      const wanted = () => !state.player && !streamLoadingFor(decision.sessionId) && state.hub?.sessionId === decision.sessionId && onItsWay.waitingFor(sent);
      sent = requestStream(() => (wanted() ? request.body : null), {
        label: "Resume", reason: "recovery",
      });
      onItsWay.sent(sent);
      await sent;
    } catch (error) {
      console.error("[playback] Resume failed:", error);
      // Its loading screen was left, maybe for another press's: nothing to undo.
      if (!onItsWay.waitingFor(sent)) return;
      onItsWay.arrived();
      navigate("/", true);
      showPlaybackError(error, {
        retry: () => void resumeFromHub().catch((retryError) => console.error("[playback] Resume failed:", retryError)),
        back: () => {},
      });
    }
    return;
  }
  // A start showed the loading screen for an item Yolo no longer has here.
  if (fromStart) clearStartLoading();
  if (onItsWay.drop()) return;
  if (parseRoute().view === "player") {
    navigate("/", true);
    return;
  }
  await showRoute();
}

// The address's own screen, with nothing to resume: the home screen, every
// movie or show, a show's episodes over it (kept when a start opened them already), or
// settings over it once Yolo has welcomed the page.
async function showRoute() {
  const route = parseRoute();
  const isCurrent = () => parseRoute().view === route.view;
  if (route.view === "library") {
    // The home screen asks Yolo itself once the owner goes there.
    if (state.welcomed) dropStartData();
    openLibrary(route.type, { again: false });
    preloadEngine();
    return;
  }
  const home = loadBrowseScreen({ isCurrent, revealBrowse: route.view !== "show" });
  preloadEngine();
  // A show's episodes do not wait for the libraries' rows behind them.
  if (route.view === "show") await openEpisodes({ id: route.itemId }, { updateRoute: false, isCurrent, again: false });
  await home;
  if (route.view === "settings" && isCurrent() && state.welcomed) await settings.show();
}

// True while the loading screen shows what a start expected to resume.
let startLoading = false;
// Taps on items made before this start (or the last pairing): a tap that
// wins over resuming is one made after.
let tapsAtStart = 0;

// A paired page's first screen, before the realtime channel is up
// (Agent Note 2026-10-11-yolo-web-client). With what it showed last time
// (home-cache.js): the item it would resume, under the loading screen, or
// the home screen as it was, whose rows Yolo's answers then replace in
// place. The Hub's state shows in the now-playing bar, still. All of it is
// for looking only: the welcome decides (resumeFromHub). With nothing
// kept: the launch mark, while the home's data comes; the welcome's screen
// replaces it, or, past LAUNCH_AT_MOST_MS, the home screen does. The mark
// is the page's own start's only (`boot`): a screen that pairs again goes
// straight to its home screen.
function showStart({ boot = true } = {}) {
  const kept = homeCache.read();
  const showHome = () => void showRoute().catch((error) => console.error("[start] Failed to show the home screen:", error));
  prefetchHome();
  if (!kept) {
    const root = document.documentElement;
    if (boot && root.dataset.boot === "warm") root.dataset.boot = "cold";
    // Just paired (pairing ended the mark): a new device has nothing to resume.
    if (!launching()) {
      showHome();
      return;
    }
    setTimeout(() => {
      if (!state.welcomed && launching()) showHome();
    }, Math.max(0, LAUNCH_AT_MOST_MS - performance.now()));
    return;
  }
  // Still: its position does not run on from when it was kept.
  state.cachedHub = kept.hub ? { ...kept.hub, positionAt: null } : null;
  if (Array.isArray(kept.devices)) state.devices = kept.devices;
  const route = parseRoute();
  const elsewhere = route.view === "show" || route.view === "library";
  const resuming = elsewhere || route.view === "settings" ? null : resumeDecision(state.cachedHub, getCredential()?.deviceId);
  // Under the loading screen, the rows wait drawn, should Yolo resume nothing.
  showCachedHome(kept.rows, { reveal: !resuming && !elsewhere });
  remote.update();
  if (resuming && !resuming.finished) {
    startLoading = true;
    showLoading({ artwork: kept.hub.item?.thumbnail ?? null });
    onItsWay.start({ resume: { sessionId: resuming.sessionId, position: resuming.position }, wants: { source: resuming.source } });
    return;
  }
  endLaunch();
  showHome();
}

function onLoad(message) {
  // A left press's `load`, also while a newer press waits (whose loading
  // screen stays) or a kept player shows again: Yolo hears it left, and
  // nothing changes on screen. A new stream of what plays here is not one.
  const movedFrom = message.movedFrom ?? null;
  const rebuild = ["seek", "tracks", "quality"].includes(message.reason) || (Boolean(state.player) && message.reason === "recovery");
  if (!rebuild && !onItsWay.awaits(message.item, movedFrom) && onItsWay.takeLeft(message.item, movedFrom)) {
    leaveLoad(message);
    return;
  }
  onItsWay.arrived();
  const stream = message.stream || {};
  const delivery = stream.delivery || {};
  const optimistic = Boolean(state.player) && ["seek", "tracks", "quality"].includes(message.reason);
  // The old stream played on while the new one was prepared: continue from
  // where it is now, not where it was when the change was asked for.
  const quality = message.reason === "quality" && state.player;
  const startTime = quality ? Math.max(getPlaybackPosition(), Number(message.startTime) || 0) : message.startTime ?? stream.startTime ?? 0;
  state.sessionId = stream.sessionId || null;
  state.source = message.item?.source || state.hub?.item?.source || null;
  noteTransportItem();
  // A new stream of what already plays keeps the picture and a spinner.
  if (!optimistic && !state.player) noteStreamArrived({ artwork: stream.thumbnail || message.item?.thumbnail || null });
  noteStreamSelected({ reason: message.reason || null, stream, source: state.source, startTime, autoplay: message.autoplay !== false });
  void play(delivery.url || delivery.videoUrl, shownTitle(state.source, stream.title), {
    isLive: stream.isLive,
    liveDvr: stream.liveDvr || null,
    duration: stream.duration || 0,
    startTime,
    mediaSource: delivery,
    origin: stream.origin || null,
    network: stream.network || "relay",
    streamProfile: stream.profile || null,
    limits: stream.limits || null,
    trimToStart: stream.trimToStart === true,
    thumbnail: stream.thumbnail || message.item?.thumbnail || null,
    autoplay: message.autoplay !== false,
    sessionId: state.sessionId,
    source: state.source,
    tracks: stream.tracks || null,
    comments: stream.comments || null,
    __loadReason: message.reason || null,
    __recovery: message.reason === "recovery",
    __optimisticSeek: optimistic,
  }).catch((error) => console.error("[playback] Play transition failed:", error));
}

// A share link's page plays its one item for a friend, unpaired and with
// no realtime channel (share.js); every other page is a paired screen.
async function boot() {
  const route = parseRoute();
  if (route.view === "share") {
    // Nothing here holds a credential to lose: a 401 never pairs this page.
    setUnauthorizedHandler(() => {});
    await startShare({ token: route.token, mode, paths: mediaPaths, onLoad });
    return;
  }
  if (!getCredential()) {
    await pairDevice({ self: !mode.car });
    homeCache = createHomeCache(getCredential()?.deviceId);
  }
  startScreen();
}
void boot();

// A paired page's first screen, then its connection. A kept record that
// cannot be drawn (a shape this release does not read) goes, and the page
// starts as with nothing kept; either way it connects.
function startScreen({ boot = true } = {}) {
  tapsAtStart = tapsSoFar();
  try {
    showStart({ boot });
  } catch (error) {
    console.error("[start] The kept home screen could not be shown:", error);
    recordDeviceEvent("start_cache_failed", { message: String(error?.message || error).slice(0, 200) });
    homeCache.discard();
    forgetHomeCaches();
    homeCache = createHomeCache(getCredential()?.deviceId);
    // Nothing the record held stays: Yolo's welcome and answers bring them.
    state.cachedHub = null;
    state.devices = [];
    forgetShownRows();
    try {
      remote.update();
      showStart({ boot });
    } catch (fallbackError) {
      console.error("[start] Failed to show the first screen:", fallbackError);
    }
  } finally {
    realtime.start();
  }
}

function verifyConnection() {
  if (document.visibilityState === "hidden") return;
  realtime.verify();
}

setInterval(verifyConnection, 15_000);
window.addEventListener("pageshow", verifyConnection);
window.addEventListener("online", verifyConnection);
window.addEventListener("online", () => void mediaPaths.probe("online"));
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") verifyConnection();
});

// For diagnostics and acceptance on the local stack.
globalThis.__yolo = {
  state, realtime, applyTracks, subtitles: { loadSubtitleTrack, renderSubtitle, disableExternalSubtitle }, updateSubsUI, updateAudioUI, deviceEvents, displayScale,
  mode, settings, remote, clearSearch, paths: mediaPaths, danmaku, danmakuSettings,
};
