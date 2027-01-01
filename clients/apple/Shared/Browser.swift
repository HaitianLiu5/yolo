import Foundation
import Observation
import UIKit
import YoloKit

/// A library of events (Agent Note 2026-11-06-event-libraries): a row of its
/// own under its title.
struct EventRow: Identifiable {
  let library: Library
  let items: [MediaItem]
  var id: String { library.id }
}

/// What the home screen shows, from the owner's server: history first, then
/// the movies, the shows, and each library of events, as the player's home
/// does.
@MainActor @Observable
final class Browser {
  let api: APIClient
  private(set) var history: [MediaItem] = []
  private(set) var movies: [MediaItem] = []
  private(set) var shows: [MediaItem] = []
  private(set) var events: [EventRow] = []
  /// The rows Yolo fills by itself (Agent Note
  /// 2026-11-04-living-home-and-media-pool): what is on now, what is new,
  /// and last night's games. One it cannot give keeps what the home shows.
  private(set) var feed = Feed()
  /// The large pictures and the rows that suit what was watched (Agent Note
  /// 2027-01-01-home-recommendations); also kept when one cannot be had.
  private(set) var home = HomeRows()
  private(set) var loaded = false
  /// The rows of the first load still on their way, which the home shows as
  /// skeletons; a later load keeps the rows it has. Rows that may never come
  /// (what is on, what is new, events) have none.
  private(set) var pending: Set<PendingRow> = Set(PendingRow.allCases)

  enum PendingRow: CaseIterable { case home, history, movies, shows }
  private(set) var error: String?

  init(api: APIClient) {
    self.api = api
  }

  func load() async {
    async let feedLoad: Void = refreshFeed()
    async let homeLoad: Void = refreshHome()
    async let historyResult = Self.attempt { try await self.api.history() }
    async let librariesResult = Self.attempt { try await self.api.libraries() }
    let (history, libraries) = await (historyResult, librariesResult)
    if case .success(let items) = history { self.history = items }
    settled(.history)

    var failure: Error?
    if case .failure(let error) = history { failure = error }
    if case .success(let libraries) = libraries {
      if !libraries.contains(where: { $0.type == "show" }) { settled(.shows) }
      switch await Self.attempt({ try await self.row(of: "movie", in: libraries) }) {
      case .success(let items): movies = items
      case .failure(let error): failure = error
      }
      settled(.movies)
      switch await Self.attempt({ try await self.row(of: "show", in: libraries) }) {
      case .success(let items): shows = items
      case .failure(let error): failure = error
      }
      settled(.shows)
      var events: [EventRow] = []
      for library in libraries where library.type == "event" {
        switch await Self.attempt({ try await self.api.items(in: library) }) {
        case .success(let items): if !items.isEmpty { events.append(EventRow(library: library, items: items)) }
        case .failure(let error): failure = error
        }
      }
      self.events = events
    } else if case .failure(let error) = libraries {
      failure = error
    }
    // A load the view cancelled (it was built again, as after pairing) is
    // not a failure; the next load shows the rows.
    if let failure, !Self.cancelled(failure) { self.error = Self.describe(failure) } else if failure == nil { self.error = nil }
    await feedLoad
    await homeLoad
    // Nor has it loaded: the skeletons stay for the next one.
    guard !Task.isCancelled else { return }
    pending = []
    loaded = true
  }

  /// The Movies or Shows row, in Yolo's order. A server before 0.23 has no
  /// such row: its libraries one after another.
  private func row(of type: String, in libraries: [Library]) async throws -> [MediaItem] {
    let libraries = libraries.filter { $0.type == type }
    guard !libraries.isEmpty else { return [] }
    do {
      return try await api.row(of: type)
    } catch let error as YoloAPIError where error.status == 404 {
      var items: [MediaItem] = []
      var seen = Set<String>()
      for library in libraries {
        items += try await api.items(in: library).filter { seen.insert($0.id).inserted }
      }
      return items
    }
  }

  /// The row came, or there is none: its skeleton goes, unless the view
  /// cancelled this load.
  private func settled(_ row: PendingRow) {
    if !Task.isCancelled { pending.remove(row) }
  }

  /// What pages were opened with, kept while the app runs: a page opened
  /// again shows it at once and asks for it anew behind.
  @ObservationIgnored private var keptDetails: [String: ItemDetails] = [:]
  @ObservationIgnored private var keptChildren: [String: Children] = [:]
  typealias Children = (title: String?, items: [MediaItem])

