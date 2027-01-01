import { state } from "./state.js";
import { continueWatching, inUse, share, sourceKeyOf, subscribe } from "./store.js";
import { eventLine } from "./events.js";
import { timeAgo } from "./utils.js";
import { cardElement, h, metaLine, runtime } from "./dom.js";
import { t } from "./i18n.js";
import { backPath, MOVIES_PATH, navigate, parseRoute, setBackPath, SHOWS_PATH, showPath } from "./router.js";
import { showLoading, showPlaybackError } from "./player-screens.js";
import { hideStatus, showStatus, statusShown } from "./status.js";
import { api } from "./api.js";
import { artworkImage, hydrateArtwork, landscapeArtwork } from "./artwork.js";
import { continueHere, playOnThisDevice, warmPlayback } from "./playback.js";
import { livePosition, playTarget } from "./play-target.js";
import { trackScrollEdges } from "./scroll-edges.js";
import { endLaunch } from "./launch.js";
import { createWelcomeWait, WAIT_TIMED_OUT, waitTimedOut } from "./welcome-wait.js";
import { checkHomeSetup } from "./home-setup.js";
import { siteName } from "./site-name.js";
import { homeHasRows, initHomeRows, refreshHomeRows, showCachedHomeRows } from "./home-rows.js";
import { createLibraryPage } from "./library-page.js";
import { feedHasRows, initFeedRows, refreshFeedRows, showCachedFeed } from "./feed-rows.js";

// The home screen (queue, continue watching, playlists, libraries, search),
// every movie or show (library-page.js), and a show's episodes, over Yolo's /v1 API.

// Set by main.js: the mode (mode.js), the remote (remote.js), a short
// notice on the home screen, `remember(patch)`, which keeps what the rows
// show for the next start (home-cache.js), and `welcomed()`, which resolves
// once Yolo's Hub has welcomed this page: until then, rows shown from that
// cache are for looking only, and a tap waits for it.
const context = {
  mode: null, remote: null, notify: (text) => showStatus(text), remember: () => {}, welcomed: () => Promise.resolve(), details: () => {},
};
export function setBrowseContext(next) {
  Object.assign(context, next);
}

// --- DOM elements ----------------------------------------------------

const browseScreen = document.getElementById("browse-screen");
const queueSection = document.getElementById("queue-section");
const queueList = document.getElementById("queue-list");
const queueClear = document.getElementById("queue-clear");
const playlistsSection = document.getElementById("playlists-section");
const playlistsList = document.getElementById("playlists-list");
const historySection = document.getElementById("history-section");
const historyList = document.getElementById("history-list");
const moviesSection = document.getElementById("movies-section");
const moviesList = document.getElementById("movies-list");
const showsSection = document.getElementById("shows-section");
const showsList = document.getElementById("shows-list");
const librarySection = document.getElementById("library-section");
const episodesSection = document.getElementById("episodes-section");
const episodesList = document.getElementById("episodes-list");
const epsShowTitle = document.getElementById("eps-show-title");
const epsDetails = document.getElementById("eps-details");
const homeAlert = document.getElementById("home-alert");
const homeAlertText = document.getElementById("home-alert-text");
const homeEmpty = document.getElementById("home-empty");
const homeEmptyText = document.getElementById("home-empty-text");
const searchSection = document.getElementById("search-section");
const searchResults = document.getElementById("search-results");
const searchTitle = document.getElementById("search-title");
const searchForm = document.getElementById("search-form");
const searchInput = document.getElementById("search-input");
const searchClear = document.getElementById("search-clear");

const QUEUE_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13 5h-2v6H5v2h6v6h2v-6h6v-2h-6V5z"/></svg>';
const CLOSE_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>';
const VERSIONS_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 14h4v-4H4v4zm0 5h4v-4H4v4zM4 9h4V5H4v4zm5 5h12v-4H9v4zm0 5h12v-4H9v4zM9 5v4h12V5H9z"/></svg>';
const INFO_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M11 7h2v2h-2V7zm0 4h2v6h-2v-6zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z"/></svg>';
const UNDO_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z"/></svg>';
const PLAYLIST_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 6h14v2H4V6zm0 5h14v2H4v-2zm0 5h10v2H4v-2zm16-7v10l-7-5 7-5z"/></svg>';

// The rows Yolo fills by itself (feed-rows.js) play and act as every card does.
initFeedRows({
  play: (item) => startPlayback({ source: item.source }, { artwork: item.thumbnail }),
  notify: (text) => context.notify(text),
  primaryAction: addPrimaryCardAction,
  cardAction: addCardAction,
  detailsAction: (card, { source, ...action }) => addDetailsAction(card, { itemId: detailsRef(source), ...action }),
  icons: { close: CLOSE_ICON, queue: QUEUE_ICON },
  addToQueue,
  remember: (feed) => context.remember({ rows: { feed } }),
  homeVisible: () => !["hidden", "episodes-open", "library-open", "searching"].some((name) => browseScreen.classList.contains(name)),
  onDrawn: () => {
    if (feedHasRows()) homeEmpty.classList.add("hidden");
  },
});

// The large picture and the rows from the owner's libraries (home-rows.js).
initHomeRows({
  play: playTitle,
  details: (item, event) => context.details(item.id, { instant: event.detail === 0, play: () => void playTitle(item) }),
  episodeCount: (count) => episodeCount(count),
  renderRow: (list, items, { still }) => renderCardRow(list, items, { type: "title", still }),
  makeRow: (title) => libraryRow(title),
  // What was added last comes right after what was being watched, the rest
  // after what is new where the owner watches.
  placeRows({ recent, other }) {
    historySection.after(...recent);
    document.getElementById("replays-section").after(...other);
  },
  heroShown: (shown) => browseScreen.classList.toggle("has-hero", shown),
  remember: (home) => context.remember({ rows: { home } }),
  homeVisible: () => !["hidden", "episodes-open", "library-open", "searching"].some((name) => browseScreen.classList.contains(name)),
});

// A show plays from its first episode not watched yet.
async function playTitle(item) {
  if (item.kind !== "show") return startPlayback({ itemId: item.id }, { artwork: item.thumbnail });
  try {
    const { items = [] } = await api(`/v1/library/items/${encodeURIComponent(item.id)}/children`, { label: "Episodes" });
    const next = items.find((episode) => !episode.watched) ?? items[0];
    if (next) return startPlayback({ itemId: next.id }, { artwork: next.thumbnail });
  } catch (error) {
    console.warn("[browse] Could not find an episode to play:", error);
  }
  return openEpisodes(item);
}

// A show's episodes, counted.
const episodeCount = (count) => (count === 1 ? t("1 episode") : t("{count} episodes", { count }));

// At its end: within the last minute (or 5%), the same rule as Yolo's history.
const isFinished = (position, duration) => duration > 0 && position >= duration - Math.min(60, duration * 0.05);

// --- Skeletons ---------------------------------------------------------

// While a row waits for its items: cards of the real ones' size, grey where
// the artwork and the lines of text will be, so nothing moves when the
// items replace them in place. They pulse gently, except in the car, where
// they hold still (style.css), and go with the row's items.
const SKELETON_TITLE = [78, 62, 86, 70, 56, 82];
const SKELETON_META = [46, 36, 52, 40];
const MAX_SKELETONS = 12;

function skeletonCard(shape, index, titleLines) {
  const el = document.createElement("div");
  el.className = `skeleton-card ${shape}`;
  el.setAttribute("aria-hidden", "true");
  // Its place in the row: the shimmer crosses the row card after card.
  el.style.setProperty("--skeleton-index", String(index));
  const bar = (width) => `<span class="skeleton skeleton-bar" style="width:${width}%"></span>`;
  const title = SKELETON_TITLE[index % SKELETON_TITLE.length];
  el.innerHTML = '<div class="browse-card-thumb skeleton"></div>'
    + `<div class="browse-card-title">${titleLines === 2 ? `${bar(92)} ${bar(title - 20)}` : bar(title)}</div>`
    + `<div class="browse-card-meta">${bar(SKELETON_META[index % SKELETON_META.length])}</div>`;
  return el;
}

