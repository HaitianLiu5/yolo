import SwiftUI
import YoloKit

// What the home's large picture and its rows say and do on both apps (Agent
// Note 2027-01-01-home-recommendations). Each app draws them its own way.

extension HomeRows.Row {
  @MainActor var title: String {
    switch role {
    case .recent: t("Recently added")
    case .picks: t("Recommended for you")
    case .like(let title): t("Because you watched \(title)")
    case .genre(let genre): genreName(genre)
    }
  }
}

extension HomeRows.Feature {
  @MainActor var reason: String? {
    switch why {
    case .recent: t("Recently added")
    case .like(let title): t("Because you watched \(title)")
    case .genre(let genre): t("Because you watch \(genreName(genre))")
    case nil: nil
    }
  }

  /// The facts a choice needs, in the order every screen gives them.
  @MainActor var facts: String {
    [
      item.cardLine(),
      genres.isEmpty ? nil : genres.map(genreName).joined(separator: ", "),
      contentRating,
      rating.map { "★\u{A0}" + $0.formatted(.number.precision(.fractionLength(1))) },
    ].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
  }
}

/// Which of the large pictures shows. They take turns until the person
/// touches them, and never with reduced motion.
@MainActor @Observable
final class FeatureTurns {
  var shown: String?
  private(set) var stopped = false

  static let every: Duration = .seconds(9)

  func stop() { stopped = true }

  /// The one on screen, the first when the one shown is gone.
  func current(of features: [HomeRows.Feature]) -> HomeRows.Feature? {
    features.first { $0.id == shown } ?? features.first
  }

  /// `by` places on, around the ends.
  func move(by step: Int, in features: [HomeRows.Feature]) {
    guard !features.isEmpty else { return }
    let at = features.firstIndex { $0.id == shown } ?? 0
    shown = features[(at + step + features.count) % features.count].id
  }
}

extension AppModel {
  /// Plays a title of the home's: a show from the episode its page would
  /// open on. `open` shows its page when Yolo cannot say which that is.
  func play(title item: MediaItem, orOpen open: @escaping @MainActor (MediaItem) -> Void) {
    guard item.opens, let browser else { return play(item) }
    Task {
      if let episode = DetailFacts.upNext((try? await browser.children(of: item))?.items ?? []) { play(episode) } else { open(item) }
    }
  }
}
