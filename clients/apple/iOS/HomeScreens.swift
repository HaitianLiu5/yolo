import SwiftUI
import YoloKit

/// The paired app: Home, Search, Downloads, and Settings as a tab bar on iPhone and a
/// sidebar on iPad.
struct MainTabs: View {
  @Environment(AppModel.self) private var model

  var body: some View {
    TabView {
      Tab("Home", systemImage: "house") { HomeScreen() }
      Tab("Search", systemImage: "magnifyingglass") { SearchScreen() }
      Tab("Downloads", systemImage: "arrow.down.circle") { DownloadsScreen() }
      Tab("Settings", systemImage: "gear") { SettingsScreen() }
    }
    .tabViewStyle(.sidebarAdaptable)
    .alert("Cannot play", isPresented: Binding(get: { model.playError != nil }, set: { if !$0 { model.playError = nil } })) {
      Button("OK", role: .cancel) {}
    } message: {
      Text(model.playError ?? "")
    }
  }
}

/// How many cards a row shows across the screen, the last one peeking in so
/// the row reads as one that scrolls: posters about 3.7 across an iPhone and
/// 7 across an iPad, landscape cards about 1.3 and 3, and small landscape
/// cards, sized beside the posters, about 2.2 and 5.
struct CardsAcross {
  let count: Int
  let span: Int

  static func of(landscape: Bool, regular: Bool, small: Bool = false) -> CardsAcross {
    if small { return regular ? CardsAcross(count: 5, span: 1) : CardsAcross(count: 9, span: 4) }
    return switch (landscape, regular) {
    case (true, false): CardsAcross(count: 4, span: 3)
    case (true, true): CardsAcross(count: 3, span: 1)
    case (false, false): CardsAcross(count: 15, span: 4)
    case (false, true): CardsAcross(count: 7, span: 1)
    }
  }

  static let spacing: CGFloat = 12
  static let margin: CGFloat = 16
}

struct HomeScreen: View {
  @Environment(AppModel.self) private var model

  var body: some View {
    NavigationStack {
      ScrollView {
        if model.browser == nil {
          VStack(alignment: .leading, spacing: 24) {
            SkeletonShelf(landscape: true)
            SkeletonShelf(landscape: false)
            SkeletonShelf(landscape: false)
          }
          .padding(.bottom)
        }
        if let browser = model.browser {
          LazyVStack(alignment: .leading, spacing: 24) {
            if let error = browser.error {
              Text(error).foregroundStyle(.secondary).padding(.horizontal, CardsAcross.margin)
            }
            // Another screen's session comes first: one tap continues it
            // here (Agent Note 2026-10-31-screen-sessions).
            if !model.continueCandidates.isEmpty {
              SessionShelf(note: model.continueNote, sessions: model.continueCandidates)
            }
            // What is on now comes before what was playing, as on the
            // player's home (Agent Note 2026-11-04-living-home-and-media-pool).
            FeedShelf(title: Text("Live now"), items: browser.feed.row("live"))
            // What was playing leads, as the largest cards, titled like
            // every row below it.
            let history = model.notOffered(browser.history)
            if browser.pending.contains(.history) {
              SkeletonShelf(landscape: true)
            }
            if !history.isEmpty {
              Shelf(title: Text("Recent"), items: history, landscape: true)
            }
            let videos = model.notOffered(browser.videos)
            if !videos.isEmpty {
              Shelf(title: Text("Videos"), items: videos, landscape: true, small: true, all: .videos)
            }
            FeedShelf(title: Text("New for you"), items: browser.feed.row("new"))
            FeedShelf(title: Text("Replays"), items: browser.feed.row("replays"))
            ForEach(browser.events) { row in
              Shelf(title: Text(row.library.title), items: row.items, landscape: true, small: true)
            }
            if !browser.movies.isEmpty {
              Shelf(title: Text("Movies"), items: browser.movies, landscape: false, all: .movies)
            } else if browser.pending.contains(.movies) {
              SkeletonShelf(landscape: false)
            }
            if !browser.shows.isEmpty {
              Shelf(title: Text("Shows"), items: browser.shows, landscape: false, all: .shows)
            } else if browser.pending.contains(.shows) {
              SkeletonShelf(landscape: false)
            }
            if browser.loaded && browser.feed.rows.isEmpty && browser.history.isEmpty && browser.videos.isEmpty && browser.events.isEmpty && browser.movies.isEmpty && browser.shows.isEmpty && browser.error == nil {
              Text("Nothing here yet")
                .foregroundStyle(.secondary).padding(.horizontal, CardsAcross.margin)
            }
          }
          .padding(.bottom)
        }
      }
      .refreshable { await model.browser?.load() }
      .navigationTitle(t("Home"))
      // No title over the rows: the tab bar already says Home, so the first
      // row starts under the status bar.
      .toolbar(.hidden, for: .navigationBar)
      .navigationDestination(for: MediaItem.self) { item in ItemScreen(item: item) }
      .navigationDestination(for: LibraryGrid.Kind.self) { kind in LibraryGrid(kind: kind) }
    }
    // The tabs show before the server is checked, and the browser after it.
    .task(id: model.screen) { await model.browser?.load() }
    // The rows Yolo fills by itself are asked for again while Home shows.
    .task(id: model.screen) { await model.browser?.keepFeedFresh() }
    .onChange(of: model.player.isPresented) { _, shown in
      if !shown { Task { await model.browser?.load() } }
    }
  }
}

