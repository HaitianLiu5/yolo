import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

// The rest of the fake Plex's library: enough made-up films and shows, with
// genres, casts, and dates, for a home to recommend from (Agent Note
// 2027-01-01-home-recommendations). Their pictures are ffmpeg gradients.

const run = promisify(execFile);
const DAY_S = 86_400;

// Title, year, days since it was added, rating, genres, director, cast.
const MOVIES = [
  ["The Ninth Orbit", 2023, 2, 8.4, ["Science Fiction", "Drama"], "Ang Lee", ["Ida Voss", "Tom Arkwright"]],
  ["Signal Lost", 2021, 5, 7.9, ["Science Fiction", "Thriller"], "Mara Quill", ["Ida Voss", "Ben Osei"]],
  ["Glass Harbor", 2022, 9, 7.2, ["Drama", "Romance"], "Ang Lee", ["Lena Park", "Tom Arkwright"]],
  ["A Quiet Ledger", 2019, 14, 7.5, ["Crime", "Drama"], "Jon Hale", ["Ben Osei", "Ruth Amadi"]],
  ["Paper Comets", 2024, 20, 8.0, ["Animation", "Family", "Science Fiction"], "Yuki Tan", ["Lena Park"]],
  ["Last Train to Oran", 2018, 27, 7.7, ["Crime", "Thriller"], "Jon Hale", ["Ruth Amadi", "Carl Winter"]],
  ["Deep Field", 2020, 33, 8.2, ["Science Fiction", "Adventure"], "Mara Quill", ["Ida Voss", "Carl Winter"]],
  ["The Cartographer", 2017, 41, 6.9, ["Adventure", "History"], "Elin Dahl", ["Tom Arkwright"]],
  ["Night Market", 2022, 48, 7.1, ["Comedy", "Romance"], "Yuki Tan", ["Lena Park", "Ben Osei"]],
  ["Cold Reading", 2016, 55, 6.8, ["Thriller", "Mystery"], "Jon Hale", ["Ruth Amadi"]],
  ["Eleven Moons", 2015, 63, 7.6, ["Science Fiction", "Mystery"], "Mara Quill", ["Ben Osei", "Lena Park"]],
  ["Salt Road", 2014, 70, 7.3, ["Drama", "History"], "Elin Dahl", ["Carl Winter", "Ruth Amadi"]],
  ["Two Left Feet", 2021, 82, 6.5, ["Comedy"], "Sam Brill", ["Tom Arkwright"]],
  ["The Understudy", 2023, 90, 7.0, ["Comedy", "Drama"], "Sam Brill", ["Lena Park"]],
  ["Gravity Well", 2013, 150, 7.8, ["Science Fiction", "Thriller"], "Mara Quill", ["Ida Voss"]],
  ["Harvest Line", 2012, 170, 6.7, ["Drama"], "Elin Dahl", ["Ruth Amadi"]],
  ["Switchback", 2020, 190, 7.4, ["Crime", "Thriller"], "Jon Hale", ["Carl Winter", "Ben Osei"]],
  ["Slow Tide", 2011, 220, 6.6, ["Romance", "Drama"], "Ang Lee", ["Lena Park"]],
  ["Robot Summer", 2019, 260, 7.9, ["Animation", "Science Fiction"], "Yuki Tan", ["Ida Voss"]],
  ["The Long Con", 2010, 300, 7.2, ["Crime", "Comedy"], "Sam Brill", ["Tom Arkwright", "Carl Winter"]],
];
const SHOWS = [
  ["Station Twelve", 2022, 3, 8.6, ["Science Fiction", "Drama"], "Mara Quill", ["Ida Voss", "Ben Osei"]],
  ["Low Country", 2021, 12, 8.1, ["Crime", "Drama"], "Jon Hale", ["Ruth Amadi"]],
  ["Kitchen Hours", 2023, 25, 7.7, ["Comedy", "Food"], "Sam Brill", ["Lena Park"]],
  ["The Archive", 2020, 60, 8.3, ["Mystery", "Science Fiction"], "Mara Quill", ["Carl Winter", "Ida Voss"]],
  ["Ridgeline", 2018, 140, 7.4, ["Adventure", "Drama"], "Elin Dahl", ["Tom Arkwright"]],
];
const EPISODES = 6;
const FIRST_MOVIE = 100;
const FIRST_SHOW = 200;

const tags = (list) => list.map((tag) => ({ tag }));

function entry(type, key, [title, year, days, rating, genres, director, cast], addedFrom) {
  return {
    ratingKey: String(key), type, title, year, audienceRating: rating, contentRating: type === "show" ? "TV-14" : "PG-13",
    addedAt: addedFrom - days * DAY_S,
    summary: `${title} follows ${cast[0]} through one long night in which nothing goes to plan, and the people who would rather it stayed that way.`,
    thumb: `/library/metadata/${key}/thumb/1`, art: `/library/metadata/${key}/art/1`,
    Genre: tags(genres), Director: tags([director]), Role: tags(cast),
  };
}

/**
 * `movie` is the film every title plays as. `all(section)` lists a section,
 * `find(key)` gives an item or an episode, `leaves(key)` a show's episodes.
 */
export function makeShelf(movie) {
  const now = Math.floor(Date.now() / 1000);
  const played = { duration: movie.duration, Media: movie.Media };
  const movies = MOVIES.map((row, index) => ({ ...entry("movie", FIRST_MOVIE + index, row, now), ...played }));
  const shows = SHOWS.map((row, index) => ({ ...entry("show", FIRST_SHOW + index, row, now), leafCount: EPISODES, viewedLeafCount: 0 }));
  const leaves = (key) => {
    const show = shows.find(({ ratingKey }) => ratingKey === key);
    return show ? Array.from({ length: EPISODES }, (_, index) => ({
      ...played, ratingKey: `${key}0${index + 1}`, type: "episode", title: `Part ${index + 1}`, index: index + 1, parentIndex: 1,
      parentRatingKey: `${key}00`, grandparentRatingKey: key, grandparentTitle: show.title, thumb: show.art, art: show.art, summary: show.summary,
    })) : [];
  };
  const find = (key) => [...movies, ...shows].find(({ ratingKey }) => ratingKey === key) ?? leaves(key.slice(0, 3)).find(({ ratingKey }) => ratingKey === key) ?? null;
  return { all: (section) => (section === "2" ? shows : [movie, ...movies]), find, leaves };
}

/** A gradient PNG for the picture at `path`, each item its own colours; null for any other. */
export function shelfPicture(dir) {
  const made = new Map();
  return (path, width, height) => {
    const key = /^\/library\/metadata\/(\d+)\//.exec(path ?? "")?.[1];
    if (!key || Number(key) < FIRST_MOVIE) return null;
    const size = `${Math.min(1600, Number(width) || 390)}x${Math.min(900, Number(height) || 585)}`;
    const name = `${key}-${size}`;
    if (!made.has(name)) {
      const hue = (Number(key) * 67) % 360;
      const colour = (degrees, light) => {
        const channel = (shift) => Math.round(255 * light * (0.55 + 0.45 * Math.cos(((degrees + shift) * Math.PI) / 180)));
        return `0x${[0, 120, 240].map((shift) => channel(shift).toString(16).padStart(2, "0")).join("")}`;
      };
      const file = join(dir, `shelf-${name}.png`);
      made.set(name, run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi",
        "-i", `gradients=s=${size}:c0=${colour(hue, 0.9)}:c1=${colour(hue + 80, 0.35)}:seed=${key}`, "-frames:v", "1", file]).then(() => readFile(file)));
    }
    return made.get(name);
  };
}
