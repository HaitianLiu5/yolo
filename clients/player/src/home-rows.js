import { api } from "./api.js";
import { artworkImage, hydrateArtwork } from "./artwork.js";
import { h, icons, metaLine, runtime } from "./dom.js";
import { t } from "./i18n.js";
import { genreName } from "./labels.js";

// The home's large picture and the rows Yolo draws from the owner's libraries
// (Agent Note 2027-01-01-home-recommendations): what was added last, what
// suits this profile, what is like something watched, and its genres. The
// node chooses and a screen only draws.

const TURN_MS = 9_000;
const SWIPE_PX = 40;
const NEW_WITHIN_MS = 7 * 24 * 3_600_000;

const hero = document.getElementById("hero-section");
const slides = document.getElementById("hero-slides");
const dots = document.getElementById("hero-dots");

// Set by browse.js, which owns cards, playing, details, and a row's arrows.
let host = null;
let shown = { hero: [], rows: [] };
let current = 0;
let timer = null;
const sections = new Map();

export const homeHasRows = () => shown.hero.length > 0 || shown.rows.length > 0;

function rowTitle(row) {
  if (row.role === "recent") return t("Recently added");
  if (row.role === "picks") return t("Recommended for you");
  if (row.role === "like") return t("Because you watched {title}", { title: row.why.title });
  return genreName(row.genre);
}

function whyLine(why) {
  if (why?.kind === "recent") return t("Recently added");
  if (why?.kind === "like") return t("Because you watched {title}", { title: why.title });
  if (why?.kind === "genre") return t("Because you watch {genre}", { genre: genreName(why.genre) });
  return null;
}

// --- The large picture ----------------------------------------------------

function slideFor(item) {
  const show = item.kind === "show";
  const why = whyLine(item.why);
  const facts = metaLine(
    item.year,
    show ? (item.episodes ? host.episodeCount(item.episodes) : null) : runtime(item.duration),
    item.genres.map(genreName).join(", "),
    item.contentRating,
    item.rating ? `★\u00a0${item.rating.toFixed(1)}` : null,
  );
  const play = h("button", { type: "button", class: "browse-button with-icon primary hero-play", "aria-label": t("Play {title}", { title: item.title }), html: icons.play });
  play.append(t("Play"));
  play.addEventListener("click", async () => {
    stopTurning();
    play.disabled = true;
    try {
      await host.play(item);
    } finally {
      play.disabled = false;
    }
  });
  const about = h("button", { type: "button", class: "browse-button hero-about", "aria-label": t("About {show}", { show: item.title }), text: t("Details") });
  about.addEventListener("click", (event) => {
    stopTurning();
    host.details(item, event);
  });
  return h("div", { class: "hero-slide", role: "group", "aria-label": item.title },
    h("div", { class: "hero-picture", html: artworkImage(item.backdrop) }),
    h("div", { class: "hero-text" },
      why ? h("p", { class: "hero-why", text: why }) : null,
      h("h2", { class: "hero-title", text: item.title }),
      facts ? h("p", { class: "hero-facts", text: facts }) : null,
      item.description ? h("p", { class: "hero-description", text: item.description }) : null,
      h("div", { class: "hero-actions" }, play, about)));
}

// Only the slide on screen and the one after it load their pictures.
function show(index) {
  const count = slides.children.length;
  if (!count) return;
  current = (index + count) % count;
  [...slides.children].forEach((slide, at) => {
    slide.classList.toggle("current", at === current);
    slide.inert = at !== current;
  });
  [...dots.children].forEach((dot, at) => dot.setAttribute("aria-current", String(at === current)));
  hydrateArtwork(slides.children[current]);
  hydrateArtwork(slides.children[(current + 1) % count]);
}

// The pictures take turns until the person touches them, never in the car,
// where a moving page is drawn frame after frame, nor with reduced motion.
function stopTurning() {
  clearInterval(timer);
  timer = null;
}

function startTurning() {
  stopTurning();
  if (shown.hero.length < 2 || document.documentElement.dataset.mode === "car" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  timer = setInterval(() => {
    if (document.visibilityState !== "visible" || !host.homeVisible() || hero.matches(":hover") || hero.contains(document.activeElement)) return;
    show(current + 1);
  }, TURN_MS);
}

function swipes() {
  let start = null;
  hero.addEventListener("pointerdown", (event) => {
    start = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  hero.addEventListener("pointerup", (event) => {
    if (start?.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    start = null;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(dy)) return;
    stopTurning();
    show(current + (dx < 0 ? 1 : -1));
  });
  hero.addEventListener("pointercancel", () => {
    start = null;
  });
}

function drawHero() {
  const items = shown.hero;
  const drawn = JSON.stringify(items);
  hero.classList.remove("loading");
  hero.classList.toggle("hidden", !items.length);
  host.heroShown(items.length > 0);
  if (hero.dataset.drawn === drawn) return;
  const stayOn = slides.children[current]?.dataset.key;
  hero.dataset.drawn = drawn;
  slides.replaceChildren(...items.map((item) => {
    const slide = slideFor(item);
    slide.dataset.key = item.id;
    return slide;
  }));
  dots.replaceChildren(...(items.length > 1 ? items.map((item, index) => h("button", {
    type: "button", class: "hero-dot", "aria-label": item.title,
    onclick: () => {
      stopTurning();
      show(index);
    },
  })) : []));
  show(Math.max(0, items.findIndex((item) => item.id === stayOn)));
  startTurning();
}

// --- The rows ---------------------------------------------------------------

function drawRows() {
  const wanted = new Set(shown.rows.map((row) => row.id));
  for (const [id, { section }] of sections) {
    if (wanted.has(id)) continue;
    section.remove();
    sections.delete(id);
  }
  const places = { recent: [], other: [] };
  for (const row of shown.rows) {
    let made = sections.get(row.id);
    if (!made) {
      made = host.makeRow(rowTitle(row));
      sections.set(row.id, made);
    }
    made.title.textContent = rowTitle(row);
    const recent = row.role === "recent";
    if (host.renderRow(made.list, row.items, { still: recent }) && recent) {
      row.items.forEach((item, index) => {
        if (Date.now() - item.addedAt > NEW_WITHIN_MS) return;
        made.list.children[index]?.querySelector(".browse-card-thumb").append(h("span", { class: "card-badge new", text: t("New") }));
      });
    }
    places[recent ? "recent" : "other"].push(made.section);
  }
  host.placeRows(places);
}

function draw() {
  drawHero();
  drawRows();
}

const valid = (value) => ({
  hero: (Array.isArray(value?.hero) ? value.hero : []).filter((item) => item?.id && item.backdrop).map((item) => ({ ...item, genres: item.genres ?? [] })),
  rows: (Array.isArray(value?.rows) ? value.rows : []).filter((row) => row?.id && row.items?.length),
});

export function initHomeRows(next) {
  host = next;
  swipes();
}

/** What this screen showed last, for a start. */
export function showCachedHomeRows(kept) {
  shown = valid(kept);
  draw();
}

/** Asks Yolo for them. What it cannot give now keeps what the screen shows. */
export async function refreshHomeRows() {
  if (!homeHasRows()) {
    hero.classList.remove("hidden");
    hero.classList.add("loading");
    host.heroShown(true);
  }
  try {
    shown = valid(await api("/v1/home/rows", { timeoutMs: 25_000, label: "Home" }));
    host.remember(shown);
  } catch (error) {
    console.warn("[home] Rows failed:", error);
  }
  draw();
}