/// A row Yolo fills by itself, in small landscape cards; nothing when it
/// has no cards.
struct FeedShelf: View {
  @Environment(AppModel.self) private var model
  @Environment(\.horizontalSizeClass) private var sizeClass
  let title: Text
  let items: [FeedItem]
  @State private var notice: String?

  var body: some View {
    if !items.isEmpty {
      let across = CardsAcross.of(landscape: true, regular: sizeClass == .regular, small: true)
      VStack(alignment: .leading, spacing: 8) {
        title.font(.title2.bold()).padding(.horizontal, CardsAcross.margin)
        ScrollView(.horizontal, showsIndicators: false) {
          LazyHStack(alignment: .top, spacing: CardsAcross.spacing) {
            ForEach(items) { item in
              FeedCard(item: item) { notice = $0 }
                .containerRelativeFrame(.horizontal, count: across.count, span: across.span, spacing: CardsAcross.spacing)
            }
          }
          .scrollTargetLayout()
          .task(id: items.map(\.id)) { await model.artwork?.prefetch(items.map(\.item.thumbnail), landscape: true) }
        }
        .contentMargins(.horizontal, CardsAcross.margin, for: .scrollContent)
        .scrollTargetBehavior(.viewAligned)
      }
      .alert(notice ?? "", isPresented: Binding(get: { notice != nil }, set: { if !$0 { notice = nil } })) {
        Button("OK", role: .cancel) {}
      }
    }
  }
}

/// A card of those rows: a tap plays it, or says when a game that has not
/// started starts; a long press offers Not Interested and Stop Following.
struct FeedCard: View {
  @Environment(AppModel.self) private var model
  let item: FeedItem
  let say: (String) -> Void

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Button(action: press) { picture }
        .buttonStyle(.plain)
        .accessibilityLabel("Play \(item.item.title)")
        .contextMenu {
          Button("Not Interested", systemImage: "hand.thumbsdown") { model.browser?.notInterested(item) }
          if let why = item.why, let interest = why.interest {
            Button("Stop Following \(why.title)", systemImage: "minus.circle") { model.browser?.stopFollowing(interest) }
          }
        }
      VStack(alignment: .leading, spacing: 1) {
        Text(item.item.title).font(.subheadline).lineLimit(1)
        Text(item.line).font(.caption).foregroundStyle(.secondary).lineLimit(1)
      }
    }
  }

  private func press() {
    if item.isUpcoming {
      say(t("\(item.item.title) starts \(item.live?.startsAt.map(FeedItem.startsAt) ?? t("Soon"))"))
    } else {
      model.play(item.item)
    }
  }

  private var picture: some View {
    Color.clear
      .aspectRatio(16 / 9, contentMode: .fit)
      .overlay {
        if let matchup = item.matchup {
          MatchupView(matchup: matchup, live: item.isLive)
        } else {
          ArtworkView(thumbnail: item.item.thumbnail, landscape: true)
        }
      }
      .overlay(alignment: .topLeading) {
        if let badge = item.badgeText {
          Text(badge)
            .font(.caption2.bold())
            .padding(.horizontal, 6).padding(.vertical, 2)
            .background(item.isLive ? Color.red : Color.black.opacity(0.6), in: Capsule())
            .foregroundStyle(.white)
            .padding(6)
        }
      }
      .overlay(alignment: .bottomLeading) {
        if item.item.progress > 0 {
          GeometryReader { proxy in
            ZStack(alignment: .leading) {
              Rectangle().fill(.black.opacity(0.4))
              Rectangle().fill(.white).frame(width: proxy.size.width * item.item.progress)
            }
          }
          .frame(height: 3)
        }
      }
      .clipShape(RoundedRectangle(cornerRadius: 12))
      .contentShape(Rectangle())
  }
}

