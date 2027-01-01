import SwiftUI
import YoloKit

/// The paired app: Home, Search, and Settings along the top, as tvOS apps
/// are laid out, browsed with the Siri Remote's focus.
struct MainTabs: View {
  @Environment(AppModel.self) private var model

  var body: some View {
    TabView {
      Tab("Home", systemImage: "house") { HomeScreen() }
      Tab("Search", systemImage: "magnifyingglass") { SearchScreen() }
      if model.ask?.availability?.available != false {
        Tab(model.ask?.label ?? t("Ask"), systemImage: "sparkles") { AskScreen() }
      }
      Tab("Settings", systemImage: "gear") { SettingsScreen() }
    }
    // Home is still while the agent's choices take the screen.
    .disabled(!model.player.isPresented && model.canvas.choices(at: model.canvasNow) != nil)
    .overlay {
      if !model.player.isPresented {
        CanvasLayer(playing: false)
      }
    }
    .overlay {
      if let title = model.starting {
        StartingOverlay(title: title)
      }
    }
    .alert("Cannot play", isPresented: Binding(get: { model.playError != nil }, set: { if !$0 { model.playError = nil } })) {
      Button("OK", role: .cancel) {}
    } message: {
      Text(model.playError ?? "")
    }
  }
}

struct HomeScreen: View {
  @Environment(AppModel.self) private var model
  @State private var path = NavigationPath()
  @State private var turns = FeatureTurns()
  /// The large picture goes once the rows are read past it.
  @State private var scrolled = false

  private var features: [HomeRows.Feature] { model.browser?.home.features ?? [] }

  var body: some View {
    NavigationStack(path: $path) {
      ScrollView {
        if model.browser == nil {
          VStack(alignment: .leading, spacing: 56) {
            SkeletonShelf(landscape: true)
            SkeletonShelf(landscape: false)
          }
          .padding(.vertical, 40)
        }
        if let browser = model.browser {
          LazyVStack(alignment: .leading, spacing: 56) {
            if let error = browser.error {
              Text(error).foregroundStyle(.secondary)
            }
            if !features.isEmpty {
              FeatureHero(features: features, turns: turns)
            } else if browser.pending.contains(.home) {
              Color.clear.frame(height: 600)
            }
            // What is on now comes before what was playing, as on the
            // player's home (Agent Note 2026-11-04-living-home-and-media-pool).
            FeedShelf(title: Text("Live now"), items: browser.feed.row("live"))
            // On whatever screen it was (Agent Note 2026-10-31-screen-sessions).
            if browser.pending.contains(.history) {
              SkeletonShelf(landscape: true)
            }
            let watching = model.continueWatching
            if !watching.isEmpty {
              ContinueShelf(cards: watching)
            }
            if let recent = browser.home.recent {
              Shelf(title: Text(recent.title), items: recent.items, landscape: true, new: recent.new())
            }
            FeedShelf(title: Text("New for you"), items: browser.feed.row("new"))
            FeedShelf(title: Text("Replays"), items: browser.feed.row("replays"))
            ForEach(browser.home.suited) { row in
              Shelf(title: Text(row.title), items: row.items, landscape: false)
            }
            ForEach(browser.events) { row in
              Shelf(title: Text(row.library.title), items: row.items, landscape: true)
            }
            if !browser.movies.isEmpty {
              Shelf(title: Text("Movies"), items: browser.movies, landscape: false)
            } else if browser.pending.contains(.movies) {
              SkeletonShelf(landscape: false)
            }
            if !browser.shows.isEmpty {
              Shelf(title: Text("Shows"), items: browser.shows, landscape: false)
            } else if browser.pending.contains(.shows) {
              SkeletonShelf(landscape: false)
            }
            if browser.loaded && browser.feed.rows.isEmpty && browser.home.isEmpty && model.continueWatching.isEmpty && browser.events.isEmpty && browser.movies.isEmpty && browser.shows.isEmpty && browser.error == nil {
              Text("Nothing here yet")
                .foregroundStyle(.secondary)
            }
          }
          .padding(.vertical, 40)
        }
      }
      .onScrollGeometryChange(for: Bool.self) { $0.contentOffset.y + $0.contentInsets.top > 300 } action: { _, now in
        withAnimation(.easeOut(duration: 0.3)) { scrolled = now }
      }
      .background {
        if !features.isEmpty {
          FeatureBackdrop(feature: turns.current(of: features), scrolled: scrolled).ignoresSafeArea()
        }
      }
      .navigationDestination(for: MediaItem.self) { item in ItemScreen(item: item) }
    }
    .environment(\.openDetails) { path.append($0) }
    // The tabs show before the server is checked, and the browser after it.
    .task(id: model.screen) { await model.browser?.load() }
    // The rows Yolo fills by itself are asked for again while Home shows.
    .task(id: model.screen) { await model.browser?.keepFeedFresh() }
    .onChange(of: model.player.isPresented) { _, shown in
      if !shown { Task { await model.browser?.load() } }
    }
  }
}