// As many skeletons as fill the row's width, or `rows` rows of a grid,
// measured from the first one: no more than the screen shows, each one
// being a layer that pulses. A row is as tall as its tallest card, and in
// a row of many items one title almost always takes two lines (a web
// video's, a long movie's), so a row's skeletons have two; an episode's
// title is short, and a grid's rows each fit their own cards.
function fillSkeletons(container, shape, { rows = 1, titleLines = 2 } = {}) {
  const first = skeletonCard(shape, 0, titleLines);
  container.replaceChildren(first);
  rendered.delete(container);
  const style = getComputedStyle(container);
  let count = 6;
  if (style.display === "grid") {
    count = style.gridTemplateColumns.split(" ").length * rows;
  } else if (first.offsetWidth > 0) {
    count = Math.ceil(container.clientWidth / (first.offsetWidth + (parseFloat(style.columnGap) || 0)));
  }
  for (let index = 1; index < Math.min(count, MAX_SKELETONS); index++) container.append(skeletonCard(shape, index, titleLines));
}

const skeletonBar = (width) => `<span class="skeleton skeleton-bar" style="width:${width}" aria-hidden="true"></span>`;

// --- Browse screen ---------------------------------------------------

const libraryCache = { shows: [] };

// The home screen's rows of library and history cards. A row whose items
// came once keeps them until new ones replace them; one that never had
// them (the first load) shows skeletons while they come.
const HOME_ROWS = [[historySection, historyList, "still"], [moviesSection, moviesList, "poster"], [showsSection, showsList, "poster"]];
const settledRows = new Set();
// Counts plays started on this screen: a home screen still loading must
// not show itself again over the player it started.
let playsStarted = 0;
// The tap that waits for the page's welcome (startPlayback): the latest one only.
const tapWait = createWelcomeWait(() => context.welcomed());

/** Taps on items on this page so far, started or waiting (main.js: a tap before a welcome wins over resuming). */
export const tapsSoFar = () => playsStarted + (tapWait.waiting ? 1 : 0);

/** The tap that waits for the welcome goes without playing (the screen pairs again). */
export function dropWaitingTap() {
  tapWait.drop();
}

// What each row last drew, by its data: the same items again (the cache's
// rows confirmed by Yolo, a load that overlapped another) change nothing
// on screen, so nothing flickers or loads its artwork again.
const rendered = new WeakMap();
function unchanged(container, items, kind) {
  const signature = `${kind}:${JSON.stringify(items)}`;
  if (rendered.get(container) === signature) return true;
  rendered.set(container, signature);
  return false;
}

function revealHome() {
  // Shown already (a load after a reconnect): it stays where it is scrolled.
  const shown = !browseScreen.classList.contains("hidden") && !browseScreen.classList.contains("episodes-open")
    && !browseScreen.classList.contains("library-open") && !statusShown();
  browseScreen.classList.remove("episodes-open", "library-open");
  openLibraryType = null;
  setBackPath("/");
  if (!shown) browseScreen.scrollTop = 0;
  // The header (search, settings) shows even with nothing else to show.
  browseScreen.classList.remove("hidden");
  hideStatus();
  // Reset episodes view only when returning to the browse route. A stale
  // browse request must never hide an already-open show.
  episodesSection.classList.add("hidden");
  endLaunch();
}

// A row's items came, or Yolo could not say: its skeleton goes. `settled`
// rows keep what they show on the next load.
function endSkeleton(section, list, { settled }) {
  section.classList.remove("loading");
  section.removeAttribute("aria-busy");
  if (list.querySelector(".skeleton-card:not(.paging)")) {
    list.replaceChildren();
    rendered.delete(list);
  }
  if (settled) settledRows.add(list);
}

/**
 * The rows this screen showed last time (home-cache.js), drawn at once on a
 * start, before Yolo answers: each takes its place as it was, and what
 * loadBrowseScreen() brings replaces it in place. `reveal: false` only
 * draws them, for a start that shows a show's episodes or the loading
 * screen first.
 */
export function showCachedHome(rows = {}, { reveal = true } = {}) {
  const shown = {};
  if (Array.isArray(rows.queue)) shown.queue = rows.queue;
  if (Array.isArray(rows.playlists)) shown.playlists = rows.playlists;
  share(shown, { remember: false });
  if (Array.isArray(rows.history)) {
    historyEntries = rows.history;
    drawContinue();
    settledRows.add(historyList);
  }
  const cards = [[moviesSection, moviesList, rows.movies, "movie"], [showsSection, showsList, rows.shows, "show"]];
  for (const [section, list, items, type] of cards) {
    if (!Array.isArray(items)) continue;
    if (items.length) renderCardRow(list, items, { type });
    section.classList.toggle("hidden", items.length === 0);
    settledRows.add(list);
  }
  if (Array.isArray(rows.shows)) libraryCache.shows = rows.shows;
  for (const { library, items } of Array.isArray(rows.events) ? rows.events : []) {
    const row = eventRow(library);
    if (items?.length) renderCardRow(row.list, items, { type: "event" });
    row.section.classList.toggle("hidden", !items?.length);
  }
  if (Array.isArray(rows.feed)) showCachedFeed(rows.feed);
  if (rows.home) showCachedHomeRows(rows.home);
  if (!reveal) return;
  revealHome();
  homeEmpty.classList.add("hidden");
}

// The home screen's data from Yolo: the queue, playlists, history, and the
// libraries (`first`), then each library's items (`items`). Loads that
// overlap share one fetch; so do a start's, before the page's first
// welcome, and the one that welcome brings, the last to use it.
let homeFetch = null;
let startFetch = null;

function homeData() {
  if (!startFetch) return fetchHome();
  const loads = startFetch;
  if (state.welcomed) startFetch = null;
  return loads;
}

/**
 * The start's answers go unused: its welcome resumed an item or played a
 * tap instead of showing the home screen, or the screen pairs again. A
 * later load (Back from the player) asks Yolo again.
 */
export function dropStartData() {
  startFetch = null;
}

function fetchHome() {
  if (homeFetch) return homeFetch;
  const first = Promise.allSettled([
    api("/v1/queue", { label: "Queue" }),
    api("/v1/playlists", { label: "Playlists" }),
    api("/v1/history?limit=30", { label: "History" }),
    api("/v1/library", { label: "Libraries" }),
  ]);
  // The first page of every movie and show library.
  const items = first.then(([, , , libsRes]) => {
    const libs = libsRes.status === "fulfilled" ? libsRes.value?.libraries || [] : [];
    const movieLibs = libs.filter((library) => library.type === "movie");
    const showLibs = libs.filter((library) => library.type === "show");
    const eventLibs = libs.filter((library) => library.type === "event");
    return Promise.all([
      Promise.allSettled(movieLibs.map((library) => libraryPage(library, 0))),
      Promise.allSettled(showLibs.map((library) => libraryPage(library, 0))),
      Promise.allSettled(eventLibs.map((library) => libraryPage(library, 0))),
    ]).then(([movieLibraryResults, showLibraryResults, eventLibraryResults]) => ({ movieLibs, showLibs, eventLibs, movieLibraryResults, showLibraryResults, eventLibraryResults }));
  });
  // When it was asked: the queue and playlists of a fetch asked before the
  // page's latest welcome are older than the welcome's own.
  const current = { first, items, askedAt: performance.now() };
  homeFetch = current;
  void items.finally(() => {
    if (homeFetch === current) homeFetch = null;
  });
  return current;
}

/**
 * What a start drew from a record it could not finish drawing goes from the
 * page's state (main.js), without share(): drawing it is what failed.
 */
export function forgetShownRows() {
  state.queue = [];
  state.playlists = [];
  libraryCache.shows = [];
}

/** A start asks Yolo for the home screen's data now, before its welcome, for its loads until then and the welcome's. */
export function prefetchHome() {
  startFetch ??= fetchHome();
}

