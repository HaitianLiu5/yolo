import { YoloError } from "./errors.js";
import { simplified } from "./simplified.js";
import { formatTimestamp } from "./timestamp.js";

// What a source tells an agent about an item beyond playing it: chapters and
// markers, and details (Agent Note 2026-10-07-remote-mcp-server). Plugins
// fill these in their own terms; these functions give every source the same
// compact shape, so agents pay for few tokens and the core knows no provider.

// "chapter" is a named part of the item; "intro" and "credits" are markers a
// player may skip.
export const CHAPTER_KINDS = Object.freeze(["chapter", "intro", "credits"]);
const KIND_ORDER = Object.freeze({ chapter: 0, intro: 1, credits: 2 });
const MAX_CHAPTERS = 300;
// A chapter whose title names the opening counts as the intro when the source
// has no intro marker.
const OPENING_TITLE = /^\s*(intro(duction)?|opening( (credits|titles))?|op|片头|オープニング)\s*$/i;

const tenths = (value) => Math.round(value * 10) / 10;
const finite = (value) => (value === null || value === undefined || value === "" ? null : (Number.isFinite(Number(value)) ? Number(value) : null));

function text(value, max) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const trimmed = String(value).replace(/\s+/g, " ").trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

/**
 * A source's chapters and markers as [{ start, end, kind, title? }] in
 * seconds, sorted by start. An entry without a usable start, with an end at or
 * before its start, or with a kind Yolo does not know is dropped. A chapter
 * without an end runs to the next chapter, or to `duration`.
 */