/// A game's picture: its two sides' badges and names, and the score while
/// it is on (Agent Note 2026-11-04-living-home-and-media-pool).
struct MatchupView: View {
  let matchup: FeedItem.Matchup
  let live: Bool

  var body: some View {
    ZStack {
      Rectangle().fill(.white.opacity(0.08))
      HStack(spacing: 6) {
        side(matchup.left)
        Text(verbatim: live ? matchup.score : "vs").font(.subheadline.bold().monospacedDigit()).lineLimit(1).fixedSize()
        side(matchup.right)
      }
      .padding(.horizontal, 6)
    }
  }

  private func side(_ side: FeedItem.Matchup.Side) -> some View {
    VStack(spacing: 4) {
      ArtworkView(thumbnail: side.badge, landscape: false)
        .frame(width: 36, height: 36)
        .clipShape(Circle())
      Text(side.name).font(.caption2).lineLimit(1)
    }
    .frame(maxWidth: .infinity)
  }
}

/// One row of cards that scrolls sideways and stops on a card, with its
/// title and, when it has more than a row shows, See All.
struct Shelf: View {
  @Environment(AppModel.self) private var model
  @Environment(\.horizontalSizeClass) private var sizeClass
  /// A literal is looked up; a library's name from Yolo shows as it is.
  var title: Text?
  let items: [MediaItem]
  let landscape: Bool
  /// Landscape cards at about the posters' size, several across.
  var small = false
  var all: LibraryGrid.Kind?

  /// Enough cards for a row; See All shows the rest.
  private static let shown = 20

  var body: some View {
    let across = CardsAcross.of(landscape: landscape, regular: sizeClass == .regular, small: small)
    VStack(alignment: .leading, spacing: 8) {
      if let title {
        HStack(alignment: .firstTextBaseline) {
          title.font(.title2.bold())
          Spacer()
          if let all, items.count > Self.shown || items.count > across.count / across.span {
            NavigationLink("See All", value: all).font(.body)
          }
        }
        .padding(.horizontal, CardsAcross.margin)
      }
      ScrollView(.horizontal, showsIndicators: false) {
        LazyHStack(alignment: .top, spacing: CardsAcross.spacing) {
          ForEach(items.prefix(Self.shown)) { item in
            ItemCard(item: item, landscape: landscape, small: small)
              .containerRelativeFrame(.horizontal, count: across.count, span: across.span, spacing: CardsAcross.spacing)
          }
        }
        .scrollTargetLayout()
        // The whole row's covers load at once, not as each card scrolls in.
        .task(id: items.map(\.id)) { await model.artwork?.prefetch(items.prefix(Self.shown).map(\.thumbnail), landscape: landscape) }
      }
      .contentMargins(.horizontal, CardsAcross.margin, for: .scrollContent)
      .scrollTargetBehavior(.viewAligned)
    }
  }
}

/// A row whose items are on their way: a bar for its title and cards of the
/// row's own shape, as many as the screen shows.
struct SkeletonShelf: View {
  @Environment(\.horizontalSizeClass) private var sizeClass
  let landscape: Bool