export async function loadBrowseScreen({
  isCurrent = () => true,
  revealBrowse = true,
} = {}) {
  // Removals marked in edit mode are sent before history is read again.
  exitEditMode();
  if (!revealBrowse && isCurrent()) {
    browseScreen.classList.add("episodes-open");
    browseScreen.classList.remove("library-open");
    browseScreen.scrollTop = 0;
  }

  // The home screen shows at once: rows that had items keep them until
  // new ones replace them in place, and the first load shows its rows as
  // skeletons (with a bar for the title, which rows will come is not known
  // yet), and fills each one as its items come.
  const startedPlays = playsStarted;
  const reveal = revealBrowse && isCurrent();
  const waiting = reveal ? HOME_ROWS.filter(([, list]) => !settledRows.has(list)) : [];
  if (reveal) revealHome();
  if (reveal) void refreshFeedRows();
  const homeRows = reveal ? refreshHomeRows() : null;
  if (waiting.length) {
    homeEmpty.classList.add("hidden");
    for (const [section, list, shape] of waiting) {
      section.classList.remove("hidden");
      section.classList.add("loading");
      section.setAttribute("aria-busy", "true");
      fillSkeletons(list, shape);
    }
  }

  const loads = homeData();
  const [queueRes, playlistsRes, historyRes, libsRes] = await loads.first;
  if (!isCurrent()) return { shows: [] };

  const queue = queueRes.status === "fulfilled" ? queueRes.value : [];
  const playlists = playlistsRes.status === "fulfilled" ? playlistsRes.value : [];
  const history = historyRes.status === "fulfilled" ? historyRes.value : [];
  const failures = [queueRes, playlistsRes, historyRes, libsRes].filter((result) => result.status === "rejected");

  let hasContent = feedHasRows();

  // A row Yolo could not give keeps what it shows; so do the queue and
  // playlists a welcome sent after these were asked for (newer, and kept
  // up to date by the Hub's broadcasts).
  const older = state.welcomedAt > loads.askedAt;
  const answered = {};
  if (queueRes.status === "fulfilled" && !older) answered.queue = queue;
  if (playlistsRes.status === "fulfilled" && !older) answered.playlists = playlists;
  share(answered);
  if (state.queue.length) hasContent = true;
  if (state.playlists.length) hasContent = true;

  if (historyRes.status === "fulfilled") {
    context.remember({ rows: { history } });
    historyEntries = history;
  }
  endSkeleton(historySection, historyList, { settled: historyRes.status === "fulfilled" });
  drawContinue();
  if (!historySection.classList.contains("hidden")) {
    hasContent = true;
    // The first cards are the likeliest taps: resolved ahead, they start
    // sooner, another screen's session where it would start (Agent Note
    // 2026-10-31-screen-sessions).
    if (tapTarget().here) warmContinue(3);
  }

  // The libraries are known: a row that will come gets its title, one that
  // will not goes.
  const libs = libsRes.status === "fulfilled" ? libsRes.value?.libraries || [] : [];
  const comesMovies = libs.some((library) => library.type === "movie");
  const comesShows = libs.some((library) => library.type === "show");
  for (const [section, list, comes] of [[moviesSection, moviesList, comesMovies], [showsSection, showsList, comesShows]]) {
    if (!list.querySelector(".skeleton-card:not(.paging)")) continue;
    if (comes) {
      section.classList.remove("loading");
    } else {
      section.classList.add("hidden");
      endSkeleton(section, list, { settled: libsRes.status === "fulfilled" });
    }
  }

  const { movieLibs, showLibs, eventLibs, movieLibraryResults, showLibraryResults, eventLibraryResults } = await loads.items;
  if (!isCurrent()) return { shows: [] };

  // Each row holds every library of its kind. A row Yolo could not give in
  // full keeps what it shows, or what of it came.
  const libraryRows = [
    [moviesSection, moviesList, "movie", movieLibs, movieLibraryResults],
    [showsSection, showsList, "show", showLibs, showLibraryResults],
  ];
  for (const [section, list, type, rowLibs, results] of libraryRows) {
    const known = libsRes.status === "fulfilled" && results.every((result) => result.status === "fulfilled");
    const pages = results.map((result) => (result.status === "fulfilled" ? result.value : null));
    const items = mergePages(pages);
    const shows = type === "show";
    if (known || items.length) {
      if (shows) libraryCache.shows = items;
      if (known) context.remember({ rows: { [shows ? "shows" : "movies"]: items } });
      if (!items.length) {
        pagers.get(list)?.stop();
      } else if (renderCardRow(list, items, { type }) || !pagers.has(list)) {
        const cursors = rowLibs.map((library, index) => (pages[index] ? libraryCursor(library, pages[index]) : null)).filter(Boolean);
        pageRow(list, { type, items, cursors, onPage: shows ? (added) => libraryCache.shows.push(...added) : undefined });
      }
      section.classList.toggle("hidden", items.length === 0);
    } else if (!list.querySelector(".browse-card")) {
      section.classList.add("hidden");
    }
    if (!section.classList.contains("hidden")) hasContent = true;
    endSkeleton(section, list, { settled: known });
  }

  // Each library of events is a row of its own, under its title; one that
  // is gone (its plugin turned off) goes with its row.
  if (libsRes.status === "fulfilled") {
    for (const id of eventRows.keys()) {
      if (!eventLibs.some((library) => library.id === id)) dropEventRow(id);
    }
  }
  const eventRowsNow = [];
  eventLibs.forEach((library, index) => {
    const result = eventLibraryResults[index];
    const row = eventRow(library);
    const items = result.status === "fulfilled" ? result.value?.items || [] : null;
    if (items) {
      eventRowsNow.push({ library: { id: library.id, title: library.title }, items });
      if (!items.length) pagers.get(row.list)?.stop();
      else if (renderCardRow(row.list, items, { type: "event" }) || !pagers.has(row.list)) {
        pageRow(row.list, { type: "event", items, cursors: [libraryCursor(library, result.value)] });
      }
      row.section.classList.toggle("hidden", items.length === 0);
    }
    if (!row.section.classList.contains("hidden")) hasContent = true;
  });
  if (eventLibraryResults.every((result) => result.status === "fulfilled")) context.remember({ rows: { events: eventRowsNow } });

  // The home media node is offline: Yolo answered, but the libraries
  // could not come. Or Yolo itself did not answer. Either way the band
  // says so, with Try again; rows kept stay under it.
  const nodeOffline = [libsRes, ...movieLibraryResults, ...showLibraryResults, ...eventLibraryResults]
    .some((result) => result.status === "rejected" && result.reason?.code === "node_offline");
  const yoloDown = failures.length === 4;
  const trouble = yoloDown
    ? t("Could not load the home screen: {message}", { message: failures[0].reason?.message || t("Yolo did not answer") })
    : nodeOffline ? t("Your media node is offline") : "";
  homeAlertText.textContent = trouble;
  homeAlert.classList.toggle("hidden", !trouble);

  await homeRows;
  if (homeHasRows()) hasContent = true;
  if (reveal && playsStarted === startedPlays) {
    // Nothing came back because Yolo could not be asked, not because the
    // library is empty: the band says so instead.
    homeEmpty.classList.toggle("hidden", hasContent || yoloDown);
    if (!hasContent) homeEmptyText.textContent = t("Nothing here yet");
  }

  // A home never set up asks where the owner watches (home-setup.js).
  if (reveal && !yoloDown && isCurrent()) void checkHomeSetup({ reload: () => loadBrowseScreen({ isCurrent }) });

  return { shows: libraryCache.shows };
}

// --- Cards -----------------------------------------------------------

// The card's whole area plays or opens it. A long press puts its row into
// edit mode, where the row's secondary actions show.
function addPrimaryCardAction(element, { label, onActivate, section = null, className = "browse-card-primary" } = {}) {
  const button = document.createElement("button");
  button.className = className;
  button.type = "button";
  button.setAttribute("aria-label", label);
  button.addEventListener("click", (event) => {
    if (section?.classList.contains("edit-mode")) return;
    pressedCard = element;
    try {
      onActivate(event);
    } finally {
      pressedCard = null;
    }
  });
  if (section) onLongPress(button, () => enterEditMode(section));
  element.appendChild(button);
  return button;
}

// A secondary action on a card (add to queue, remove). Hidden until its row
// is in edit mode or the card has keyboard focus, so a tap on the artwork
// never lands on an action the viewer cannot see.
function addCardAction(element, { kind, label, icon, onActivate }) {
  const button = document.createElement("button");
  button.className = `card-action card-action-${kind}`;
  button.type = "button";
  button.setAttribute("aria-label", label);
  button.innerHTML = icon;
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    onActivate(event);
  });
  element.querySelector(".browse-card-thumb").appendChild(button);
  return button;
}

// How Yolo is asked for the details of a source: a web video by its link,
// as the Apple apps ask, since its key alone names nothing once it stopped.
const detailsRef = (source) => source.url ?? sourceKeyOf(source);

// What it is, without playing it: the details sheet (details.js), which plays
// it as the card would. `itemId` is an item id or a source key. A mouse over
// the card shows this action too.
function addDetailsAction(element, { itemId, title, play }) {
  return addCardAction(element, {
    kind: "details",
    label: t("About {show}", { show: title }),
    icon: INFO_ICON,
    onActivate: (event) => context.details(itemId, { instant: event.detail === 0, play }),
  });
}

