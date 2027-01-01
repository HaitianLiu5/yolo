import { isFinished } from "@useyolo/core";
import { silentLogger } from "./log.js";

// The home's large picture and the rows drawn from the owner's own libraries
// (Agent Note 2027-01-01-home-recommendations): what was added last, what is
// like something watched, and what suits what a profile watches. The control
// plane sends the profile's plays with each request and nothing about them is
// kept; the node reads its libraries, scores what was not started by what it
// shares with what was (genres, directors, cast), and answers finished rows,
// so every screen draws the same home. No model and no other service is asked.

const DAY_MS = 86_400_000;
const PAGE = 200;
// The newest of each library: enough for a home, and a bound on the reading.
const MAX_PER_LIBRARY = 1_000;
const CATALOG_FRESH_MS = 10 * 60_000;

// A play says something past a fifth of its length or five minutes.
const COUNTS_AFTER_SHARE = 0.2;
const COUNTS_AFTER_SECONDS = 300;
const UNKNOWN_SHARE = 0.5;
const TASTE_HALF_LIFE_MS = 60 * DAY_MS;
// What the library itself marks as watched, with no word of when.
const MARKED_WEIGHT = 0.15;

// What two titles share weighs by how rare it is in the library, up to a
// point: one actor in common does not outweigh every genre.
const PART_WEIGHTS = Object.freeze({ series: 1.6, genre: 1.5, director: 1.1, cast: 0.7 });
const RAREST = 5;
const MAX_CAST = 10;
// A title with little said about it is not wholly like every other of its genre.
const MIN_LENGTH = 4;

const SCORE = Object.freeze({ taste: 0.7, rating: 0.15, added: 0.1, day: 0.04 });
const ADDED_HALF_LIFE_MS = 30 * DAY_MS;
const UNRATED = 0.6;

const RECENT_WITHIN_MS = 120 * DAY_MS;
const HERO_RECENT_WITHIN_MS = 30 * DAY_MS;
const LIKE_AT_LEAST = 0.33;
// The large picture names one title watched, which has to be plain to see.
const REASON_AT_LEAST = 0.4;
// Two titles this alike are of one series or nearly: one is enough to see at a
// glance, so the others come after the rest of what suits.
const SAME_KIND = 0.55;
const MAX_LIKE_ROWS = 2;
const MAX_GENRE_ROWS = 2;
// A shorter row says nothing the Movies and TV Shows rows do not.
const MIN_ROW = 4;
const LIMITS = Object.freeze({ hero: 5, recent: 20, picks: 20, like: 15, genre: 20 });

const names = (list, max) => (Array.isArray(list) ? list : []).filter((name) => typeof name === "string" && name).slice(0, max);

// The same item scores a little differently each day, so a home is not the
// same five titles for a month.
function dayJitter(id, day) {
  let hash = 2166136261;
  for (const character of `${day}:${id}`) hash = Math.imul(hash ^ character.codePointAt(0), 16777619);
  return ((hash ^ (hash >>> 15)) >>> 0) / 2 ** 32;
}

// What a title shares with the others of its series: "Name" of "Name: Part",
// "Name 2", and "Name and the Something".
const seriesOf = (title) => String(title ?? "").toLowerCase().split(/\s*[:：]\s*|\s[-–—]\s|\sand the\s/)[0]
  .replace(/\s*\(\d{4}\)$/, "").replace(/\s+(?:\d{1,2}|[ivx]+)$/, "").trim();

function partsOf({ title, about }) {
  const people = Array.isArray(about?.people) ? about.people.filter((person) => typeof person?.name === "string") : [];
  const named = (role) => people.filter((person) => (person.role ?? "cast") === role).map((person) => person.name);
  const series = seriesOf(title);
  return [
    ...(series ? [{ key: `series:${series}`, weight: PART_WEIGHTS.series }] : []),
    ...names(about?.genres, 6).map((name) => ({ key: `genre:${name.toLowerCase()}`, weight: PART_WEIGHTS.genre })),
    ...names(named("director"), 2).map((name) => ({ key: `director:${name.toLowerCase()}`, weight: PART_WEIGHTS.director })),
    ...names(named("cast"), MAX_CAST).map((name) => ({ key: `cast:${name.toLowerCase()}`, weight: PART_WEIGHTS.cast })),
  ];
}