  func kept(detailsOf item: MediaItem) -> ItemDetails? { keptDetails[Self.detailsKey(item)] }
  /// Details are in the language this screen showed when it asked.
  private static func detailsKey(_ item: MediaItem) -> String { "\(Language.shared.shown.rawValue) \(item.id)" }
  func kept(childrenOf item: MediaItem) -> Children? { keptChildren[Self.detailsKey(item)] }

  func details(of item: MediaItem) async throws -> ItemDetails {
    let key = Self.detailsKey(item)
    let details = try await api.details(of: item)
    keptDetails[key] = details
    return details
  }

  func children(of item: MediaItem) async throws -> Children {
    let key = Self.detailsKey(item)
    let children = try await api.children(of: item)
    keptChildren[key] = children
    return children
  }

  /// Reads the history alone again.
  func refreshHistory() async -> Bool {
    guard let items = try? await api.history() else { return false }
    history = items
    return true
  }

  private func refreshHome() async {
    if let home = try? await api.homeRows() { self.home = home }
    settled(.home)
  }

  /// Asks Yolo for the rows again.
  func refreshFeed() async {
    if let feed = try? await api.feed() { self.feed = feed }
  }

  /// Asks again while the home shows, as often as `refreshAfter` says,
  /// until the view that runs it goes away.
  func keepFeedFresh() async {
    while !Task.isCancelled {
      try? await Task.sleep(for: feed.refreshAfter)
      guard !Task.isCancelled else { return }
      await refreshFeed()
    }
  }

  /// "Not interested": the card goes at once, and Yolo hears of it.
  func notInterested(_ item: FeedItem) {
    feed = feed.without(item)
    Task {
      do { try await api.notInterested(item) } catch { await refreshFeed() }
    }
  }

  /// "Stop following": every card the interest brought goes at once.
  func stopFollowing(_ interest: String) {
    feed = feed.without(interest: interest)
    Task {
      do { try await api.stopFollowing(interest) } catch { await refreshFeed() }
    }
  }

  static func cancelled(_ error: Error) -> Bool {
    error is CancellationError || (error as? URLError)?.code == .cancelled
  }

  /// What failed to load, for the sentence the owner reads.
  enum Loading { case library, episodes, details, search }

  /// One sentence for the owner, never a raw NSError.
  static func describe(_ error: Error, loading: Loading = .library) -> String {
    let reason = (error as? YoloAPIError).map { "\($0.message)." } ?? (error as? URLError)?.localizedDescription
    return switch (loading, reason) {
    case (.library, let reason?): t("Cannot load your library: \(reason)")
    case (.library, nil): t("Cannot load your library right now.")
    case (.episodes, let reason?): t("Cannot load the episodes: \(reason)")
    case (.episodes, nil): t("Cannot load the episodes right now.")
    case (.details, let reason?): t("Cannot load the details: \(reason)")
    case (.details, nil): t("Cannot load the details right now.")
    case (.search, let reason?): t("Search failed: \(reason)")
    case (.search, nil): t("Search failed right now.")
    }
  }

  private static func attempt<T: Sendable>(_ work: @escaping @Sendable () async throws -> T) async -> Result<T, Error> {
    do {
      return .success(try await work())
    } catch {
      return .failure(error)
    }
  }
}

/// Pictures from Yolo's origin with the device credential (Artwork), kept
/// for reuse, the oldest let go.
actor ArtworkLoader {
  private static let kept = 300

  let api: APIClient
  private var images: [String: UIImage] = [:]
  private var order: [String] = []
  private var loading: [String: Task<UIImage?, Never>] = [:]

  init(api: APIClient) {
    self.api = api
  }

  /// Loads a row's pictures ahead, four at a time, so cards scrolled into
  /// view already have theirs.
  func prefetch(_ thumbnails: [String?], landscape: Bool) async {
    await withTaskGroup(of: Void.self) { group in
      for (index, thumbnail) in thumbnails.enumerated() {
        if index >= 4 { await group.next() }
        group.addTask { _ = await self.image(for: thumbnail, landscape: landscape) }
      }
    }
  }

  /// A picture already loaded, else nothing.
  func kept(_ thumbnail: String?, landscape: Bool) -> UIImage? {
    Artwork.request(for: thumbnail, landscape: landscape, api: api)?.url.flatMap { images[$0.absoluteString] }
  }

  func image(for thumbnail: String?, landscape: Bool) async -> UIImage? {
    guard let request = Artwork.request(for: thumbnail, landscape: landscape, api: api), let key = request.url?.absoluteString else { return nil }
    if let image = images[key] { return image }
    if let task = loading[key] { return await task.value }
    let transport = api.transport
    let task = Task<UIImage?, Never> {
      guard let (data, response) = try? await transport.data(for: request), response.statusCode == 200 else { return nil }
      return UIImage(data: data)
    }
    loading[key] = task
    let image = await task.value
    loading[key] = nil
    if let image {
      images[key] = image
      order.append(key)
      if order.count > Self.kept { images[order.removeFirst()] = nil }
    }
    return image
  }
}