// --- Edit mode ---------------------------------------------------------

const LONG_PRESS_MS = 600;
// A mouse that moves this far drags its row: no click, no long press.
const DRAG_SLOP = 6;
let editing = null; // { section, handler }

function onLongPress(target, callback) {
  let timer = null;
  let start = null;
  const cancel = () => clearTimeout(timer);
  target.addEventListener("pointerdown", (event) => {
    cancel();
    start = { x: event.clientX, y: event.clientY };
    timer = setTimeout(callback, LONG_PRESS_MS);
  });
  target.addEventListener("pointermove", (event) => {
    if (event.pointerType === "mouse" && start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > DRAG_SLOP) cancel();
  });
  for (const type of ["pointerup", "pointerleave", "pointercancel"]) target.addEventListener(type, cancel);
}

function enterEditMode(section) {
  if (editing?.section === section) return;
  exitEditMode();
  section.classList.add("edit-mode");
  // A tap anywhere but a card or the Done button leaves edit mode.
  const handler = (event) => {
    if (event.target.closest(".browse-card, .section-done")) return;
    exitEditMode();
  };
  editing = { section, handler };
  setTimeout(() => {
    if (editing?.handler === handler) document.addEventListener("pointerdown", handler);
  }, 50);
}

function exitEditMode() {
  if (!editing) return;
  const { section, handler } = editing;
  editing = null;
  document.removeEventListener("pointerdown", handler);
  section.classList.remove("edit-mode");
  if (section === historySection) {
    commitHistoryDeletes();
    drawContinue();
  }
}

document.querySelectorAll(".section-done").forEach((button) => {
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    exitEditMode();
  });
});

// A long press must not open the browser's context menu on the artwork.
browseScreen.addEventListener("contextmenu", (event) => {
  if (event.target.closest(".browse-card")) event.preventDefault();
});

// --- Playlist rendering ----------------------------------------------

// Drawn from the store (store.js); `remember: false` for rows drawn from
// the cache itself.
subscribe(["playlists"], drawPlaylists);

function drawPlaylists({ remember = true } = {}) {
  const playlists = state.playlists || [];
  if (!playlistsSection || !playlistsList) return;
  const episodesOpen = episodesSection && !episodesSection.classList.contains("hidden");
  playlistsSection.classList.toggle("hidden", playlists.length === 0 || episodesOpen);
  if (unchanged(playlistsList, playlists, "playlists")) return;
  if (remember) context.remember({ rows: { playlists } });
  playlistsList.replaceChildren();

  for (const playlist of playlists) {
    const count = playlist.itemCount || 0;
    const el = cardElement({
      shape: "still",
      className: "playlist-card",
      artwork: `<div class="playlist-card-art">${PLAYLIST_ICON}</div>`,
      title: playlist.name,
      meta: metaLine(count === 1 ? t("1 item") : t("{count} items", { count }), runtime(playlist.duration)),
    });
    addPrimaryCardAction(el, { label: t("Queue playlist {name}", { name: playlist.name }), onActivate: () => enqueuePlaylist(playlist.id) });
    playlistsList.appendChild(el);
  }
}

async function enqueuePlaylist(id) {
  try {
    const result = await api(`/v1/playlists/${encodeURIComponent(id)}/enqueue`, { method: "POST", body: { position: "end" }, label: "Enqueue playlist" });
    if (result.queue) share({ queue: result.queue });
  } catch (error) {
    console.error("[playlist] Enqueue failed:", error);
  }
}

// --- Queue rendering -------------------------------------------------

subscribe(["queue"], drawQueue);

function drawQueue({ remember = true } = {}) {
  const queue = state.queue || [];
  if (!queueSection || !queueList) return;
  queueClear?.classList.toggle("hidden", queue.length === 0);
  const episodesOpen = episodesSection && !episodesSection.classList.contains("hidden");
  queueSection.classList.toggle("hidden", queue.length === 0 || episodesOpen);
  if (!queue.length && editing?.section === queueSection) exitEditMode();
  if (unchanged(queueList, queue, "queue")) return;
  if (remember) context.remember({ rows: { queue } });
  queueList.replaceChildren();

  for (const item of queue) {
    const el = cardElement({
      shape: "still",
      artwork: artworkImage(landscapeArtwork(item.thumbnail)),
      title: item.title,
      meta: runtime(item.duration),
    });
    addCardAction(el, { kind: "remove", label: t("Remove {title} from queue", { title: item.title }), icon: CLOSE_ICON, onActivate: () => removeQueueItem(item.id) });
    const play = () => startPlayback({ queueItemId: item.id }, { artwork: item.thumbnail });
    if (sourceKeyOf(item.source)) addDetailsAction(el, { itemId: detailsRef(item.source), title: item.title, play });
    addPrimaryCardAction(el, { label: t("Play {title}", { title: item.title }), section: queueSection, onActivate: play });
    queueList.appendChild(el);
  }
  hydrateArtwork(queueList);
}

async function removeQueueItem(id) {
  const current = state.queue.slice();
  share({ queue: current.filter((item) => item.id !== id) });
  try {
    await api(`/v1/queue/${encodeURIComponent(id)}`, { method: "DELETE", label: "Remove queue item" });
  } catch {
    share({ queue: current });
  }
}

queueClear?.addEventListener("click", async (event) => {
  event.stopPropagation();
  const current = state.queue.slice();
  share({ queue: [] });
  try {
    await api("/v1/queue", { method: "DELETE", label: "Clear queue" });
  } catch {
    share({ queue: current });
  }
});

async function addToQueue(body) {
  try {
    const result = await api("/v1/queue", { method: "POST", body: { ...body, position: "end" }, label: "Add to queue" });
    if (result.queue) share({ queue: result.queue });
  } catch (error) {
    console.error("[queue] Add failed:", error);
  }
}

// --- Rows of library and history cards ---------------------------------

// Movies and TV Shows are rows of posters, events of 16:9 stills. Continue
// Watching draws its own (drawContinue()).
// True when it drew them, false when the row showed these items already.
function renderCardRow(container, items, { type, still = false }) {
  if (unchanged(container, items, type)) return false;
  container.replaceChildren();
  appendCards(container, items, { type, still });
  return true;
}

// How much of a show was watched, 0 to 1, as the Apple apps' cards draw it.
const showProgress = ({ episodes = 0, watchedEpisodes = 0 }) => (watchedEpisodes > 0 && watchedEpisodes < episodes ? watchedEpisodes / episodes : 0);

// Cards for `items` at a row's end: the row's items, or a library's next page.
// A row of type "title" holds movies and shows together; `still` draws them wide.
function appendCards(container, items, { type: rowType, still: wide = false }) {
  const section = container.closest(".browse-section");
  for (const item of items) {
    const type = rowType !== "title" ? rowType : item.kind === "show" ? "show" : "movie";
    let meta = "";
    let progress = 0;
    let watched = false;
    if (type === "movie") {
      meta = metaLine(item.year, runtime(item.duration));
      watched = Boolean(item.watched);
      progress = item.resumeAt && item.duration ? item.resumeAt / item.duration : 0;
    } else if (type === "show") {
      meta = item.episodes ? episodeCount(item.episodes) : "";
      watched = item.episodes > 0 && item.watchedEpisodes >= item.episodes;
      progress = showProgress(item);
    } else if (type === "event") {
      meta = eventLine(item.event);
      watched = Boolean(item.watched);
      progress = item.resumeAt && item.duration ? item.resumeAt / item.duration : 0;
    }
    const still = wide || type === "event";
    const el = cardElement({
      shape: still ? "still" : "poster",
      artwork: artworkImage(still ? landscapeArtwork(item.thumbnail) : item.thumbnail),
      watched,
      progress,
      title: item.title,
      meta,
    });

    const queueRef = type === "movie" || type === "event" ? { itemId: item.id } : null;
    if (queueRef) {
      addCardAction(el, { kind: "queue", label: t("Add {title} to queue", { title: item.title }), icon: QUEUE_ICON, onActivate: () => addToQueue(queueRef) });
    }
    if (type !== "event") {
      addDetailsAction(el, { itemId: item.id, title: item.title, play: type === "movie" ? () => startPlayback({ itemId: item.id }, { artwork: item.thumbnail }) : null });
    }
    if (type === "event") {
      addCardAction(el, { kind: "versions", label: t("All versions of {title}", { title: item.title }), icon: VERSIONS_ICON, onActivate: () => openEpisodes(item) });
    }

    addPrimaryCardAction(el, {
      label: type === "show" ? t("Open {title}", { title: item.title }) : t("Play {title}", { title: item.title }),
      section: queueRef ? section : null,
      onActivate: () => {
        if (type === "movie" || type === "event") startPlayback({ itemId: item.id }, { artwork: item.thumbnail });
        else openEpisodes(item);
      },
    });
    container.appendChild(el);
  }
  hydrateArtwork(container);
}