function unit(vector, atLeast = 0) {
  const length = Math.max(atLeast, Math.sqrt([...vector.values()].reduce((sum, value) => sum + value * value, 0)));
  return length > 0 ? new Map([...vector].map(([key, value]) => [key, value / length])) : new Map();
}

function likeness(left, right) {
  let sum = 0;
  for (const [key, value] of left) sum += value * (right.get(key) ?? 0);
  return sum;
}

/**
 * Each title with its parts as a unit vector, a part weighing by how few
 * titles have it. One no other title has says nothing of what is alike, and
 * would only make the title look unlike everything.
 */
function withVectors(items) {
  const parts = items.map(partsOf);
  const having = new Map();
  for (const list of parts) for (const { key } of list) having.set(key, (having.get(key) ?? 0) + 1);
  return items.map((item, index) => ({
    item,
    vector: unit(new Map(parts[index].filter(({ key }) => having.get(key) > 1)
      .map(({ key, weight }) => [key, weight * Math.log(1 + items.length / Math.max(RAREST, having.get(key)))])), MIN_LENGTH),
  }));
}

function playWeight(play, now) {
  const share = play.watched ? 1 : play.duration > 0 ? Math.min(1, play.position / play.duration) : UNKNOWN_SHARE;
  if (share < COUNTS_AFTER_SHARE && play.position < COUNTS_AFTER_SECONDS) return 0;
  return share * 2 ** (-Math.max(0, now - play.at) / TASTE_HALF_LIFE_MS);
}

// Alike enough to say so: by what they are, not by one actor in both.
const KINDRED = /^(?:series|genre):/;
const likeWatched = (seed, title) => ([...seed.vector.keys()].some((key) => KINDRED.test(key) && title.vector.has(key)) ? likeness(seed.vector, title.vector) : 0);

/** The same titles, each that is nearly another before it moved behind the rest. */
function varied(titles) {
  const first = [];
  const after = [];
  for (const title of titles) (first.some((other) => likeness(other.vector, title.vector) >= SAME_KIND) ? after : first).push(title);
  return [...first, ...after];
}

const startedHere = (item) => Boolean(item.watched || item.resumeAt || item.watchedEpisodes > 0);

/**
 * The home built from `items` (library items with `about`) for a profile's
 * `plays`, newest first: `{ key, show, position, duration, at, watched }`,
 * `show` being the key of the show an episode is of. `hidden` holds keys the
 * profile is not interested in.
 */