/// One titled row of cards that scrolls sideways under focus.
struct Shelf: View {
  /// A literal is looked up; a library's name from Yolo shows as it is.
  let title: Text
  let items: [MediaItem]
  let landscape: Bool
  /// Its cards play at a press, as a show's episodes do on its page.
  var plays = false
  /// The cards that say New.
  var new: Set<String> = []

  var body: some View {
    VStack(alignment: .leading, spacing: 20) {
      title.font(.title3.bold()).padding(.horizontal, 80)
      ScrollView(.horizontal) {
        LazyHStack(alignment: .top, spacing: 48) {
          ForEach(items) { item in
            ItemCard(item: item, landscape: landscape, plays: plays, new: new.contains(item.id))
          }
        }
        .padding(.horizontal, 80)
        .padding(.vertical, 24)
      }
      .scrollClipDisabled()
    }
  }
}

/// A row whose items are on their way: a bar for its title and cards of the
/// row's own shape across the screen.
struct SkeletonShelf: View {
  let landscape: Bool

  var body: some View {
    VStack(alignment: .leading, spacing: 20) {
      Skeleton { SkeletonLine(font: .title3.bold()) }.frame(width: 260).padding(.horizontal, 80)
      ScrollView(.horizontal) {
        HStack(alignment: .top, spacing: 48) {
          ForEach(0..<(landscape ? 5 : 7), id: \.self) { SkeletonCard(landscape: landscape, index: $0) }
        }
        .padding(.horizontal, 80)
        .padding(.vertical, 24)
      }
      .scrollClipDisabled()
      .scrollDisabled(true)
    }
  }
}

/// An `ItemCard`'s place, in its boxes.
struct SkeletonCard: View {
  let landscape: Bool
  let index: Int

  var body: some View {
    let size = ItemCard.size(landscape: landscape)
    Skeleton(index: index) {
      VStack(alignment: .leading, spacing: 12) {
        RoundedRectangle(cornerRadius: 12).frame(width: size.width, height: size.height)
        SkeletonLine(font: .callout, width: 0.8)
        SkeletonLine(font: .caption, width: 0.45)
      }
    }
    .frame(width: size.width)
  }
}

/// A card: its picture with the progress and watched marks, then its title
/// and one line about it. It opens the item's page. In Continue Watching,
/// among a show's episodes, and for a game a press plays it here at once,
/// and a long press offers its page.
struct ItemCard: View {
  @Environment(AppModel.self) private var model
  @Environment(\.openDetails) private var openDetails
  let item: MediaItem
  let landscape: Bool
  /// The Continue Watching card this is, which another screen may have.
  var card: ContinueItem?
  /// A press plays it, where its page is not what the card is for.
  var plays = false
  /// It was added lately.
  var new = false

  private var opensPage: Bool { item.opens || !(plays || card != nil || item.hasVersions || item.isLive) }

  private var progress: Double { card.map(model.continueProgress) ?? item.shownProgress }

  private var size: CGSize { Self.size(landscape: landscape) }