// --- Rows of events (Agent Note 2026-11-06-event-libraries) --------------

// A library of events has a row of its own, built when it first comes: which
// ones there are is a plugin's to say, and its title is the row's.
const eventRows = new Map();

function eventRow(library) {
  let row = eventRows.get(library.id);
  if (row) {
    row.title.textContent = library.title;
    return row;
  }
  row = libraryRow(library.title);
  row.section.classList.add("event-section", "hidden");
  playlistsSection.before(row.section);
  eventRows.set(library.id, row);
  return row;
}

// A row made when its items come, with a row's arrows and Done; the caller
// puts its section on the page.
function libraryRow(name) {
  const [left, right] = moviesSection.querySelectorAll(".browse-arrow");
  const list = h("div", { class: "browse-row" });
  const wrap = h("div", { class: "browse-row-wrap" }, left.cloneNode(true), list, right.cloneNode(true));
  const title = h("h2", { text: name });
  const done = h("button", { class: "section-done", type: "button", text: t("Done") });
  done.addEventListener("click", (event) => {
    event.stopPropagation();
    exitEditMode();
  });
  const section = h("section", { class: "browse-section", "aria-label": name }, h("div", { class: "browse-header" }, title, done), wrap);
  wireRow(wrap);
  return { section, list, title };
}

function dropEventRow(id) {
  const row = eventRows.get(id);
  if (!row) return;
  pagers.get(row.list)?.stop();
  row.section.remove();
  eventRows.delete(id);
}

// --- Library rows, page by page ------------------------------------------

// Movies and TV Shows each hold every library of their kind: the first page
// of each comes with the home screen, and the next page, a library at a
// time in Yolo's order, as the row nears its end. A page that fails leaves
// a Try again at the row's end.
const LIBRARY_PAGE = 100;
const MORE_SKELETONS = 3;
const pagers = new Map();

const libraryPage = (library, offset) => api(
  `/v1/library/${encodeURIComponent(library.id)}/items?offset=${offset}&limit=${LIBRARY_PAGE}`,
  { label: `Library ${library.title}` },
);

// Where each library goes on from its first page: done when Yolo said how
// many there are and all came, or when a page came short.
function libraryCursor(library, page) {
  const items = page?.items || [];
  const next = (Number(page?.offset) || 0) + items.length;
  const total = Number.isFinite(page?.total) ? page.total : null;
  return { library, next, done: items.length === 0 || (total != null ? next >= total : items.length < LIBRARY_PAGE) };
}

// The items of every library's page in one row, each item once.
function mergePages(pages, seen = new Set()) {
  const items = [];
  for (const page of pages) {
    for (const item of page?.items || []) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
    }
  }
  return items;
}

/**
 * The row in `list` goes on past `items`, the first pages of `cursors`'
 * libraries, as it scrolls; a row drawn again from new first pages starts
 * over. `onPage(items)` hears each page added.
 */
function pageRow(list, { type, items, cursors, onPage = () => {} }) {
  pagers.get(list)?.stop();
  const seen = new Set(items.map((item) => item.id));
  let loading = false;
  let stopped = false;
  const observer = typeof IntersectionObserver === "function"
    ? new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void more();
    }, { root: list, rootMargin: "0px 100% 0px 0px" })
    : null;

  function watchEnd() {
    observer?.disconnect();
    const cards = list.querySelectorAll(".browse-card");
    if (cursors.some((cursor) => !cursor.done) && cards.length) observer?.observe(cards[cards.length - 1]);
  }

  async function more() {
    const cursor = cursors.find((candidate) => !candidate.done);
    if (loading || stopped || !cursor) return;
    loading = true;
    list.querySelector(".row-more")?.remove();
    const skeletons = Array.from({ length: MORE_SKELETONS }, (_, index) => skeletonCard(type === "event" ? "still" : "poster", index, 2));
    for (const skeleton of skeletons) skeleton.classList.add("paging");
    list.append(...skeletons);
    try {
      const page = await libraryPage(cursor.library, cursor.next);
      if (stopped) return;
      Object.assign(cursor, libraryCursor(cursor.library, page));
      for (const skeleton of skeletons) skeleton.remove();
      const added = mergePages([page], seen);
      if (added.length) {
        appendCards(list, added, { type });
        onPage(added);
      }
      loading = false;
      watchEnd();
      // A page with nothing new (all seen): the next one at once.
      if (!added.length) void more();
    } catch (error) {
      if (stopped) return;
      console.warn(`[browse] ${cursor.library.title} page failed:`, error);
      // Only the owner's Try again asks again, not the row moving.
      observer?.disconnect();
      for (const skeleton of skeletons) skeleton.remove();
      loading = false;
      const retry = h("button", { type: "button", class: "browse-button row-more", onclick: () => void more() }, t("Try again"));
      list.append(retry);
    }
  }

  const pager = {
    stop() {
      stopped = true;
      if (pagers.get(list) === pager) pagers.delete(list);
      observer?.disconnect();
      list.querySelector(".row-more")?.remove();
      for (const skeleton of list.querySelectorAll(".skeleton-card.paging")) skeleton.remove();
    },
  };
  pagers.set(list, pager);
  watchEnd();
}

// --- Every movie or show (library-page.js) -------------------------------

// The list the owner opened last and has not left for the home screen: Back
// from a show or a movie opened in it goes there, where it was scrolled.
let openLibraryType = null;
let libraryScroll = 0;

const libraryList = createLibraryPage({
  scroller: browseScreen,
  libraries: async () => (await api("/v1/library", { label: "Libraries" }))?.libraries || [],
  page: libraryPage,
  cursor: libraryCursor,
  merge: (pages) => mergePages(pages),
  append: appendCards,
  skeletons: (grid) => fillSkeletons(grid, "poster", { rows: 3 }),
});

browseScreen.addEventListener("scroll", () => {
  if (browseScreen.classList.contains("library-open")) libraryScroll = browseScreen.scrollTop;
}, { passive: true });

/** Shows every movie or show; `again: false` keeps the list already on screen as it is. */
export function openLibrary(type, { again = true } = {}) {
  if (openLibraryType !== type) libraryScroll = 0;
  const top = libraryScroll;
  openLibraryType = type;
  setBackPath(type === "movie" ? MOVIES_PATH : SHOWS_PATH);
  exitEditMode();
  clearSearch();
  openShow = null;
  episodesSection.classList.add("hidden");
  browseScreen.classList.remove("hidden", "episodes-open");
  browseScreen.classList.add("library-open");
  librarySection.classList.remove("hidden");
  hideStatus();
  libraryList.open(type, { again });
  browseScreen.scrollTop = top;
  endLaunch();
}

document.getElementById("movies-all").addEventListener("click", () => navigate(MOVIES_PATH));
document.getElementById("shows-all").addEventListener("click", () => navigate(SHOWS_PATH));
document.getElementById("library-back").addEventListener("click", () => navigate("/"));

// --- History deletes ---------------------------------------------------

const pendingDeletes = [];

function commitHistoryDeletes() {
  for (const { item } of pendingDeletes) {
    api("/v1/history", { method: "DELETE", body: { sourceKey: item.sourceKey }, label: "Delete history item" }).catch(() => {});
  }
  const gone = new Set(pendingDeletes.map(({ item }) => item.sourceKey));
  if (gone.size) historyEntries = historyEntries.filter((entry) => !gone.has(entry.sourceKey));
  pendingDeletes.length = 0;
}

// --- Play items ------------------------------------------------------

// Play an item where a tap plays (play-target.js): on this screen, where the
// stream arrives as `load`, or on the device that plays now. Without a start
// position, Yolo resumes where this item was left (or where the source
// itself left it). Playing here, it returns the request, settled either way;
// the item's `artwork` shows under the spinner until its picture moves.
const tapTarget = () => (context.mode
  ? playTarget({ canPlay: context.mode.canPlay, devices: state.devices || [], self: state.deviceId })
  : { here: true });

// The card whose button is being pressed, while its click runs
// (addPrimaryCardAction): a tap that waits marks it.
let pressedCard = null;