export function buildHome(items, { plays = [], hidden = [], now = Date.now() } = {}) {
  const titles = withVectors(items);
  const byId = new Map(titles.map((title) => [title.item.id, title]));

  const started = new Set();
  const weights = new Map();
  const seeds = [];
  for (const play of plays) {
    const id = byId.has(play.key) ? play.key : play.show;
    if (!byId.has(id)) continue;
    started.add(id);
    const weight = playWeight(play, now);
    if (!weight) continue;
    if (!weights.has(id)) seeds.push(byId.get(id));
    weights.set(id, (weights.get(id) ?? 0) + weight);
  }
  const taste = new Map();
  for (const { item, vector } of titles) {
    // A long show is one taste, not one for each of its episodes.
    const weight = Math.min(2, weights.get(item.id) ?? (startedHere(item) ? MARKED_WEIGHT : 0));
    if (weight) for (const [key, value] of vector) taste.set(key, (taste.get(key) ?? 0) + weight * value);
  }
  const wanted = unit(taste);

  const refused = new Set(hidden);
  const day = Math.floor(now / DAY_MS);
  const added = ({ item }) => Number(item.about?.addedAt) || 0;
  const scored = titles.filter(({ item }) => !started.has(item.id) && !startedHere(item) && !refused.has(item.id)).map((title) => {
    const rating = Number(title.item.about?.rating);
    return {
      ...title,
      score: SCORE.taste * likeness(wanted, title.vector)
        + SCORE.rating * (rating > 0 ? rating / 10 : UNRATED)
        + SCORE.added * (added(title) ? 2 ** (-Math.max(0, now - added(title)) / ADDED_HALF_LIFE_MS) : 0)
        + SCORE.day * dayJitter(title.item.id, day),
    };
  }).sort((left, right) => right.score - left.score);

  const inVariety = varied(scored);

  // Why a title is here: the one watched it is most like, else the genre of
  // it that says most for this profile, rather than one half the library has.
  const genreOf = ({ item, vector }) => names(item.about?.genres, 6)
    .map((name) => ({ name, weight: (wanted.get(`genre:${name.toLowerCase()}`) ?? 0) * (vector.get(`genre:${name.toLowerCase()}`) ?? 0) }))
    .sort((left, right) => right.weight - left.weight)[0] ?? null;
  function whyOf(title) {
    const [best] = seeds.map((seed) => ({ seed, like: likeWatched(seed, title) })).sort((left, right) => right.like - left.like);
    if (best?.like >= REASON_AT_LEAST) return { kind: "like", id: best.seed.item.id, title: best.seed.item.title };
    const genre = genreOf(title);
    return genre?.weight > 0 ? { kind: "genre", genre: genre.name } : null;
  }

  const recent = scored.filter((title) => added(title) && now - added(title) <= RECENT_WITHIN_MS).sort((left, right) => added(right) - added(left));

  // The large picture turns between what suits the profile and what is new.
  const pictured = (title) => Boolean(title.item.backdrop);
  const hero = [];
  const shown = new Set();
  const lines = [
    inVariety.filter(pictured).map((title) => ({ title, why: whyOf(title) })),
    recent.filter((title) => pictured(title) && now - added(title) <= HERO_RECENT_WITHIN_MS).map((title) => ({ title, why: { kind: "recent" } })),
  ];
  for (let turn = 0; hero.length < LIMITS.hero && lines.some((line) => line.length); turn += 1) {
    const next = lines[turn % lines.length].shift();
    if (!next || shown.has(next.title.item.id) || hero.some(({ title }) => likeness(title.vector, next.title.vector) >= SAME_KIND)) continue;
    shown.add(next.title.item.id);
    hero.push(next);
  }

  // Each title is in one of the rows below; what was added last may be in both.
  const take = (titlesInOrder, limit) => {
    const row = titlesInOrder.filter(({ item }) => !shown.has(item.id)).slice(0, limit);
    if (row.length < MIN_ROW) return [];
    for (const { item } of row) shown.add(item.id);
    return row;
  };
  const likeRows = [];
  for (const seed of seeds) {
    if (likeRows.length >= MAX_LIKE_ROWS) break;
    const alike = scored.map((title) => ({ ...title, like: likeWatched(seed, title) }))
      .filter(({ like }) => like >= LIKE_AT_LEAST).sort((left, right) => right.like - left.like);
    const row = take(alike, LIMITS.like);
    if (row.length) likeRows.push({ id: `like:${seed.item.id}`, role: "like", why: { kind: "like", id: seed.item.id, title: seed.item.title }, items: row });
  }
  // Without a play to go by, the order would be the library's ratings: not
  // something to call the owner's.
  const picks = wanted.size ? take(inVariety, LIMITS.picks) : [];
  const genres = new Map();
  for (const title of inVariety) {
    for (const name of names(title.item.about?.genres, 6)) {
      const key = name.toLowerCase();
      const genre = genres.get(key) ?? { name, weight: wanted.get(`genre:${key}`) ?? 0, titles: [] };
      genre.titles.push(title);
      genres.set(key, genre);
    }
  }
  const genreRows = [];
  for (const { name, titles: ofGenre } of [...genres.values()].sort((left, right) => right.weight - left.weight || right.titles.length - left.titles.length)) {
    if (genreRows.length >= MAX_GENRE_ROWS) break;
    const row = take(ofGenre, LIMITS.genre);
    if (row.length) genreRows.push({ id: `genre:${name.toLowerCase()}`, role: "genre", genre: name, items: row });
  }

  const card = ({ item }) => {
    const { about, backdrop: _backdrop, ...fields } = item;
    return { ...fields, ...(about?.addedAt ? { addedAt: about.addedAt } : {}) };
  };
  const large = ({ title: { item }, why }) => ({
    ...card({ item }),
    backdrop: item.backdrop,
    description: item.about?.description ?? null,
    genres: names(item.about?.genres, 3),
    rating: Number(item.about?.rating) > 0 ? Number(item.about.rating) : null,
    contentRating: item.about?.contentRating ?? null,
    why,
  });
  const rows = [
    ...(recent.length >= MIN_ROW ? [{ id: "recent", role: "recent", items: recent.slice(0, LIMITS.recent) }] : []),
    ...(picks.length ? [{ id: "picks", role: "picks", items: picks }] : []),
    ...likeRows,
    ...genreRows,
  ];
  return { hero: hero.map(large), rows: rows.map((row) => ({ ...row, items: row.items.map(card) })) };
}

