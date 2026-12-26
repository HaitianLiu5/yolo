import { language, t } from "./i18n.js";

// Words a source or a database gives in English from a small set, a genre
// or a person's job, in this screen's language. One this list does not have
// shows as given. The Apple apps' list is Shared/Labels.swift.

const GENRES = new Map(Object.entries({
  "action": t("Action"),
  "action & adventure": t("Action & Adventure"),
  "adventure": t("Adventure"),
  "animation": t("Animation"),
  "anime": t("Anime"),
  "biography": t("Biography"),
  "children": t("Children"),
  "comedy": t("Comedy"),
  "crime": t("Crime"),
  "documentary": t("Documentary"),
  "drama": t("Drama"),
  "family": t("Family film"),
  "fantasy": t("Fantasy"),
  "food": t("Food"),
  "game show": t("Game Show"),
  "history": t("History"),
  "horror": t("Horror"),
  "kids": t("Kids"),
  "martial arts": t("Martial Arts"),
  "medical": t("Medical"),
  "mini-series": t("Mini-Series"),
  "music": t("Music"),
  "musical": t("Musical"),
  "mystery": t("Mystery"),
  "nature": t("Nature"),
  "news": t("News"),
  "reality": t("Reality"),
  "romance": t("Romance"),
  "science fiction": t("Science Fiction"),
  "sci-fi & fantasy": t("Sci-Fi & Fantasy"),
  "short": t("Short"),
  "soap": t("Soap"),
  "sport": t("Sport"),
  "supernatural": t("Supernatural"),
  "suspense": t("Suspense"),
  "talk show": t("Talk Show"),
  "thriller": t("Thriller"),
  "travel": t("Travel"),
  "tv movie": t("TV Movie"),
  "war": t("War"),
  "war & politics": t("War & Politics"),
  "western": t("Western"),
  "documentaries": t("Documentary"),
  "sci-fi": t("Science Fiction"),
  "science-fiction": t("Science Fiction"),
  "sports": t("Sport"),
  "talk": t("Talk Show"),
  "children's": t("Children"),
  "miniseries": t("Mini-Series"),
}));
const ROLES = new Map(Object.entries({
  actor: t("Actor"),
  director: t("Director"),
  writer: t("Writer"),
  producer: t("Producer"),
  creator: t("Creator"),
  guest: t("Guest star"),
  artist: t("Artist"),
}));

const RATINGS = new Map(Object.entries({ critics: t("Critics"), audience: t("Audience"), you: t("You") }));

// In English a genre keeps its source's own spelling.
export const genreName = (genre) => (language() === "en" ? genre : GENRES.get(genre.toLowerCase()) ?? genre);
export const roleName = (role) => ROLES.get(role) ?? role;
export const ratingName = (source) => RATINGS.get(source) ?? source;