// A card whose tap waits for the welcome stays pressed, and past the
// loading ring's delay shows it over its artwork, until it plays or the
// wait ends.
function markWaiting(card) {
  if (!card) return () => {};
  const ring = document.createElement("span");
  ring.className = "loading-ring on card-waiting-ring";
  ring.setAttribute("aria-hidden", "true");
  card.classList.add("waiting");
  card.setAttribute("aria-busy", "true");
  card.querySelector(".browse-card-thumb")?.append(ring);
  return () => {
    card.classList.remove("waiting");
    card.removeAttribute("aria-busy");
    ring.remove();
  };
}

export function startPlayback(ref, { artwork = null } = {}) {
  exitEditMode();
  // Before the welcome, where a tap plays is not known yet (another device
  // may be playing): the latest tap waits for it, once (welcome-wait.js).
  // The car always plays on itself, so it shows the item at once; its
  // request waits for the welcome anyway.
  if (!state.welcomed && !(context.mode?.car && context.mode.canPlay)) {
    return tapWait.later(() => (state.welcomed ? playTapped(ref, { artwork }) : undefined), {
      onEnd: markWaiting(pressedCard),
      onFail: (error) => {
        if (waitTimedOut(error)) context.notify(WAIT_TIMED_OUT);
      },
    });
  }
  return playTapped(ref, { artwork });
}

function playTapped(ref, { artwork }) {
  const target = tapTarget();
  if (target.deviceId) {
    void playElsewhere(ref, target.deviceId);
    return;
  }
  if (target.choose) {
    if (!target.choose.length) context.notify(t("Nothing can play right now. Open Yolo in the car or on a computer."));
    else context.remote?.pickForPlay(target.choose, (deviceId) => playElsewhere(ref, deviceId));
    return;
  }
  browseScreen.classList.add("hidden");
  playsStarted += 1;
  showLoading({ artwork });
  // A try after its loading screen was left is not sent (a retry would
  // take the screen from whatever the owner chose next).
  let left = () => false;
  const request = playOnThisDevice(ref, { wanted: () => !left() });
  left = context.onItsWay?.(request, ref) ?? left;
  return request.catch((error) => {
    // The owner went back from its loading screen: nothing to say.
    if (left()) return;
    console.error("[playback] Play failed:", error);
    // One sentence and a way out, like any final playback error; the
    // details go to the device events and /diag.
    showPlaybackError(error, { retry: () => startPlayback(ref, { artwork }) });
  });
}

// A remote's tap plays on another screen; when someone else is watching
// there, the owner is asked first (screen_busy), and only a confirm plays.
async function playElsewhere(ref, deviceId, { replace = false } = {}) {
  const name = (state.devices || []).find((device) => device.id === deviceId)?.name ?? t("the other screen");
  context.notify(t("Playing on {device}", { device: name }));
  try {
    await api("/v1/playback/play", { method: "POST", body: { ...ref, deviceId, replace }, timeoutMs: 90_000, retries: 0, label: "Play" });
  } catch (error) {
    if (error.code === "screen_busy" && !replace && context.remote?.confirmBusy) {
      if (await context.remote.confirmBusy(error.details)) await playElsewhere(ref, deviceId, { replace: true });
      return;
    }
    context.notify(error.message);
  }
}

// --- Continue Watching (Agent Note 2026-10-31-screen-sessions) -----------

// One row of what this profile watched last, on any screen (store.js
// continueWatching()). A card whose item waits or plays on another screen
// names that screen, and one tap continues it here with its whole context
// while the other screen pauses. A remote, which cannot play, has only the
// history.
let historyEntries = [];
// The cards on the row by item, each with what it was built from: a
// session's reports change its line and progress in place, and only a card
// that is another one now is built again, so nothing flickers or loses focus.
const continueCards = new Map();
let warmedSession = null;
// The sessions the history was read again for: another screen started an
// item after this home loaded, and its entry, which names that screen, is
// what keeps the card once it pauses. Yolo writes the entry just after the session's state.
const historyAskedFor = new Set();
const HISTORY_WRITE_MS = 2_000;

function readHistoryFor(session) {
  const key = sessionKey(session);
  if (!state.welcomed || historyAskedFor.has(key)) return;
  historyAskedFor.add(key);
  setTimeout(async () => {
    const history = await api("/v1/history?limit=30", { label: "History" }).catch(() => null);
    if (!history) {
      historyAskedFor.delete(key);
      return;
    }
    historyEntries = history;
    context.remember({ rows: { history } });
    drawContinue();
  }, HISTORY_WRITE_MS);
}

const sessionKey = (session) => `${session.deviceId}:${session.sessionId}`;
const screenName = (deviceId) => (state.devices || []).find((device) => device.id === deviceId)?.name ?? t("another screen");

const continueItems = () => continueWatching({
  entries: historyEntries,
  ...(context.mode && !context.mode.canPlay ? { candidates: [] } : {}),
});

function continueCard({ entry, session }) {
  const item = session?.item ?? entry;
  const title = entry?.title || item.title || t("Playing");
  const thumbnail = entry?.thumbnail ?? item.thumbnail ?? null;
  const source = item.source;
  const el = cardElement({
    shape: "still",
    artwork: artworkImage(landscapeArtwork(thumbnail)),
    // Yolo keeps the mark; a watched item played again shows how far.
    watched: Boolean(entry?.watched),
    progress: 1,
    title,
    meta: " ",
  });
  addCardAction(el, { kind: "queue", label: t("Add {title} to queue", { title }), icon: QUEUE_ICON, onActivate: () => addToQueue({ source }) });
  if (entry) {
    addCardAction(el, {
      kind: "remove",
      label: t("Remove {title} from history", { title }),
      icon: CLOSE_ICON,
      onActivate: () => {
        el.classList.add("deleted");
        pendingDeletes.push({ item: entry, el });
      },
    });
    const undoBtn = document.createElement("button");
    undoBtn.className = "browse-card-undo";
    undoBtn.type = "button";
    undoBtn.setAttribute("aria-label", t("Undo removing {title}", { title }));
    undoBtn.innerHTML = UNDO_ICON;
    undoBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      el.classList.remove("deleted");
      const index = pendingDeletes.findIndex((pending) => pending.el === el);
      if (index !== -1) pendingDeletes.splice(index, 1);
    });
    el.querySelector(".browse-card-thumb").appendChild(undoBtn);
  }
  const play = () => (session ? continueOnThisScreen(session) : startPlayback({ source }, { artwork: thumbnail }));
  if (sourceKeyOf(source)) addDetailsAction(el, { itemId: detailsRef(source), title, play });
  addPrimaryCardAction(el, {
    label: session ? t("Continue {title} here", { title }) : t("Resume {title}", { title }),
    section: historySection,
    onActivate: play,
  });
  return el;
}

// What a card says of now: its screen, whose it is, and how far.
function updateContinueCard(el, { entry, session }) {
  const item = session?.item ?? entry;
  const duration = Number(item.duration) || 0;
  const position = session ? livePosition(session) : Number(entry.position) || 0;
  const live = Boolean(session?.item.isLive);
  const active = session ? inUse(session) : false;
  const profile = session?.profile && session.profile.id !== "owner" ? session.profile.name : null;
  const at = session && (!entry || (active && session.status !== "paused")) ? session.updatedAt : entry.updatedAt;
  el.querySelector(".browse-card-meta").textContent = metaLine(
    session ? screenName(session.deviceId) : siteName(item.source),
    profile,
    // A live stream left a while ago may have ended since.
    live ? (active ? t("Live") : null) : runtime(duration),
    timeAgo(at),
  );
  const progress = !live && position > 0 && duration > 0 && !isFinished(position, duration) ? position / duration : 0;
  el.querySelector(".card-progress").classList.toggle("hidden", !progress);
  el.querySelector(".card-progress-fill").style.width = `${(progress * 100).toFixed(1)}%`;
}

