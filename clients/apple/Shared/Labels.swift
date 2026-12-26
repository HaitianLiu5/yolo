import Foundation
import YoloKit

// Words a source or a database gives in English from a small set, a genre,
// a person's job, or whose rating it is, in this device's language. One this
// list does not have shows as given. The web player's list is
// clients/player/src/labels.js.

@MainActor
func genreName(_ genre: String) -> String {
  // In English a genre keeps its source's own spelling.
  guard Language.shared.shown != .english else { return genre }
  return switch genre.lowercased() {
  case "action": t("Action")
  case "action & adventure": t("Action & Adventure")
  case "adventure": t("Adventure")
  case "animation": t("Animation")
  case "anime": t("Anime")
  case "biography": t("Biography")
  case "children", "children's": t("Children")
  case "comedy": t("Comedy")
  case "crime": t("Crime")
  case "documentary", "documentaries": t("Documentary")
  case "drama": t("Drama")
  case "family": t("Family")
  case "fantasy": t("Fantasy")
  case "food": t("Food")
  case "game show": t("Game Show")
  case "history": t("Historical")
  case "horror": t("Horror")
  case "kids": t("Kids")
  case "martial arts": t("Martial Arts")
  case "medical": t("Medical")
  case "mini-series", "miniseries": t("Mini-Series")
  case "music": t("Music")
  case "musical": t("Musical")
  case "mystery": t("Mystery")
  case "nature": t("Nature")
  case "news": t("News")
  case "reality": t("Reality")
  case "romance": t("Romance")
  case "science fiction", "sci-fi", "science-fiction": t("Science Fiction")
  case "sci-fi & fantasy": t("Sci-Fi & Fantasy")
  case "short": t("Short")
  case "soap": t("Soap")
  case "sport", "sports": t("Sport")
  case "supernatural": t("Supernatural")
  case "suspense": t("Suspense")
  case "talk show", "talk": t("Talk Show")
  case "thriller": t("Thriller")
  case "travel": t("Travel")
  case "tv movie": t("TV Movie")
  case "war": t("War")
  case "war & politics": t("War & Politics")
  case "western": t("Western")
  default: genre
  }
}

@MainActor
func roleName(_ role: String) -> String {
  switch role {
  case "actor": t("Actor")
  case "director": t("Director")
  case "writer": t("Writer")
  case "producer": t("Producer")
  case "creator": t("Creator")
  case "guest": t("Guest star")
  case "artist": t("Artist")
  default: role.capitalized
  }
}

@MainActor
func ratingSource(_ source: String) -> String {
  switch source {
  case "critics": t("Critics")
  case "audience": t("Audience")
  case "you": t("You")
  default: source
  }
}

/// A track's name, else its language in this device's language.
@MainActor
func trackName(_ name: String?, language: String?) -> String {
  if let name, !name.isEmpty { return name }
  guard let language, !language.isEmpty, language != "und" else { return t("Unknown") }
  return Language.shared.locale.localizedString(forIdentifier: language) ?? language
}