/**
 * `sources` is the source registry; `listed` puts the works metadata plugins
 * matched into a page of library items, as listings show them.
 */
export function createHome({ sources, listed = (items) => items, logger = silentLogger }) {
  let catalog = null;
  let reading = null;

  async function readLibrary(library) {
    const items = [];
    while (items.length < MAX_PER_LIBRARY) {
      const page = await sources.items(library.id, { offset: items.length, limit: PAGE, full: true });
      items.push(...await listed(page.items));
      if (page.items.length < PAGE || (page.total != null && items.length >= page.total)) break;
    }
    return items;
  }

  // A library that cannot be read now leaves the others; a catalog with one
  // missing is read again at the next request.
  async function read() {
    const { libraries, unavailable = [] } = await sources.libraries();
    const results = await Promise.allSettled(libraries.filter(({ type }) => type === "movie" || type === "show").map(readLibrary));
    const failed = results.filter((result) => result.status === "rejected");
    for (const { reason } of failed) logger.warn?.({ err: reason?.message }, "Could not read a library for the home");
    const items = new Map(results.flatMap((result) => (result.status === "fulfilled" ? result.value : [])).map((item) => [item.id, item]));
    if (failed.length || unavailable.length) {
      if (!items.size && catalog) return catalog;
      return { at: 0, items: [...items.values()] };
    }
    return { at: Date.now(), items: [...items.values()] };
  }

  function refresh() {
    reading ??= read().then((value) => {
      catalog = value;
      return value;
    }).finally(() => {
      reading = null;
    });
    return reading;
  }

  return {
    /** The home for a profile's plays; a catalog a while old answers at once and is read again behind. */
    async rows({ plays, hidden } = {}) {
      if (catalog && Date.now() - catalog.at > CATALOG_FRESH_MS) {
        void refresh().catch((error) => logger.warn?.({ err: error.message }, "Could not read the libraries for the home"));
      }
      const { items } = catalog ?? await refresh();
      return buildHome(items, {
        plays: (Array.isArray(plays) ? plays : []).filter((play) => typeof play?.key === "string").map((play) => ({
          key: play.key, show: typeof play.show === "string" ? play.show : null,
          position: Number(play.position) || 0, duration: Number(play.duration) || 0, at: Number(play.at) || 0,
          watched: Boolean(play.watched) || isFinished(Number(play.position) || 0, Number(play.duration) || 0),
        })),
        hidden: names(hidden, 1_000),
      });
    },
  };
}