function drawContinue() {
  // Editing, the row holds still; the first load's skeletons wait for the history.
  if (editing?.section === historySection || historySection.classList.contains("loading")) return;
  const items = continueItems();
  const mine = state.profile?.id ?? "owner";
  for (const { entry, session } of items) {
    if (session && entry?.deviceId !== session.deviceId && (session.profile?.id ?? "owner") === mine) readHistoryFor(session);
  }
  const atStart = historyList.scrollLeft < 2;
  const keys = new Set(items.map((item) => item.key));
  for (const key of continueCards.keys()) if (!keys.has(key)) continueCards.delete(key);
  items.forEach((item, index) => {
    const { key, entry, session } = item;
    const built = JSON.stringify([session && sessionKey(session), entry && [entry.sourceKey, entry.title, entry.thumbnail, entry.watched], session?.item.title, session?.item.thumbnail]);
    let card = continueCards.get(key);
    if (card?.built !== built) {
      const el = continueCard(item);
      if (card) card.el.replaceWith(el);
      card = { el, built };
      continueCards.set(key, card);
    }
    updateContinueCard(card.el, item);
    if (historyList.children[index] !== card.el) historyList.insertBefore(card.el, historyList.children[index] ?? null);
  });
  while (historyList.children.length > items.length) historyList.lastElementChild.remove();
  historySection.classList.toggle("hidden", !items.length);
  // The row's scroll snapping follows the card it was on when newer ones come
  // before it, which would hide what was watched last.
  if (atStart) historyList.scrollTo({ left: 0, behavior: "instant" });
  if (items.length) homeEmpty.classList.add("hidden");
  hydrateArtwork(historyList);
  // Another screen's session at the front is the likeliest tap: resolved
  // ahead where it would start, once.
  const first = items[0]?.session;
  if (first && state.welcomed && sessionKey(first) !== warmedSession) warmContinue(1);
}

function warmContinue(count) {
  const items = continueItems().slice(0, count);
  if (items[0]?.session) warmedSession = sessionKey(items[0].session);
  void warmPlayback(items.map(({ entry, session }) => (session
    ? { source: session.item.source, startTime: session.item.isLive ? 0 : livePosition(session) }
    : entry.source)));
}

/** Continues `session` (another screen's) on this one, at once. */
export function continueOnThisScreen(session) {
  exitEditMode();
  browseScreen.classList.add("hidden");
  playsStarted += 1;
  showLoading({ artwork: session.item?.thumbnail ?? null });
  let left = () => false;
  const request = continueHere(session.deviceId, { wanted: () => !left() });
  left = context.onItsWay?.(request, { source: session.item?.source }) ?? left;
  return request.catch((error) => {
    // The owner went back from its loading screen: nothing to say.
    if (left()) return;
    console.error("[playback] Continue here failed:", error);
    showPlaybackError(error, { retry: () => continueOnThisScreen(session) });
  });
}

subscribe(["hub", "sessions"], drawContinue);

// --- Search ------------------------------------------------------------

// Search the libraries as the owner types; a pasted http(s) link offers to
// play it or queue it (a source plugin claims it when it plays).
const SEARCH_DELAY_MS = 300;
const isLink = (text) => /^https?:\/\/\S+$/i.test(text);
let searchTimer = null;
let searchRequest = 0;

function searchCard(item) {
  const kind = item.kind || item.type;
  const opens = kind === "show" || kind === "season";
  const still = kind === "episode" || kind === "event";
  const meta = kind === "event" ? eventLine(item.event) : kind === "show"
    ? (item.episodes ? episodeCount(item.episodes) : t("Series"))
    : kind === "episode"
      ? metaLine(item.season != null && item.episode != null ? `${t("S{season}", { season: item.season })} · ${t("E{episode}", { episode: item.episode })}` : null, runtime(item.duration))
      : metaLine(item.year, runtime(item.duration));
  const el = cardElement({
    shape: still ? "still" : "poster",
    artwork: artworkImage(still ? landscapeArtwork(item.thumbnail) : item.thumbnail),
    watched: Boolean(item.watched),
    progress: opens ? showProgress(item) : item.resumeAt && item.duration ? item.resumeAt / item.duration : 0,
    title: item.episodeTitle || item.title,
    meta,
  });
  if (!opens) addCardAction(el, { kind: "queue", label: t("Add {title} to queue", { title: item.title }), icon: QUEUE_ICON, onActivate: () => addToQueue({ itemId: item.id }) });
  const press = () => (opens ? openEpisodes(item) : startPlayback({ itemId: item.id }, { artwork: item.thumbnail }));
  if (kind !== "event") addDetailsAction(el, { itemId: item.id, title: item.title, play: opens ? null : press });
  addPrimaryCardAction(el, {
    label: opens ? t("Open {title}", { title: item.title }) : t("Play {title}", { title: item.title }),
    section: opens ? null : searchSection,
    onActivate: press,
  });
  return el;
}

function linkResult(url) {
  const box = document.createElement("div");
  box.className = "link-result";
  const text = document.createElement("p");
  text.className = "link-result-url";
  text.textContent = url;
  const actions = document.createElement("div");
  actions.className = "link-result-actions";
  const play = document.createElement("button");
  play.type = "button";
  play.className = "browse-button primary";
  play.textContent = t("Play link");
  play.addEventListener("click", () => startPlayback({ url }));
  const queue = document.createElement("button");
  queue.type = "button";
  queue.className = "browse-button";
  queue.textContent = t("Add to queue");
  queue.addEventListener("click", () => void addToQueue({ url }).then(() => context.notify(t("Added to the queue"))));
  actions.append(play, queue);
  box.append(text, actions);
  return box;
}

async function runSearch(query) {
  const text = query.trim();
  const request = ++searchRequest;
  if (!text) {
    clearSearch({ keepInput: true });
    return;
  }
  browseScreen.classList.add("searching");
  searchSection.classList.remove("hidden");
  searchClear?.classList.remove("hidden");
  if (isLink(text)) {
    searchTitle.textContent = t("Link");
    searchResults.replaceChildren(linkResult(text));
    return;
  }
  searchTitle.textContent = t("Results for “{query}”", { query: text });
  searchResults.setAttribute("aria-busy", "true");
  // Skeletons until the first results come; results already shown stay
  // while a longer query refines them.
  if (!searchResults.querySelector(".browse-card")) fillSkeletons(searchResults, "poster", { rows: 2 });
  try {
    const { results = [] } = await api(`/v1/library/search?q=${encodeURIComponent(text)}`, { label: "Search", retries: 0 });
    if (request !== searchRequest) return;
    if (!results.length) {
      const empty = document.createElement("p");
      empty.className = "browse-empty";
      empty.textContent = t("Nothing in your libraries matches “{query}”.", { query: text });
      searchResults.replaceChildren(empty);
    } else {
      searchResults.replaceChildren(...results.map(searchCard));
      hydrateArtwork(searchResults);
    }
  } catch (error) {
    if (request !== searchRequest) return;
    const failed = document.createElement("p");
    failed.className = "browse-empty";
    failed.textContent = t("Search failed: {message}", { message: error.message });
    searchResults.replaceChildren(failed);
  } finally {
    if (request === searchRequest) searchResults.removeAttribute("aria-busy");
  }
}

export function clearSearch({ keepInput = false } = {}) {
  clearTimeout(searchTimer);
  searchRequest += 1;
  if (!keepInput && searchInput) searchInput.value = "";
  searchClear?.classList.toggle("hidden", !searchInput?.value);
  browseScreen.classList.remove("searching");
  searchSection?.classList.add("hidden");
  searchResults?.replaceChildren();
}

searchForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  clearTimeout(searchTimer);
  void runSearch(searchInput.value);
  // Close the on-screen keyboard (the car's, a phone's) to show the results.
  if (matchMedia("(pointer: coarse)").matches) searchInput.blur();
});
searchInput?.addEventListener("input", () => {
  clearTimeout(searchTimer);
  const text = searchInput.value.trim();
  searchClear?.classList.toggle("hidden", !searchInput.value);
  if (!text) {
    clearSearch({ keepInput: true });
    return;
  }
  if (text.length < 2 && !isLink(text)) return;
  searchTimer = setTimeout(() => void runSearch(searchInput.value), SEARCH_DELAY_MS);
});
searchInput?.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && searchInput.value) {
    event.preventDefault();
    clearSearch();
  }
});
searchClear?.addEventListener("click", () => {
  clearSearch();
  searchInput.focus();
});

// --- Episodes --------------------------------------------------------

// The show whose episodes show or are on their way: a start on /show/<id>
// opens it before its welcome, and the welcome's route then keeps it.
let openShow = null;
epsDetails.addEventListener("click", (event) => {
  if (openShow) context.details(openShow.id, { instant: event.detail === 0 });
});

/**
 * `again: false` keeps the show's episodes when they are on screen or on
 * their way already (main.js, after a start opened them).
 */
