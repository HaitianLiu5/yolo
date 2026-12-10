import { YoloError } from "@useyolo/plugin-api";
import { createJsonClient } from "@useyolo/plugin-api/node";

// The Movie Database's API, as the metadata plugin uses it (Agent Note
// 2026-10-25-metadata-plugins): search, find by external id, and the movie,
// TV, season, and episode records, with the owner's own key. Responses are
// cached for 30 days, well within TMDB's six-month limit on cached data.

export const API = "https://api.themoviedb.org/3";
export const IMAGES = "https://image.tmdb.org/t/p";
export const ATTRIBUTION = Object.freeze({
  text: "This product uses the TMDB API but is not endorsed or certified by TMDB.",
  url: "https://www.themoviedb.org/",
});

// "en" → "en-US", "zh" → "zh-CN"; a full tag as given.
export function tmdbLanguage(language) {
  const tag = String(language || "en");
  if (/^[a-z]{2}-[A-Z]{2}$/.test(tag)) return tag;
  const defaults = { en: "en-US", zh: "zh-CN", "zh-hans": "zh-CN", "zh-hant": "zh-TW", ja: "ja-JP", ko: "ko-KR", fr: "fr-FR", de: "de-DE", es: "es-ES" };
  return defaults[tag.toLowerCase()] ?? tag;
}

/** A sized image URL for a TMDB path, or null. */
export const image = (path, size) => (typeof path === "string" && path.startsWith("/") ? `${IMAGES}/${size}${path}` : null);

export function createTmdbClient({ key, fetch = globalThis.fetch, cacheDir = null }) {
  // A v4 read access token is a JWT; a v3 key is 32 hex digits.
  const bearer = typeof key === "string" && key.includes(".");
  const getJson = createJsonClient({
    name: "TMDB", fetch, cacheDir, secret: bearer ? null : key,
    headers: bearer ? { authorization: `Bearer ${key}` } : {},
    rejected: "TMDB rejected the key: check TMDB_API_KEY",
  });

  /** GET `path` with `query`; null for a 404, which TMDB gives a missing season or episode. */
  async function get(path, query = {}) {
    if (!key) throw new YoloError("not_found", "No TMDB key is set (TMDB_API_KEY)");
    const params = new URLSearchParams(Object.entries(query).filter(([, value]) => value !== null && value !== undefined && value !== ""));
    if (!bearer) params.set("api_key", key);
    return getJson(`${API}${path}?${params}`);
  }

  return { configured: Boolean(key), get };
}
