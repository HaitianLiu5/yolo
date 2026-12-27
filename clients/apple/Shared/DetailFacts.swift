import SwiftUI
import YoloKit

extension EnvironmentValues {
  /// Opens an item's page in the navigation stack around the card.
  @Entry var openDetails: @MainActor (MediaItem) -> Void = { _ in }
}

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
    return genres.prefix(3).map(genreName).joined(separator: ", ")
  }

  /// The one line under its name, as the player's sheet has it (details.js):
  /// the site a web video is on, how long it runs, when it came out, its
  /// genres, who may watch it, who published it, and its ratings.
  var line: String {
    ([item.site, runtime, released, genres, details?.contentRating, details?.channel] + (details?.ratings ?? []).map { "★\u{A0}" + Self.rating($0) })
      .compactMap { $0 }.joined(separator: " · ")
  }

  /// The first of the people in it; who published it is in the line.
  var people: [ItemDetails.Person] { Array((details?.people ?? []).filter { $0.role != "channel" }.prefix(16)) }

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
    return total >= 3600
      ? String(format: "%d:%02d:%02d", total / 3600, total / 60 % 60, total % 60)
      : String(format: "%d:%02d", total / 60, total % 60)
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