  var body: some View {
    let across = CardsAcross.of(landscape: landscape, regular: sizeClass == .regular)
    VStack(alignment: .leading, spacing: 8) {
      Skeleton { SkeletonLine(font: .title2.bold()) }
        .frame(width: 120)
        .padding(.horizontal, CardsAcross.margin)
      ScrollView(.horizontal, showsIndicators: false) {
        HStack(alignment: .top, spacing: CardsAcross.spacing) {
          ForEach(0...across.count / across.span, id: \.self) { index in
            SkeletonCard(landscape: landscape, index: index)
              .containerRelativeFrame(.horizontal, count: across.count, span: across.span, spacing: CardsAcross.spacing)
          }
        }
      }
      .contentMargins(.horizontal, CardsAcross.margin, for: .scrollContent)
      .scrollDisabled(true)
    }
  }
}

/// An `ItemCard`'s place, in its boxes.
struct SkeletonCard: View {
  let landscape: Bool
  let index: Int

  var body: some View {
    Skeleton(index: index) {
      VStack(alignment: .leading, spacing: 4) {
        RoundedRectangle(cornerRadius: landscape ? 12 : 8)
          .aspectRatio(landscape ? 16 / 9 : 2 / 3, contentMode: .fit)
        VStack(alignment: .leading, spacing: 1) {
          SkeletonLine(font: .subheadline, width: 0.8)
          SkeletonLine(font: .caption, width: 0.45)
        }
      }
    }
  }
}

/// "Continue from another screen": other screens' sessions as landscape
/// cards, the play button continuing one here with its whole context while
/// that screen pauses.
struct SessionShelf: View {
  @Environment(AppModel.self) private var model
  @Environment(\.horizontalSizeClass) private var sizeClass
  let note: String?
  let sessions: [ScreenSession]

  var body: some View {
    let across = CardsAcross.of(landscape: true, regular: sizeClass == .regular)
    VStack(alignment: .leading, spacing: 8) {
      Text("Continue from another screen").font(.title2.bold()).padding(.horizontal, CardsAcross.margin)
      if let note {
        Text(note).font(.callout).foregroundStyle(.secondary).padding(.horizontal, CardsAcross.margin)
      }
      ScrollView(.horizontal, showsIndicators: false) {
        LazyHStack(alignment: .top, spacing: CardsAcross.spacing) {
          ForEach(sessions) { session in
            card(session)
              .containerRelativeFrame(.horizontal, count: across.count, span: across.span, spacing: CardsAcross.spacing)
          }
        }
        .scrollTargetLayout()
      }
      .contentMargins(.horizontal, CardsAcross.margin, for: .scrollContent)
      .scrollTargetBehavior(.viewAligned)
    }
  }

  private func card(_ session: ScreenSession) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      Button { model.continueHere(session) } label: {
        Color.clear
          .aspectRatio(16 / 9, contentMode: .fit)
          .overlay { ArtworkView(thumbnail: session.thumbnail, landscape: true) }
          .overlay {
            Image(systemName: "play.fill")
              .font(.title2)
              .foregroundStyle(.white)
              .frame(width: 52, height: 52)
              .background(.black.opacity(0.45), in: Circle())
              .overlay { Circle().strokeBorder(.white.opacity(0.8), lineWidth: 2) }
          }
          .overlay(alignment: .bottomLeading) {
            if let duration = session.duration, duration > 0, !session.isLive {
              GeometryReader { proxy in
                ZStack(alignment: .leading) {
                  Rectangle().fill(.black.opacity(0.4))
                  Rectangle().fill(.white).frame(width: proxy.size.width * min(1, session.livePosition() / duration))
                }
              }
              .frame(height: 3)
            }
          }
          .clipShape(RoundedRectangle(cornerRadius: 12))
          .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      .accessibilityLabel("Continue \(session.title ?? t("Playing")) here")
      VStack(alignment: .leading, spacing: 1) {
        Text(session.title ?? t("Playing")).font(.subheadline).lineLimit(1)
        Text(model.sessionLine(session)).font(.caption).foregroundStyle(.secondary).lineLimit(1)
      }
    }
  }
}

/// A card: its picture with the progress Yolo records, then its title, a
/// dot beside it when it was never played, and one line about it, as wide as its row or grid makes
/// it. The cover opens a show's episodes, a game's versions, or anything
/// else's details; the play button plays it here.
struct ItemCard: View {
  @Environment(AppModel.self) private var model
  let item: MediaItem
  let landscape: Bool
  /// A small landscape card takes the posters' corner play button.
  var small = false