  static func size(landscape: Bool) -> CGSize {
    landscape ? CGSize(width: 400, height: 225) : CGSize(width: 250, height: 375)
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      if opensPage {
        NavigationLink(value: item) { picture }.buttonStyle(.card)
      } else {
        Button { card?.session.map(model.continueHere) ?? model.play(item) } label: { picture }
          .buttonStyle(.card)
          .contextMenu {
            Button(item.hasVersions ? "All Versions" : "Details") { openDetails(item) }
          }
      }
      Text(item.episodeTitle ?? item.title).font(.callout).lineLimit(1)
      Text(card.map { model.continueLine($0) } ?? item.cardLine()).font(.caption).foregroundStyle(.secondary).lineLimit(1)
    }
    .frame(width: size.width)
  }

  private var picture: some View {
    ArtworkView(thumbnail: item.thumbnail, landscape: landscape)
      .frame(width: size.width, height: size.height)
      .overlay(alignment: .bottom) {
        if progress > 0 {
          GeometryReader { proxy in
            Capsule().fill(.white).frame(width: proxy.size.width * progress, height: 6)
          }
          .frame(height: 6)
          .padding(12)
        }
      }
      .overlay(alignment: .topLeading) { if new { CardBadge(text: t("New")) } }
      .overlay(alignment: .topTrailing) {
        if item.watched {
          Image(systemName: "checkmark.circle.fill").font(.title3).foregroundStyle(.white, .black.opacity(0.5)).padding(10)
        }
      }
  }
}

/// What a card's corner says: New, a start time, or Live.
struct CardBadge: View {
  let text: String
  var live = false

  var body: some View {
    Text(text)
      .font(.caption2.bold())
      .padding(.horizontal, 10).padding(.vertical, 4)
      .background(live ? Color.red : Color.black.opacity(0.6), in: Capsule())
      .foregroundStyle(.white)
      .padding(12)
  }
}

/// A row Yolo fills by itself; nothing when it has no cards.
struct FeedShelf: View {
  @Environment(AppModel.self) private var model
  let title: Text
  let items: [FeedItem]
  @State private var notice: String?

  var body: some View {
    if !items.isEmpty {
      VStack(alignment: .leading, spacing: 20) {
        title.font(.title3.bold()).padding(.horizontal, 80)
        ScrollView(.horizontal) {
          LazyHStack(alignment: .top, spacing: 48) {
            ForEach(items) { item in
              FeedCard(item: item) { notice = $0 }
            }
          }
          .padding(.horizontal, 80)
          .padding(.vertical, 24)
        }
        .scrollClipDisabled()
      }
      .alert(notice ?? "", isPresented: Binding(get: { notice != nil }, set: { if !$0 { notice = nil } })) {
        Button("OK", role: .cancel) {}
      }
    }
  }
}

/// A card of those rows: a press plays it, or says when a game that has not
/// started starts; a long press offers Not Interested and Stop Following.
struct FeedCard: View {
  @Environment(AppModel.self) private var model
  let item: FeedItem
  let say: (String) -> Void
  @Environment(\.openDetails) private var openDetails

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      Button(action: press) { picture }
        .buttonStyle(.card)
        .contextMenu {
          Button(item.item.hasVersions ? "All Versions" : "Details") { openDetails(item.item) }
          Button("Not Interested") { model.browser?.notInterested(item) }
          if let why = item.why, let interest = why.interest {
            Button("Stop Following \(why.title)") { model.browser?.stopFollowing(interest) }
          }
        }
      Text(item.item.title).font(.callout).lineLimit(1)
      Text(item.line).font(.caption).foregroundStyle(.secondary).lineLimit(1)
    }
    .frame(width: 400)
  }

  private func press() {
    if item.isUpcoming {
      say(t("\(item.item.title) starts \(item.live?.startsAt.map(FeedItem.startsAt) ?? t("Soon"))"))
    } else {
      model.play(item.item)
    }
  }

  private var picture: some View {
    Group {
      if let matchup = item.matchup {
        MatchupView(matchup: matchup, live: item.isLive)
      } else {
        ArtworkView(thumbnail: item.item.thumbnail, landscape: true)
      }
    }
    .frame(width: 400, height: 225)
    .overlay(alignment: .topLeading) {
      if let badge = item.badgeText {
        CardBadge(text: badge, live: item.isLive)
      }
    }
    .overlay(alignment: .bottom) {
      if item.item.progress > 0 {
        GeometryReader { proxy in
          Capsule().fill(.white).frame(width: proxy.size.width * item.item.progress, height: 6)
        }
        .frame(height: 6)
        .padding(12)
      }
    }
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
      HStack(spacing: 16) {
        side(matchup.left)
        Text(verbatim: live ? matchup.score : "vs").font(.title3.bold().monospacedDigit()).lineLimit(1).fixedSize()
        side(matchup.right)
      }
      .padding(.horizontal, 16)
    }
  }

  private func side(_ side: FeedItem.Matchup.Side) -> some View {
    VStack(spacing: 8) {
      ArtworkView(thumbnail: side.badge, landscape: false)
        .frame(width: 88, height: 88)
        .clipShape(Circle())
      Text(side.name).font(.caption).lineLimit(1)
    }
    .frame(maxWidth: .infinity)
  }
}