export function normalizeChapters(list, { duration = null } = {}) {
  const total = finite(duration) > 0 ? Number(duration) : null;
  const seen = new Set();
  const entries = [];
  for (const entry of Array.isArray(list) ? list : []) {
    if (!entry || typeof entry !== "object") continue;
    const kind = entry.kind == null ? "chapter" : String(entry.kind);
    if (!CHAPTER_KINDS.includes(kind)) continue;
    const start = finite(entry.start);
    if (start === null || start < 0 || (total !== null && start >= total)) continue;
    let end = finite(entry.end);
    if (end !== null && end <= start) continue;
    if (end !== null && total !== null) end = Math.min(end, total);
    const title = text(entry.title, 120);
    const key = `${tenths(start)}\n${kind}\n${title ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({ start: tenths(start), end: end === null ? null : tenths(end), kind, ...(title ? { title } : {}) });
  }
  entries.sort((a, b) => a.start - b.start || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
  const chapters = entries.filter((entry) => entry.kind === "chapter");
  for (const entry of chapters) {
    if (entry.end !== null) continue;
    const next = chapters.find((other) => other.start > entry.start);
    entry.end = next ? next.start : (total !== null ? tenths(total) : null);
  }
  return entries.slice(0, MAX_CHAPTERS);
}

const span = (entry) => `${formatTimestamp(entry.start)}–${entry.end === null ? "?" : formatTimestamp(entry.end)}`;

/**
 * Where a skip goes from `position`: `to` is "intro" (past the intro the
 * position is in), "next_chapter", or "previous_chapter" (the start of this
 * chapter, or of the one before within its first 3 seconds). Returns
 * { position, chapter }; throws not_found when there is nowhere to go.
 */
export function skipTarget(chapters, position, to) {
  const at = Math.max(0, Number(position) || 0);
  const list = Array.isArray(chapters) ? chapters : [];
  if (to === "intro") {
    const markers = list.filter((entry) => entry.kind === "intro" && entry.end !== null);
    const intros = markers.length ? markers : list.filter((entry) => entry.kind === "chapter" && entry.end !== null && OPENING_TITLE.test(entry.title || ""));
    if (!intros.length) throw new YoloError("not_found", "This item has no intro marker or opening chapter");
    const current = intros.find((entry) => entry.start - 2 <= at && at < entry.end);
    if (current) return { position: current.end, chapter: current };
    throw new YoloError("not_found", `Playback is not in the intro now (at ${formatTimestamp(at)}); the intro runs ${intros.slice(0, 3).map(span).join(", ")}`);
  }
  if (to !== "next_chapter" && to !== "previous_chapter") throw new YoloError("invalid_request", "to must be intro, next_chapter, or previous_chapter");
  const parts = list.filter((entry) => entry.kind === "chapter");
  if (!parts.length) throw new YoloError("not_found", "This item has no chapters");
  if (to === "next_chapter") {
    const next = parts.find((entry) => entry.start > at + 1);
    if (!next) throw new YoloError("not_found", "This is the last chapter");
    return { position: next.start, chapter: next };
  }
  let index = -1;
  parts.forEach((entry, i) => {
    if (entry.start <= at + 0.5) index = i;
  });
  const current = parts[index] ?? null;
  if (current && at - current.start > 3) return { position: current.start, chapter: current };
  const previous = parts[index - 1] ?? null;
  return previous ? { position: previous.start, chapter: previous } : { position: 0, chapter: current ?? parts[0] };
}

const MAX_DESCRIPTION = 1500;
const MAX_PEOPLE = 20;

function description(value) {
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (!cleaned) return null;
  if (cleaned.length <= MAX_DESCRIPTION) return cleaned;
  const cut = cleaned.slice(0, MAX_DESCRIPTION);
  const space = cut.lastIndexOf(" ");
  return `${(space > MAX_DESCRIPTION * 0.8 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

function words(value, max, length = 50) {
  if (!Array.isArray(value)) return null;
  const seen = new Set();
  const out = [];
  for (const entry of value) {
    const word = text(entry, length);
    if (!word || seen.has(word.toLowerCase())) continue;
    seen.add(word.toLowerCase());
    out.push(word);
    if (out.length >= max) break;
  }
  return out.length ? out : null;
}

function date(value) {
  const raw = text(value, 40);
  if (!raw) return null;
  const compact = /^(\d{4})(\d{2})(\d{2})$/.exec(raw);
  if (compact) return `${compact[1]}-${compact[2]}-${compact[3]}`;
  const iso = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/.exec(raw);
  if (!iso) return null;
  return [iso[1], iso[2], iso[3]].filter(Boolean).join("-");
}

function people(value) {
  if (!Array.isArray(value)) return null;
  const seen = new Set();
  const out = [];
  for (const person of value) {
    const name = text(person?.name, 100);
    if (!name) continue;
    const role = (text(person.role, 32) || "cast").toLowerCase();
    if (seen.has(`${name}\n${role}`)) continue;
    seen.add(`${name}\n${role}`);
    const character = text(person.character, 100);
    const photo = picture(person.photo);
    const originalName = text(person.originalName, 100);
    out.push({ name, role, ...(character ? { character } : {}), ...(photo ? { photo } : {}), ...(originalName && originalName !== name ? { originalName } : {}) });
    if (out.length >= MAX_PEOPLE) break;
  }
  return out.length ? out : null;
}

function ratings(value) {
  if (!Array.isArray(value)) return null;
  const out = value.map((rating) => {
    const score = finite(rating?.value);
    if (score === null) return null;
    const max = finite(rating.max);
    const source = text(rating.source, 40);
    return { value: tenths(score), ...(max > 0 ? { max } : {}), ...(source ? { source } : {}) };
  }).filter(Boolean).slice(0, 4);
  return out.length ? out : null;
}

const count = (value) => (finite(value) !== null && Number(value) >= 0 ? Math.floor(Number(value)) : null);

function series(value) {
  if (!value || typeof value !== "object") return null;
  const out = {};
  const title = text(value.title, 200);
  const episodeTitle = text(value.episodeTitle, 200);
  if (title) out.title = title;
  if (count(value.season) !== null) out.season = count(value.season);
  if (count(value.episode) !== null) out.episode = count(value.episode);
  if (episodeTitle) out.episodeTitle = episodeTitle;
  return Object.keys(out).length ? out : null;
}

function stats(value) {
  if (!value || typeof value !== "object") return null;
  const out = {};
  for (const [key, number] of Object.entries(value)) {
    if (!/^[a-z]{1,20}$/.test(key) || count(number) === null) continue;
    out[key] = count(number);
    if (Object.keys(out).length >= 6) break;
  }
  return Object.keys(out).length ? out : null;
}

function progress(value) {
  if (!value || typeof value !== "object") return null;
  const position = finite(value.position);
  const out = {};
  if (position !== null && position > 0) out.position = Math.round(position);
  if (typeof value.watched === "boolean") out.watched = value.watched;
  return Object.keys(out).length ? out : null;
}

const url = (value) => {
  const raw = text(value, 2000);
  return raw && /^https?:\/\//i.test(raw) ? raw : null;
};

// A picture (Agent Note 2026-10-25-metadata-plugins): an http(s) image, or
// a library item's artwork path, which screens load with their credential.
const ARTWORK = /^\/v1\/library\/items\/[^/?#\s]+\/artwork(\?variant=[a-z][a-z0-9-]{0,31})?$/;
function picture(value) {
  const raw = text(value, 2000);
  if (!raw) return null;
  return /^https?:\/\//i.test(raw) || ARTWORK.test(raw) ? raw : null;
}

function show(value) {
  if (!value || typeof value !== "object") return null;
  const out = {};
  const title = text(value.title, 200);
  if (title) out.title = title;
  const about = description(value.description);
  if (about) out.description = about;
  if (count(value.year) > 1800) out.year = count(value.year);
  const poster = picture(value.poster);
  if (poster) out.poster = poster;
  return out.title ? out : null;
}

function upload(value) {
  if (!value || typeof value !== "object") return null;
  const out = {
    title: text(value.title, 300),
    description: description(value.description),
    channel: text(value.channel, 100),
    date: date(value.date),
    url: url(value.url),
    stats: stats(value.stats),
  };
  const kept = Object.fromEntries(Object.entries(out).filter(([, field]) => field !== null));
  return Object.keys(kept).length ? kept : null;
}

// External ids by the plugins' own names, such as { db: "tv/1234" }.
function ids(value) {
  if (!value || typeof value !== "object") return null;
  const out = {};
  for (const [key, id] of Object.entries(value)) {
    const named = text(id, 100);
    if (!/^[a-z][a-z0-9-]{0,31}$/.test(key) || !named) continue;
    out[key] = named;
    if (Object.keys(out).length >= 10) break;
  }
  return Object.keys(out).length ? out : null;
}

function candidate(value) {
  if (!value || typeof value !== "object") return null;
  const id = text(value.id, 200);
  const title = text(value.title, 200);
  if (!id || !title) return null;
  const confidence = finite(value.confidence);
  return {
    ...(text(value.plugin, 64) ? { plugin: text(value.plugin, 64) } : {}),
    id,
    kind: text(value.kind, 32) ?? "video",
    title,
    ...(count(value.year) > 1800 ? { year: count(value.year) } : {}),
    ...(count(value.season) !== null ? { season: count(value.season) } : {}),
    ...(count(value.episode) !== null ? { episode: count(value.episode) } : {}),
    ...(text(value.episodeTitle, 200) ? { episodeTitle: text(value.episodeTitle, 200) } : {}),
    confidence: confidence === null ? 0 : Math.round(Math.min(1, Math.max(0, confidence)) * 100) / 100,
  };
}

// What a game or another dated event is (Agent Note 2026-11-06-event-libraries).
const EVENT_STATUSES = Object.freeze(["upcoming", "live", "ended"]);
function eventInfo(value) {
  if (!value || typeof value !== "object" || !EVENT_STATUSES.includes(value.status)) return null;
  const sides = (Array.isArray(value.sides) ? value.sides : []).slice(0, 8).flatMap((side) => {
    const name = text(side?.name, 100);
    const score = typeof side?.score === "number" ? finite(side.score) : text(side?.score, 20);
    return name ? [{ name, ...(score !== null && score !== undefined ? { score } : {}) }] : [];
  });
  const fields = {
    status: value.status,
    startsAt: text(value.startsAt, 40),
    competition: text(value.competition, 100),
    progress: text(value.progress, 40),
    sides: sides.length ? sides : null,
  };
  return Object.fromEntries(Object.entries(fields).filter(([, field]) => field !== null && field !== undefined));
}

// How the item's details were matched to a work: which plugin and record,
// how sure, whether the owner chose it, and what is left to choose from.
function metadata(value) {
  if (!value || typeof value !== "object") return null;
  const out = {};
  const plugin = text(value.plugin, 64);
  const id = text(value.id, 200);
  if (plugin) out.plugin = plugin;
  if (id) out.id = id;
  const confidence = finite(value.confidence);
  if (confidence !== null) out.confidence = Math.round(Math.min(1, Math.max(0, confidence)) * 100) / 100;
  if (value.origin === "auto" || value.origin === "owner") out.origin = value.origin;
  if (value.from === "model" || value.from === "records") out.from = value.from;
  if (Array.isArray(value.candidates)) {
    const list = value.candidates.map(candidate).filter(Boolean).slice(0, 8);
    if (list.length) out.candidates = list;
  }
  // Every source whose data the details show, with the notice its terms ask for.
  if (Array.isArray(value.attributions)) {
    const notices = [];
    for (const entry of value.attributions) {
      const notice = text(entry?.text, 300);
      const link = url(entry?.url);
      if (notice && !notices.some((other) => other.text === notice)) notices.push({ text: notice, ...(link ? { url: link } : {}) });
      if (notices.length >= 5) break;
    }
    if (notices.length) out.attributions = notices;
  }
  return Object.keys(out).length ? out : null;
}

/**
 * A source's details as one compact object, with only the fields that have a
 * value: { title, kind, description, date, year, duration, people, genres,
 * tags, ratings, contentRating, series, studio, language, url, stats,
 * progress, event }. `fallback` ({ title, duration } from describe()) fills a source
 * that offers no details, or leaves them out.
 */
export function normalizeDetails(raw, fallback = {}) {
  const source = raw && typeof raw === "object" ? raw : {};
  const when = date(source.date);
  const year = count(source.year) || (when ? Number(when.slice(0, 4)) : null);
  const duration = finite(source.duration) > 0 ? Math.round(Number(source.duration)) : (finite(fallback?.duration) > 0 ? Math.round(Number(fallback.duration)) : null);
  const fields = {
    title: text(source.title, 300) ?? text(fallback?.title, 300),
    kind: text(source.kind, 32),
    description: description(source.description),
    date: when,
    year,
    duration,
    people: people(source.people),
    genres: words(source.genres, 10),
    tags: words(source.tags, 15),
    ratings: ratings(source.ratings),
    contentRating: text(source.contentRating, 20),
    series: series(source.series),
    studio: text(source.studio, 100),
    language: text(source.language, 20),
    url: url(source.url),
    stats: stats(source.stats),
    progress: progress(source.progress),
    poster: picture(source.poster),
    backdrop: picture(source.backdrop),
    still: picture(source.still),
    show: show(source.show),
    upload: upload(source.upload),
    ids: ids(source.ids),
    metadata: metadata(source.metadata),
    event: eventInfo(source.event),
  };
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== null && value !== undefined));
}

// Kinds whose source describes the work itself, such as a library's film.
export const WORK_KINDS = Object.freeze(["movie", "show", "season", "episode", "event"]);
// Kinds no film or show database describes, which are not looked up at all.
const UNMATCHED_KINDS = Object.freeze(["event"]);
export const isUnmatched = (details) => UNMATCHED_KINDS.includes(details?.kind);
// What describes the copy the owner plays, never the work: always the source's.
const COPY_FIELDS = Object.freeze(["duration", "url", "stats", "progress"]);
// What a matched upload takes from the work.
const WORK_FIELDS = Object.freeze([
  "description", "date", "year", "people", "genres", "ratings", "contentRating", "series", "studio", "language",
  "poster", "backdrop", "still", "show", "ids",
]);
const PICTURES = Object.freeze(["poster", "backdrop", "still"]);

/** How Yolo titles an episode, as a library source titles one: "Show S1E8 — Title". */
export function workTitle(details) {
  const series = details?.series;
  if ((details?.kind === "episode" || series?.episode != null) && series?.title && series.season != null && series.episode != null) {
    return `${series.title} S${series.season}E${series.episode}${series.episodeTitle ? ` — ${series.episodeTitle}` : ""}`;
  }
  return details?.title ?? null;
}

const has = (value) => value !== null && value !== undefined && !(Array.isArray(value) && !value.length);

// A person's names, without case, accents, spaces, or punctuation: the one
// shown, and the one they go by in their own language.
const personNames = (person) => [person.name, person.originalName].filter(Boolean)
  .map((name) => name.normalize("NFKD").toLowerCase().replace(/[\p{M}\s\p{P}]+/gu, "")).filter(Boolean);

/**
 * `people` with the photos `from` has for the same persons, by either of
 * their names, so a library's "Tony Leung" finds the photo a database keeps
 * under 梁朝伟. Someone whose photo is known keeps it.
 */
export function withPhotos(people, from) {
  if (!Array.isArray(people) || !Array.isArray(from)) return people;
  const photos = new Map();
  for (const person of from) {
    if (!person.photo) continue;
    for (const name of personNames(person)) if (!photos.has(name)) photos.set(name, person.photo);
  }
  return people.map((person) => {
    const photo = person.photo ?? personNames(person).map((name) => photos.get(name)).find(Boolean);
    return photo ? { ...person, photo } : person;
  });
}

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

// Chinese in any script or region but these is Simplified.
const TRADITIONAL_TAG = /^zh-(hant|tw|hk|mo)\b/i;

// How well someone who reads `language` reads `value`, by its script: 2 when
// it is written for them, 1 for Chinese in Traditional characters when they
// read Simplified, which inScript() turns into theirs, and 0 otherwise.
// Only the languages a screen can show are judged; for others nothing is.
function reading(value, language) {
  const words = String(value ?? "");
  const tag = String(language ?? "");
  const base = tag.split("-")[0].toLowerCase();
  if (base === "en") return /\p{Script=Latin}/u.test(words) && !CJK.test(words) ? 2 : 0;
  if (base !== "zh" || !/\p{Script=Han}/u.test(words) || /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(words)) return 0;
  return TRADITIONAL_TAG.test(tag) || simplified(words) === words ? 2 : 1;
}

/**
 * Whether `value` is written for someone who reads `language`: enough to tell
 * a translation from a title a database had none for.
 */
export const writtenIn = (value, language) => reading(value, language) === 2;

/** `value` in the characters `language` is written in: Traditional Chinese in Simplified for a reader of that, anything else as it is. */
export const inScript = (value, language) => (reading(value, language) === 1 ? simplified(value) : value);

/**
 * An item's details with every text about the work in the characters
 * `language` is written in (inScript()). The upload's own facts stay as its
 * site has them.
 */
export function detailsInScript(details, language) {
  if (!details || !language) return details;
  const each = (target, keys) => {
    if (!target) return target;
    const out = { ...target };
    for (const key of keys) {
      if (typeof out[key] === "string") out[key] = inScript(out[key], language);
      else if (Array.isArray(out[key])) out[key] = out[key].map((entry) => (typeof entry === "string" ? inScript(entry, language) : entry));
    }
    return out;
  };
  const out = each(details, ["title", "description", "genres", "tags", "studio"]);
  if (out.series) out.series = each(out.series, ["title", "episodeTitle"]);
  if (out.show) out.show = each(out.show, ["title", "description"]);
  if (out.people) out.people = out.people.map((person) => each(person, ["name", "character"]));
  return out;
}

/**
 * A work's details as those of a whole film or show, when the item is one.
 * The plugins that only know a show around its episodes, or call every whole
 * work a film, describe it in their own shape: its title and synopsis are
 * then under `show`, beside which a show would describe itself twice.
 */
export function asWhole(work, kind) {
  if (!work || (kind !== "show" && kind !== "movie")) return work;
  const { series, show, ...own } = work;
  const whole = {
    ...own,
    kind,
    title: own.title ?? show?.title ?? series?.title,
    description: own.description ?? show?.description,
    year: own.year ?? show?.year,
    poster: own.poster ?? show?.poster,
  };
  return Object.fromEntries(Object.entries(whole).filter(([, value]) => has(value)));
}

// What a database calls an episode it has no name for in a language.
const NUMBERED_EPISODE = /^(第\s*\d+\s*[集话話回]|episode\s+\d+)$/i;

/**
 * `details` in `language` where `work`, the same work as a database
 * describes it, has the words: titles, synopses, genres, and people's names.
 * What is already in that language stays, and so does what `work` has no
 * translation of, so nothing is lost; Simplified Chinese comes before
 * Traditional (Agent Note 2026-10-25-metadata-plugins).
 */
export function inLanguage(details, work, language) {
  if (!language || !details || !work) return details;
  const reads = (value) => reading(value, language);
  const pick = (own, other) => (other && reads(other) > reads(own) ? other : own);
  const out = { ...details };
  const set = (target, key, value) => {
    if (value !== undefined && value !== null) target[key] = value;
  };
  if (details.series && work.series) {
    const episodeTitle = NUMBERED_EPISODE.test(work.series.episodeTitle ?? "") && details.series.episodeTitle ? null : work.series.episodeTitle;
    out.series = { ...details.series };
    set(out.series, "title", pick(details.series.title, work.series.title));
    set(out.series, "episodeTitle", pick(details.series.episodeTitle, episodeTitle));
  }
  if (details.show && work.show) {
    out.show = { ...details.show };
    set(out.show, "title", pick(details.show.title, work.show.title));
    set(out.show, "description", pick(details.show.description, work.show.description));
  }
  // A library titles an episode with its show and number (workTitle()).
  if (details.series && details.title === workTitle(details)) set(out, "title", workTitle(out));
  else if (details.kind === work.kind && !(NUMBERED_EPISODE.test(work.title ?? "") && details.title)) set(out, "title", pick(details.title, work.title));
  if (details.kind === work.kind) set(out, "description", pick(details.description, work.description));
  const best = (genres) => Math.max(0, ...(genres ?? []).map(reads));
  const genres = best(work.genres) > best(details.genres) ? work.genres : details.genres;
  // One a database has no translation of would stand out among the rest.
  if (best(genres)) out.genres = genres.filter(reads);
  const people = peopleInLanguage(details.people, work.people, { reads, pick });
  if (people) out.people = people;
  return out;
}

// An episode's title as workTitle() writes it.
const TITLED_EPISODE = /^.+ S\d+E\d+(?: — (.+))?$/;

/**
 * The title a list shows for an item in `language`: { title, episodeTitle? }
 * from `work`, or null when the item's own `title` is already in it or the
 * work has none in it. A listed item has one title, so an episode's keeps
 * its own name after the translated show when a database has only a number.
 */
export function titleIn({ title, kind = null } = {}, work, language) {
  if (!language || !work || !title || kind === "season") return null;
  const series = work.series;
  const better = (name) => reading(name, language) > reading(title, language);
  if (kind === "show") {
    const name = work.show?.title ?? series?.title ?? work.title;
    return better(name) ? { title: name } : null;
  }
  if (series?.title && series.season != null && series.episode != null) {
    const own = TITLED_EPISODE.exec(title)?.[1] ?? null;
    const name = series.episodeTitle && !(own && NUMBERED_EPISODE.test(series.episodeTitle)) ? series.episodeTitle : own;
    const shown = workTitle({ kind: "episode", series: { ...series, episodeTitle: name } });
    return better(shown) ? { title: shown, ...(name ? { episodeTitle: name } : {}) } : null;
  }
  return better(work.title) ? { title: work.title } : null;
}

// A person the work knows by either name takes its name for them; when it
// knows none of them, as with names in a script it does not give, and they
// are all in another language, its own list stands in.
function peopleInLanguage(own, work, { reads, pick }) {
  if (!own?.length || !work?.length) return own;
  const known = new Map();
  for (const person of work) for (const name of personNames(person)) if (!known.has(name)) known.set(name, person);
  let matched = false;
  const people = own.map((person) => {
    const other = personNames(person).map((name) => known.get(name)).find(Boolean);
    if (!other) return person;
    matched = true;
    const name = pick(person.name, other.name);
    const character = pick(person.character, other.character);
    return {
      ...person, name,
      ...(name !== person.name ? { originalName: person.originalName ?? person.name } : {}),
      ...(character ? { character } : {}),
    };
  });
  if (matched || own.some((person) => person.role === "channel" || reads(person.name)) || !work.some((person) => reads(person.name))) return people;
  return work;
}

/**
 * The source's details with the metadata of the work an item was matched to
 * (Agent Note 2026-10-25-metadata-plugins, "Merging with the source"), both
 * as normalizeDetails() gives them. `metadata` is { details, from, match }:
 * the work's details as the metadata plugins gave them, merged in load
 * order; "records" when a plugin described the work, "model" when only the
 * model identified it; and how it was matched. A source that describes the
 * work keeps every field it has and gains the rest; an upload takes the
 * work's fields and keeps its own under `upload`; an identity alone changes
 * only the names. The copy's own fields (duration, url, stats, progress) are
 * always the source's. With `language`, the one a screen shows, the work's
 * words in it replace a source's in another (inLanguage()).
 */
export function mergeDetails(source, metadata, { language = null } = {}) {
  const own = source && typeof source === "object" ? source : {};
  if (!metadata || typeof metadata !== "object") return own;
  const work = asWhole(metadata.details && typeof metadata.details === "object" ? metadata.details : {}, own.kind);
  const match = metadata.match ?? null;
  const merged = { ...own };
  if (WORK_KINDS.includes(own.kind)) {
    for (const [key, value] of Object.entries(work)) {
      if (COPY_FIELDS.includes(key) || key === "title" || key === "kind" || !has(value)) continue;
      if (!has(merged[key])) merged[key] = value;
      else if (key === "series") merged.series = { ...value, ...merged.series };
      else if (key === "ids") merged.ids = { ...value, ...merged.ids };
    }
    merged.people = withPhotos(merged.people, work.people);
    if (!has(merged.people)) delete merged.people;
    Object.assign(merged, inLanguage(merged, work, language));
  } else if (work.kind === "episode" || work.kind === "movie") {
    const channel = (own.people ?? []).find((person) => person.role === "channel")?.name;
    const kept = { title: own.title, description: own.description, channel, date: own.date, url: own.url, stats: own.stats };
    const copy = Object.fromEntries(Object.entries(kept).filter(([, value]) => has(value)));
    if (metadata.from === "model") {
      merged.kind = work.kind;
      if (work.series) merged.series = work.series;
      merged.title = workTitle(work) ?? own.title;
      if (Object.keys(copy).length) merged.upload = { title: own.title };
    } else {
      for (const key of [...WORK_FIELDS, ...PICTURES]) {
        if (has(work[key])) merged[key] = work[key];
        else if (key !== "people") delete merged[key];
      }
      if (!has(work.people)) delete merged.people;
      if (!has(work.description)) delete merged.description;
      merged.kind = work.kind;
      merged.title = workTitle(work) ?? own.title;
      if (Object.keys(copy).length) merged.upload = copy;
      delete merged.tags;
    }
  }
  // The other name only finds photos; nothing shows it.
  if (merged.people) merged.people = merged.people.map(({ originalName: _, ...person }) => person);
  if (match) merged.metadata = match;
  return normalizeDetails(merged);
}