  /// The big play button centered on a wide card, else the corner one.
  private var big: Bool { landscape && !small }

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      // The cover opens the item; its play button plays it.
      NavigationLink(value: item) { picture }
        .buttonStyle(.plain)
        .overlay(alignment: big ? .center : .bottomTrailing) {
          if !item.opens {
            Button { model.play(item) } label: {
              Image(systemName: "play.fill")
                .font(big ? .title2 : .footnote)
                .foregroundStyle(.white)
                .frame(width: big ? 52 : 30, height: big ? 52 : 30)
                .background(.black.opacity(0.45), in: Circle())
                .overlay { Circle().strokeBorder(.white.opacity(0.8), lineWidth: big ? 2 : 1) }
            }
            .buttonStyle(.plain)
            .padding(big ? 0 : 6)
            .accessibilityLabel("Play \(item.episodeTitle ?? item.title)")
          }
        }
      VStack(alignment: .leading, spacing: 1) {
        // A dot marks what was never played, as Podcasts and TV do; a
        // watched item shows neither the dot nor a progress line.
        HStack(spacing: 5) {
          if item.unplayed {
            Circle().fill(Color.accentColor).frame(width: 7, height: 7).accessibilityLabel("Unplayed")
          }
          Text(item.episodeTitle ?? item.title).font(.subheadline).lineLimit(1)
        }
        Text(meta).font(.caption).foregroundStyle(.secondary).lineLimit(1)
      }
    }
  }

  private var picture: some View {
    Color.clear
      .aspectRatio(landscape ? 16 / 9 : 2 / 3, contentMode: .fit)
      .overlay { ArtworkView(thumbnail: item.thumbnail, landscape: landscape) }
      // The progress runs along the picture's bottom edge, cut by its corners.
      .overlay(alignment: .bottomLeading) {
        if item.shownProgress > 0 {
          GeometryReader { proxy in
            ZStack(alignment: .leading) {
              Rectangle().fill(.black.opacity(0.4))
              Rectangle().fill(.white).frame(width: proxy.size.width * item.shownProgress)
            }
          }
          .frame(height: 3)
        }
      }
      .clipShape(RoundedRectangle(cornerRadius: landscape ? 12 : 8))
      .contentShape(Rectangle())
  }

  private var meta: String {
    // A web video from history: the site it is on and when it last played.
    if let site = item.site {
      let played = item.updatedAt.map { $0.formatted(.relative(presentation: .named, unitsStyle: .abbreviated).locale(Language.shared.locale)) }
      return [site, played].compactMap { $0 }.joined(separator: " · ")
    }
    switch item.kind {
    case .show:
      return item.episodes.map { t("\($0) episodes") } ?? t("Series")
    case .episode:
      let number = [item.season.map { t("S\($0)") }, item.episode.map { t("E\($0)") }].compactMap { $0 }.joined(separator: " · ")
      return [number.isEmpty ? nil : number, runtime].compactMap { $0 }.joined(separator: " · ")
    case .event:
      return item.eventLine ?? (item.isLive ? t("Live") : runtime ?? "")
    default:
      // A poster's line is narrow: its year alone, as a library shows it.
      return (landscape ? [item.year.map(String.init), runtime] : [item.year.map(String.init)]).compactMap { $0 }.joined(separator: " · ")
    }
  }

  private var runtime: String? {
    guard let duration = item.duration, duration > 0 else { return nil }
    let minutes = Int(duration / 60)
    return minutes >= 60 ? t("\(minutes / 60) h \(minutes % 60) min") : t("\(max(1, minutes)) min")
  }
}

/// Posters in a grid as wide as the screen: three or more across an
/// iPhone, more on an iPad.
struct PosterGrid: View {
  @Environment(\.horizontalSizeClass) private var sizeClass
  let items: [MediaItem]
  /// The first results are on their way: skeletons in their place.
  var loading = false

