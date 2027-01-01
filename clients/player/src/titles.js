import { inScript, sourceKey, writtenIn } from "@useyolo/core";
import { api, getCredential, setAnswerListener } from "./api.js";
import { language } from "./i18n.js";

// Titles in the language this screen shows (Agent Note
// 2026-10-25-metadata-plugins). What /v1 lists comes in it already, each item
// with the `originalTitle` it replaced; the Hub's messages (sessions, the
// queue, a `load`) name an item once for every screen, so this screen puts
// its own language's title in, asking Yolo for those it has not met.

const ASK_AGAIN_MS = 8_000;
const MAX_ASKS = 3;

// "<source key>\n<title the Hub gives>" → this screen's title.
const known = new Map();
const asks = new Map(); // the same key → times asked
let waiting = new Map(); // the same key → { source, title }
let timer = null;
let onLearned = () => {};

/** Calls `listener()` when Yolo answered with titles this screen lacked. */
export function setTitlesListener(listener) {
  onLearned = listener;
}

const keyOf = (source, title) => (source?.plugin && source.id != null && title ? `${sourceKey(source)}\n${title}` : null);

/** Keeps the titles a /v1 answer carries, wherever in it an item is. */
function learnTitles(value) {
  if (Array.isArray(value)) {
    for (const entry of value) learnTitles(entry);
  } else if (value && typeof value === "object") {
    if (value.originalTitle && value.title) {
      const item = value.source ? keyOf(value.source, value.originalTitle) : value.id ? `${value.id}\n${value.originalTitle}` : null;
      if (item) known.set(item, value.title);
    }
    for (const entry of Object.values(value)) if (entry && typeof entry === "object") learnTitles(entry);
  }
}

setAnswerListener(learnTitles);

/** `title` of `source` as this screen shows it, for now its own, in this screen's script, when Yolo must be asked. */
export function shownTitle(source, title) {
  const key = keyOf(source, title);
  if (!key || writtenIn(title, language())) return title;
  const found = known.get(key);
  if (found) return found;
  if (getCredential() && (asks.get(key) ?? 0) < MAX_ASKS && !waiting.has(key)) {
    waiting.set(key, { source, title });
    timer ??= setTimeout(ask, 0);
  }
  return inScript(title, language());
}

/** `item` ({ source, title }) with this screen's title; the same object when nothing changes. */
export function shownItem(item) {
  const title = item?.title ? shownTitle(item.source, item.title) : null;
  return title && title !== item.title ? { ...item, title } : item;
}

/** A session as the Hub sends it, with its item's and its up next's titles in this screen's language. */
export function shownSession(session) {
  if (!session) return session;
  const item = shownItem(session.item);
  const next = shownItem(session.upNext?.item);
  if (item === session.item && next === session.upNext?.item) return session;
  return { ...session, item, ...(session.upNext ? { upNext: { ...session.upNext, item: next } } : {}) };
}

async function ask() {
  timer = null;
  const batch = [...waiting].slice(0, 100);
  waiting = new Map([...waiting].slice(100));
  for (const [key] of batch) asks.set(key, (asks.get(key) ?? 0) + 1);
  let answer = null;
  try {
    answer = await api("/v1/titles", { method: "POST", body: { items: batch.map(([, item]) => item) }, retries: 0, label: "Titles" });
  } catch {
    // The titles the Hub gave stay.
  }
  let learned = false;
  batch.forEach(([key], index) => {
    const title = answer?.titles?.[index];
    if (title) {
      known.set(key, title);
      learned = true;
    } else if (!answer?.pending) {
      asks.set(key, MAX_ASKS);
    }
  });
  // Yolo is looking some up: they are asked for again when it had the time.
  if (answer?.pending) setTimeout(() => onLearned(), ASK_AGAIN_MS);
  if (learned) onLearned();
  if (waiting.size) timer ??= setTimeout(ask, 0);
}