extension FeedItem {
  /// What its corner says, in this device's language: Live, when it
  /// starts, or New.
  @MainActor var badgeText: String? {
    switch badge() {
    case .live: return t("Live")
    case .upcoming(let at): return at.map(Self.startsAt) ?? t("Soon")
    case .new: return t("New")
    case nil: return nil
    }
  }

  /// The line under its title: why it is here, with the period of a game
  /// that is on, or the runtime.
  @MainActor var line: String {
    let why: String? = why.map { why in
      switch why.kind {
      case "team": t("You follow \(why.title)")
      case "channel": t("From \(why.title)")
      default: why.title
      }
    }
    if isLive { return [matchup?.period, why].compactMap { $0 }.joined(separator: " · ") }
    if isUpcoming { return why ?? "" }
    let runtime = item.duration.flatMap { $0 > 0 ? Int($0 / 60) : nil }.map { minutes in
      minutes >= 60 ? t("\(minutes / 60) h \(minutes % 60) min") : t("\(max(1, minutes)) min")
    }
    return [why, runtime].compactMap { $0 }.joined(separator: " · ")
  }

  /// A start time: the time today, else the weekday within six days, else
  /// the date, as the player's `startsAt()` writes it.
  @MainActor static func startsAt(_ date: Date) -> String {
    let locale = Language.shared.locale
    let time = date.formatted(Date.FormatStyle(date: .omitted, time: .shortened).locale(locale))
    if Calendar.current.isDateInToday(date) { return time }
    let near = abs(date.timeIntervalSinceNow) < 6 * 24 * 3600
    let day = near ? date.formatted(.dateTime.weekday(.abbreviated).locale(locale)) : date.formatted(.dateTime.month(.defaultDigits).day().locale(locale))
    return "\(day) \(time)"
  }
}

extension MediaItem {
  /// An event's line under its card, in this device's language.
  @MainActor var eventLine: String? {
    event?.line(locale: Language.shared.locale, live: t("Live"), today: t("Today"))
  }
}

extension MediaItem {
  /// The line under its card on every Apple app. `narrow` is an iPhone
  /// poster's, which has room for a film's year alone.
  @MainActor func cardLine(narrow: Bool = false) -> String {
    let parts: [String?]
    // A web video: the site it is on, how long it runs, and when it last played.
    if let site {
      let played = updatedAt.map { $0.formatted(.relative(presentation: .named, unitsStyle: .abbreviated).locale(Language.shared.locale)) }
      parts = [site, isLive ? t("Live") : runtime, played]
    } else {
      switch kind {
      case .show:
        parts = [episodeCount ?? t("Series")]
      case .episode:
        parts = [season.map { t("S\($0)") }, episode.map { t("E\($0)") }, runtime]
      case .event:
        parts = [eventLine ?? (isLive ? t("Live") : runtime)]
      default:
        parts = [year.map(String.init), narrow ? nil : runtime]
      }
    }
    return parts.compactMap { $0 }.joined(separator: " · ")
  }

  @MainActor private var runtime: String? {
    guard let duration, duration > 0 else { return nil }
    let minutes = Int(duration / 60)
    return minutes >= 60 ? t("\(minutes / 60) h \(minutes % 60) min") : t("\(max(1, minutes)) min")
  }
}

extension MediaItem {
  /// A show's episodes, counted.
  @MainActor var episodeCount: String? {
    episodes.map { $0 == 1 ? t("1 episode") : t("\($0) episodes") }
  }
}