  var body: some View {
    let minimum: CGFloat = sizeClass == .regular ? 140 : 100
    LazyVGrid(columns: [GridItem(.adaptive(minimum: minimum), spacing: CardsAcross.spacing, alignment: .top)], spacing: 16) {
      ForEach(items) { item in
        ItemCard(item: item, landscape: false)
      }
      if loading && items.isEmpty {
        ForEach(0..<(sizeClass == .regular ? 14 : 9), id: \.self) { SkeletonCard(landscape: false, index: $0) }
      }
    }
    .padding(.horizontal, CardsAcross.margin)
  }
}

/// Every movie or every show, from a row's See All, as Infuse's library
/// page: three posters across an iPhone, a sort chosen at the top, and
/// with titles in order, an A to Z index down the side to jump with.
struct LibraryGrid: View {
  enum Kind: Hashable { case movies, shows, videos }

  /// The orders the page offers; picking the one in use turns it around.
  enum Order: CaseIterable {
    case added, title, year, unwatched, random

    /// Videos come from history, newest played first.
    @MainActor func name(for kind: Kind) -> String {
      switch self {
      case .added: kind == .videos ? t("Last Played") : t("Date Added")
      case .title: t("Title")
      case .year: t("Year")
      case .unwatched: t("Unwatched")
      case .random: t("Randomly")
      }
    }
  }

  @Environment(AppModel.self) private var model
  @Environment(\.horizontalSizeClass) private var sizeClass
  let kind: Kind
  @State private var order = Order.added
  @State private var ascending = false
  @State private var shuffled: [String] = []

  private var all: [MediaItem] {
    switch kind {
    case .movies: model.browser?.movies ?? []
    case .shows: model.browser?.shows ?? []
    case .videos: model.browser?.videos ?? []
    }
  }

  private var items: [MediaItem] {
    let items = all
    switch order {
    case .added:
      // The server lists the newest first.
      return ascending ? items.reversed() : items
    case .title:
      let sorted = items.sorted { Self.sortTitle($0).localizedStandardCompare(Self.sortTitle($1)) == .orderedAscending }
      return ascending ? sorted : sorted.reversed()
    case .year:
      let sorted = items.sorted { ($0.year ?? 0) < ($1.year ?? 0) }
      return ascending ? sorted : sorted.reversed()
    case .unwatched:
      // Never played, then started, then watched.
      let rank = { (item: MediaItem) in item.unplayed ? 0 : item.shownProgress > 0 ? 1 : 2 }
      let sorted = items.enumerated().sorted { (rank($0.element), $0.offset) < (rank($1.element), $1.offset) }.map(\.element)
      return ascending ? sorted : sorted.reversed()
    case .random:
      let place = Dictionary(uniqueKeysWithValues: shuffled.enumerated().map { ($1, $0) })
      return items.sorted { (place[$0.id] ?? .max) < (place[$1.id] ?? .max) }
    }
  }

  var body: some View {
    let items = items
    ScrollViewReader { reader in
      ScrollView {
        LazyVGrid(columns: columns, alignment: .leading, spacing: 16) {
          ForEach(items) { item in
            ItemCard(item: item, landscape: kind == .videos, small: true).id(item.id)
          }
        }
        .padding(.horizontal, CardsAcross.margin)
        .padding(.vertical)
      }
      .overlay(alignment: .trailing) {
        if order == .title { LetterIndex(items: items) { reader.scrollTo($0, anchor: .top) } }
      }
    }
    .navigationTitle(kind == .movies ? t("Movies") : kind == .shows ? t("Shows") : t("Videos"))
    .navigationBarTitleDisplayMode(.inline)
    .toolbar {
      ToolbarItem(placement: .topBarTrailing) {
        Menu {
          ForEach(Order.allCases.filter { kind != .videos || $0 != .year }, id: \.self) { choice in
            Button {
              if choice == order, choice != .random {
                ascending.toggle()
              } else {
                order = choice
                ascending = choice == .title || choice == .unwatched
                if choice == .random { shuffled = all.map(\.id).shuffled() }
              }
            } label: {
              if choice == order, choice != .random {
                Label(choice.name(for: kind), systemImage: ascending ? "arrow.up" : "arrow.down")
              } else {
                Text(choice.name(for: kind))
              }
            }
          }
        } label: {
          HStack(spacing: 4) {
            Text(order.name(for: kind))
            if order != .random { Image(systemName: ascending ? "arrow.up" : "arrow.down") }
          }
          .foregroundStyle(Color.accentColor)
        }
        .menuOrder(.fixed)
      }
    }
  }

