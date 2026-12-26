import Foundation
import YoloKit

/// What an item's detail page says, on the iPhone, iPad, and Apple TV alike:
/// from its details once they come, and what its card knew until then.
@MainActor
struct DetailFacts {
  let item: MediaItem
  let details: ItemDetails?
  /// The show an episode belongs to, when the page is that show's.
  var show: String? = nil

  /// The show's name, or the item's own: in this screen's language once the
  /// details have it, and what the card said until then.
  var name: String {
    let known = show != nil || item.kind == .episode ? details?.series?.title : details?.title
    return known ?? show ?? item.title
  }

  var episodeLine: String? {
    guard item.kind == .episode else { return nil }
    let number = [item.season.map { "S\($0)" }, item.episode.map { "E\($0)" }].compactMap { $0 }.joined(separator: " • ")
    return [number.isEmpty ? nil : number, details?.series?.episodeTitle ?? item.episodeTitle].compactMap { $0 }.joined(separator: " - ")
  }

  var genres: String? {
    guard let genres = details?.genres, !genres.isEmpty else { return nil }
    return genres.map(genreName).joined(separator: ", ")
  }

  /// A movie or an episode has genres, ratings, and people; a web video
  /// seldom does, so nothing holds a place for them.
  var described: Bool { item.site == nil }

  var duration: Double? { details?.duration ?? item.duration }

  var runtime: String? {
    guard let duration, duration > 0 else { return nil }
    let minutes = Int(duration / 60)
    return minutes >= 60 ? t("\(minutes / 60) h \(minutes % 60) min") : t("\(max(1, minutes)) min")
  }

  /// Yolo's progress, unless the item was watched to its end.
  var position: Double? {
    let watched = details?.watched ?? item.watched
    let at = details?.position ?? item.position
    guard let at, at > 0, !watched || item.progress > 0 else { return nil }
    return at
  }

  /// Where Resume goes on from. Under half a minute is no place to resume
  /// from, so the page offers Play.
  static func resume(_ position: Double?) -> Double? { position.flatMap { $0 >= 30 ? $0 : nil } }

  static func clock(_ seconds: Double) -> String {
    let total = Int(seconds)
    return String(format: "%02d:%02d:%02d", total / 3600, total / 60 % 60, total % 60)
  }

  /// The day it came out, else its year.
  var released: String? { Self.day(details?.date) ?? (details?.year ?? item.year).map(String.init) }

  /// "2026-10-09" as "Oct 9, 2026"; a year alone is left to the year.
  private static func day(_ date: String?) -> String? {
    guard let date, date.count == 10, let day = try? Date(date, strategy: .iso8601.year().month().day()) else { return nil }
    // The day as written, not that midnight in UTC seen from here.
    var style = Date.FormatStyle.dateTime.month(.abbreviated).day().year().locale(Language.shared.locale)
    style.timeZone = TimeZone(identifier: "UTC")!
    return day.formatted(style)
  }

  /// What the source says about it beyond the story: who published it, its
  /// studio, and its audio and subtitles.
  var information: [(label: String, value: String)] {
    let tracks = { (tracks: [ItemDetails.Track]?) -> String? in
      guard let tracks, !tracks.isEmpty else { return nil }
      return tracks.map { trackName($0.name, language: $0.language) }.joined(separator: ", ")
    }
    return [
      (t("Channel"), details?.channel),
      (t("Studio"), details?.studio),
      (t("Audio"), tracks(details?.audio)),
      (t("Subtitles"), tracks(details?.subtitles)),
    ].compactMap { label, value in value.map { (label, $0) } }
  }

  static func rating(_ rating: ItemDetails.Rating) -> String {
    rating.value.formatted(.number.precision(.fractionLength(0...1))) + (rating.source.map { " \(ratingSource($0))" } ?? "")
  }

  /// The episode a show's page opens on: the first started, else the first
  /// never played, else the first.
  static func upNext(_ episodes: [MediaItem]) -> MediaItem? {
    episodes.first { $0.progress > 0 } ?? episodes.first(where: \.unplayed) ?? episodes.first
  }
}

extension ItemDetails.Person {
  /// A cast member's character, unless it is their own name (someone who
  /// plays themself); crew by their job.
  @MainActor var part: String {
    if role != "cast", character == nil { return roleName(role) }
    guard let character, character != name else { return "" }
    return character
  }

  var initials: String { name.split(separator: " ").prefix(2).compactMap(\.first).map(String.init).joined() }
}