/// Continue Watching: what was watched last on any screen, the last first
/// (Agent Note 2026-10-31-screen-sessions). A card on another screen names
/// it, and one press brings it here with its whole context while that
/// screen pauses.
struct ContinueShelf: View {
  let cards: [ContinueItem]

  var body: some View {
    VStack(alignment: .leading, spacing: 20) {
      Text("Continue Watching").font(.title3.bold()).padding(.horizontal, 80)
      ScrollView(.horizontal) {
        LazyHStack(alignment: .top, spacing: 48) {
          ForEach(cards) { ItemCard(item: $0.item, landscape: true, card: $0) }
        }
        .padding(.horizontal, 80)
        .padding(.vertical, 24)
      }
      .scrollClipDisabled()
    }
  }
}

struct ArtworkView: View {
  @Environment(AppModel.self) private var model
  let thumbnail: String?
  let landscape: Bool
  @State private var image: UIImage?
  /// No picture came: a glyph says so, never while one is on its way.
  @State private var missing = false

  var body: some View {
    ZStack {
      Rectangle().fill(.white.opacity(0.08))
      if let image {
        Image(uiImage: image).resizable().scaledToFill()
      } else if missing {
        Image(systemName: "film").font(.largeTitle).foregroundStyle(.tertiary)
      }
    }
    .clipped()
    .task(id: thumbnail) {
      let asked = ContinuousClock.now
      let loaded = await model.artwork?.image(for: thumbnail, landscape: landscape)
      guard !Task.isCancelled else { return }
      // One already kept shows at once; one that took a while fades in.
      withAnimation(ContinuousClock.now - asked > .milliseconds(50) ? .easeOut(duration: 0.22) : nil) {
        image = loaded
        missing = loaded == nil
      }
    }
  }
}

/// Search the owner's libraries; a link plays as it is.
struct SearchScreen: View {
  @Environment(AppModel.self) private var model
  @State private var path = NavigationPath()
  @State private var text = ""
  @State private var results: [MediaItem] = []
  /// A search is on its way.
  @State private var searching = false
  @State private var message: String?

  private let columns = [GridItem(.adaptive(minimum: 250), spacing: 48, alignment: .top)]

  var body: some View {
    NavigationStack(path: $path) {
      ScrollView {
        if let message {
          Text(message).foregroundStyle(.secondary).padding(80)
        }
        if let link = link {
          Button("Play link") { model.play(url: link) }.padding(80)
        }
        LazyVGrid(columns: columns, spacing: 56) {
          ForEach(results) { item in
            ItemCard(item: item, landscape: false)
          }
          if searching && results.isEmpty {
            ForEach(0..<12, id: \.self) { SkeletonCard(landscape: false, index: $0) }
          }
        }
        .padding(80)
      }
      .searchable(text: $text, prompt: t("Movies, shows, or a video link"))
      .navigationDestination(for: MediaItem.self) { item in ItemScreen(item: item) }
    }
    .environment(\.openDetails) { path.append($0) }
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

/// Shown from the press until the stream's `load` arrives: resolving a
/// source can take a while.
struct StartingOverlay: View {
  let title: String

  var body: some View {
    ZStack {
      Color.black.opacity(0.7).ignoresSafeArea()
      VStack(spacing: 32) {
        ProgressView()
        Text(title).font(.title3)
      }
    }
  }
}