  /// Three posters across an iPhone, or two videos; more on an iPad.
  private var columns: [GridItem] {
    sizeClass == .regular
      ? [GridItem(.adaptive(minimum: kind == .videos ? 220 : 140), spacing: CardsAcross.spacing, alignment: .top)]
      : Array(repeating: GridItem(.flexible(), spacing: CardsAcross.spacing, alignment: .top), count: kind == .videos ? 2 : 3)
  }

  /// The title as it sorts: without leading marks such as 【 or quotes.
  static func sortTitle(_ item: MediaItem) -> String {
    String(item.title.drop { !$0.isLetter && !$0.isNumber })
  }

  /// The index letter a title files under: A to Z, else #.
  static func letter(_ item: MediaItem) -> String {
    guard let first = sortTitle(item).first?.uppercased(), first.count == 1, ("A"..."Z").contains(first) else { return "#" }
    return first
  }
}

/// Letters down the screen's edge; a tap or a drag along them jumps to the
/// first title under the letter.
private struct LetterIndex: View {
  let items: [MediaItem]
  let jump: (String) -> Void

  var body: some View {
    var firsts: [(letter: String, id: String)] = []
    for item in items {
      let letter = LibraryGrid.letter(item)
      if firsts.last?.letter != letter, !firsts.contains(where: { $0.letter == letter }) { firsts.append((letter, item.id)) }
    }
    return GeometryReader { proxy in
      VStack(spacing: 1) {
        ForEach(firsts, id: \.letter) { entry in
          Text(entry.letter).font(.system(size: 11, weight: .semibold)).frame(width: 18, height: 15)
        }
      }
      .foregroundStyle(Color.accentColor)
      .frame(maxHeight: .infinity)
      .contentShape(Rectangle())
      .gesture(DragGesture(minimumDistance: 0).onChanged { value in
        let top = (proxy.size.height - CGFloat(firsts.count) * 16) / 2
        let index = Int((value.location.y - top) / 16)
        if firsts.indices.contains(index) { jump(firsts[index].id) }
      })
    }
    .frame(width: 18)
    .padding(.trailing, 2)
  }
}

struct ArtworkView: View {
  @Environment(AppModel.self) private var model
  let thumbnail: String?
  let landscape: Bool
  /// A picture already loaded that stands in until this one comes.
  var meanwhile: String? = nil
  @State private var image: UIImage?
  /// No picture came: a glyph says so, never while one is on its way.
  @State private var missing = false

  var body: some View {
    Rectangle().fill(.white.opacity(0.08))
      .overlay {
        if let image {
          Image(uiImage: image).resizable().scaledToFill()
        } else if missing {
          Image(systemName: "film").font(.title).foregroundStyle(.tertiary)
        }
      }
      .clipped()
      .task(id: thumbnail) {
        let asked = ContinuousClock.now
        let standIn = meanwhile == nil ? nil : await model.artwork?.kept(meanwhile, landscape: landscape)
        if image == nil { image = standIn }
        let loaded = await model.artwork?.image(for: thumbnail, landscape: landscape) ?? standIn
        guard !Task.isCancelled else { return }
        // One already kept shows at once; one that took a while fades in.
        withAnimation(ContinuousClock.now - asked > .milliseconds(50) ? .easeOut(duration: 0.22) : nil) {
          image = loaded
          missing = loaded == nil
        }
      }
  }
}

/// A show: the episode up next on a detail page, with every season's
/// episodes beneath it to choose from.
struct EpisodesScreen: View {
  @Environment(AppModel.self) private var model
  let show: MediaItem
  @State private var title: String?
  @State private var seasons: [Season] = []
  @State private var chosen: MediaItem?
  /// The owner chose the episode, so a newer answer keeps it.
  @State private var picked = false
  @State private var error: String?