export async function openEpisodes(show, { updateRoute = true, isCurrent = () => true, again = true } = {}) {
  if (updateRoute) navigate(showPath(show.id));
  if (!isCurrent()) return;
  if (!again && openShow?.id === show.id && browseScreen.classList.contains("episodes-open")) return openShow.loading;
  exitEditMode();
  clearSearch();
  browseScreen.classList.add("episodes-open");
  browseScreen.classList.remove("hidden", "library-open");
  browseScreen.scrollTop = 0;
  hideStatus();
  endLaunch();
  const knownTitle = show.title || libraryCache.shows.find((candidate) => candidate.id === show.id)?.title || "";
  epsShowTitle.textContent = knownTitle;
  // A show opened by its address has no title until its episodes come.
  if (!knownTitle) epsShowTitle.innerHTML = skeletonBar("9em");
  episodesSection.classList.remove("hidden");
  queueSection.classList.add("hidden");
  playlistsSection.classList.add("hidden");
  historySection.classList.add("hidden");
  moviesSection.classList.add("hidden");
  showsSection.classList.add("hidden");

  // A season of skeletons until the episodes come.
  const skeletonHeader = document.createElement("h2");
  skeletonHeader.className = "season-header";
  skeletonHeader.innerHTML = skeletonBar("5em");
  const skeletonGrid = document.createElement("div");
  skeletonGrid.className = "season-grid";
  episodesList.replaceChildren(skeletonHeader, skeletonGrid);
  episodesList.setAttribute("aria-busy", "true");
  fillSkeletons(skeletonGrid, "still", { rows: 3, titleLines: 1 });

  const request = api(`/v1/library/items/${encodeURIComponent(show.id)}/children`, { label: "Episodes" });
  const mine = { id: show.id, loading: request.then(() => {}, () => {}) };
  openShow = mine;
  try {
    const { parent, items = [] } = await request;
    if (!isCurrent()) return;
    epsShowTitle.textContent = parent?.title || knownTitle;
    const showTitle = parent?.title || show.title || "";
    // A game's versions are choices of one thing, not a season's run.
    const versions = parent?.kind === "event";

    const seasons = new Map();
    for (const episode of items) {
      const season = episode.season || 1;
      if (!seasons.has(season)) seasons.set(season, []);
      seasons.get(season).push(episode);
    }

    // Built aside, then put in the skeletons' place in one step.
    const seasonLists = [];
    for (const [seasonNumber, episodes] of seasons) {
      if (!versions) {
        const header = document.createElement("h2");
        header.className = "season-header";
        header.textContent = t("Season {season}", { season: seasonNumber });
        seasonLists.push(header);
      }

      const grid = document.createElement("div");
      grid.className = "season-grid";

      for (const [episodeIndex, episode] of episodes.entries()) {
        const title = episode.episodeTitle || episode.title;
        const number = episode.episode ?? episodeIndex + 1;
        const progress = episode.resumeAt && episode.duration ? episode.resumeAt / episode.duration : 0;
        // Tesla Chromium can leave dynamically inserted lazy images dormant
        // when the episodes section was hidden during layout: load eagerly.
        const el = cardElement({
          shape: "still",
          className: "episode-card",
          artwork: artworkImage(episode.thumbnail, { eager: true }),
          watched: Boolean(episode.watched),
          progress,
          title,
          meta: versions
            ? (episode.isLive ? t("Live") : runtime(episode.duration))
            : metaLine(t("E{episode}", { episode: number }), runtime(episode.duration)),
        });
        addCardAction(el, { kind: "queue", label: t("Add {title} to queue", { title }), icon: QUEUE_ICON, onActivate: () => addToQueue({ itemId: episode.id }) });
        const play = () => startPlayback({ itemId: episode.id }, { artwork: episode.thumbnail });
        if (!versions) addDetailsAction(el, { itemId: episode.id, title, play });
        addPrimaryCardAction(el, {
          label: versions ? t("Play {title}", { title }) : t("Play {show}, episode {number}, {title}", { show: showTitle, number, title }),
          section: episodesSection,
          onActivate: play,
        });
        grid.appendChild(el);
      }
      seasonLists.push(grid);
    }
    episodesList.replaceChildren(...seasonLists);
    episodesList.removeAttribute("aria-busy");
    hydrateArtwork(episodesList);
  } catch (error) {
    // A failed show is opened again, not kept.
    if (openShow === mine) openShow = null;
    if (!isCurrent()) return;
    console.error("[browse] Failed to load episodes:", error);
    if (!knownTitle) epsShowTitle.textContent = "";
    showEpisodesError(show, error, isCurrent);
  }
}

function showEpisodesError(show, error, isCurrent) {
  episodesList.innerHTML = "";
  episodesList.removeAttribute("aria-busy");
  const box = document.createElement("div");
  box.className = "browse-message";
  const text = document.createElement("p");
  text.textContent = t("Could not load episodes: {message}", { message: error.message });
  const retry = document.createElement("button");
  retry.type = "button";
  retry.className = "browse-button";
  retry.textContent = t("Try again");
  retry.addEventListener("click", () => void openEpisodes(show, { updateRoute: false, isCurrent }));
  box.append(text, retry);
  episodesList.appendChild(box);
}

export function showBrowseFromEpisodes() {
  exitEditMode();
  openShow = null;
  browseScreen.classList.remove("episodes-open");
  browseScreen.scrollTop = 0;
  episodesSection.classList.add("hidden");
  queueSection.classList.toggle("hidden", state.queue.length === 0);
  playlistsSection.classList.toggle("hidden", state.playlists.length === 0);
  drawContinue();
  moviesSection.classList.remove("hidden");
  showsSection.classList.remove("hidden");
  navigate("/");
}

// The band's Try again asks Yolo afresh, not for a start's answers.
const homeAlertRetry = document.getElementById("home-alert-retry");
homeAlertRetry.addEventListener("click", () => {
  dropStartData();
  homeAlertRetry.disabled = true;
  void loadBrowseScreen({ isCurrent: () => parseRoute().view === "browse" })
    .catch((error) => console.error("[browse] Home screen failed again:", error))
    .finally(() => {
      homeAlertRetry.disabled = false;
    });
});

// --- Rows: arrows, edge fades, mouse drag ----------------------------

for (const wrap of document.querySelectorAll(".browse-row-wrap")) wireRow(wrap);

function wireRow(wrap) {
  const row = wrap.querySelector(".browse-row");
  for (const btn of wrap.querySelectorAll(".browse-arrow")) {
    btn.addEventListener("click", (event) => {
      event.stopPropagation();
      const scrollAmount = row.clientWidth * 0.7;
      row.scrollBy({ left: btn.classList.contains("left") ? -scrollAmount : scrollAmount });
    });
  }
  // The edges with more cards behind them, for the fades and arrows.
  trackScrollEdges(row, { marked: wrap });
  dragToScroll(row);
}

// A mouse drags a row as a finger swipes it; touch keeps the browser's own
// scrolling. The click that ends a drag does not play the card under it.
function dragToScroll(row) {
  let drag = null;
  row.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    // Pointer moves are in window px; under the display size's zoom the
    // row scrolls in its own.
    const scale = row.getBoundingClientRect().width / row.offsetWidth || 1;
    drag = { id: event.pointerId, x: event.clientX, left: row.scrollLeft, scale, moved: false };
  });
  row.addEventListener("pointermove", (event) => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    if (!drag.moved) {
      if (Math.abs(dx) <= DRAG_SLOP) return;
      drag.moved = true;
      row.setPointerCapture(event.pointerId);
      row.classList.add("dragging");
    }
    row.scrollLeft = drag.left - dx / drag.scale;
  });
  const end = (event) => {
    if (drag?.id !== event.pointerId) return;
    const { moved } = drag;
    drag = null;
    if (!moved) return;
    row.classList.remove("dragging");
    // Capture already sends the click that ends a drag to the row, not the
    // card; this drops it where a browser does not. It comes in the same
    // task as the pointerup.
    const swallow = (click) => {
      click.preventDefault();
      click.stopPropagation();
    };
    row.addEventListener("click", swallow, { capture: true, once: true });
    setTimeout(() => row.removeEventListener("click", swallow, { capture: true }));
  };
  row.addEventListener("pointerup", end);
  row.addEventListener("pointercancel", end);
  // Artwork and titles are not dragged out of the page.
  row.addEventListener("dragstart", (event) => event.preventDefault());
}

document.getElementById("eps-back").addEventListener("click", () => {
  if (openLibraryType) navigate(backPath());
  else showBrowseFromEpisodes();
});