  var body: some View {
    Group {
      if let chosen {
        DetailScreen(item: chosen, show: title ?? show.title, showThumbnail: show.thumbnail, seasons: seasons, versions: show.hasVersions) {
          self.chosen = $0
          picked = true
        }
      } else if let error {
        Text(error).foregroundStyle(.secondary).padding(.horizontal, CardsAcross.margin)
      } else {
        DetailSkeleton(show: show)
      }
    }
    .toolbar(.hidden, for: .tabBar)
    .task {
      guard let browser = model.browser else { return }
      if chosen == nil, let kept = browser.kept(childrenOf: show) { fill(kept) }
      do {
        fill(try await browser.children(of: show))
      } catch where !Browser.cancelled(error) {
        self.error = Browser.describe(error, loading: .episodes)
      } catch {}
    }
  }

  private func fill(_ children: Browser.Children) {
    title = children.title
    seasons = Season.group(children.items)
    let same = picked ? children.items.first { $0.id == chosen?.id } : nil
    chosen = same ?? Self.upNext(children.items)
  }

  /// The episode the page opens on: the first started, else the first
  /// never played, else the first.
  static func upNext(_ episodes: [MediaItem]) -> MediaItem? {
    episodes.first { $0.progress > 0 } ?? episodes.first(where: \.unplayed) ?? episodes.first
  }
}

/// Search the owner's libraries; a link plays as it is.
struct SearchScreen: View {
  @Environment(AppModel.self) private var model
  @State private var text = ""
  @State private var results: [MediaItem] = []
  /// A search is on its way.
  @State private var searching = false
  @State private var message: String?

  var body: some View {
    NavigationStack {
      ScrollView {
        if let message {
          Text(message).foregroundStyle(.secondary).padding()
        }
        if let link {
          Button("Play link") { model.play(url: link) }.buttonStyle(.borderedProminent).padding()
        }
        PosterGrid(items: results, loading: searching).padding(.vertical)
      }
      .navigationTitle(t("Search"))
      .searchable(text: $text, placement: .navigationBarDrawer(displayMode: .always), prompt: t("Movies, shows, or a video link"))
      .textInputAutocapitalization(.never)
      .navigationDestination(for: MediaItem.self) { item in ItemScreen(item: item) }
    }
    .task(id: [text, model.browser == nil ? "" : "ready"]) {
      let query = text.trimmingCharacters(in: .whitespaces)
      guard !query.isEmpty, link == nil, let browser = model.browser else {
        results = []
        message = nil
        searching = false
        return
      }
      message = nil
      searching = true
      try? await Task.sleep(for: .milliseconds(300))
      guard !Task.isCancelled else { return }
      do {
        let found = try await browser.api.search(query)
        guard !Task.isCancelled else { return }
        results = found
        searching = false
        message = results.isEmpty ? t("Nothing in your libraries matches “\(query)”.") : nil
      } catch where !Browser.cancelled(error) {
        searching = false
        message = Browser.describe(error, loading: .search)
      } catch {
        // The next keystroke cancelled this search.
      }
    }
  }

  private var link: String? {
    let trimmed = text.trimmingCharacters(in: .whitespaces)
    return trimmed.range(of: #"^https?://\S+$"#, options: .regularExpression) != nil ? trimmed : nil
  }
}

/// Where a cover goes: a show's episodes or a game's versions, else the
/// item's details.
struct ItemScreen: View {
  let item: MediaItem

  var body: some View {
    if item.opens || item.hasVersions { EpisodesScreen(show: item) } else { RunScreen(item: item) }
  }
}

/// One video, from history or a search, with the run it is in beneath it
/// (a season's episodes, a video's parts, a playlist), from it on, as Yolo
/// would play them next, so another can be chosen, played, or kept offline.
/// A video in no run is its details alone.
struct RunScreen: View {
  @Environment(AppModel.self) private var model
  let item: MediaItem
  @State private var title: String?
  @State private var run: [MediaItem] = []
  @State private var chosen: MediaItem?

  var body: some View {
    DetailScreen(item: chosen ?? item, seasons: run.count > 1 ? Season.group(run) : [], heading: title) { chosen = $0 }
      .task(id: item.id) {
        guard let api = model.browser?.api, let answer = try? await api.sequence(of: item), answer.items.count > 1 else { return }
        // The run starts with the item itself, under the name it came with.
        title = answer.title
        run = [item] + answer.items.dropFirst()
      }
  }
}
