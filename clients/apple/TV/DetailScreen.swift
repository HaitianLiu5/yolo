import SwiftUI
import YoloKit

/// Where a card goes: a show's episodes or a game's versions, else the
/// item's details, as on the iPhone and iPad.
struct ItemScreen: View {
  let item: MediaItem

  var body: some View {
    if item.opens || item.hasVersions { EpisodesScreen(show: item) } else { RunScreen(item: item) }
  }
}

/// A show: the episode up next on a detail page, with every season's
/// episodes beneath it, each playing at a press.
struct EpisodesScreen: View {
  @Environment(AppModel.self) private var model
  let show: MediaItem
  @State private var title: String?
  @State private var seasons: [Season] = []
  @State private var next: MediaItem?
  @State private var error: String?

  var body: some View {
    Group {
      if let next {
        DetailScreen(item: next, show: title ?? show.title, seasons: seasons, versions: show.hasVersions)
      } else if let error {
        Text(error).foregroundStyle(.secondary).padding(.horizontal, 80)
      } else {
        DetailScreen(item: show, waitingFor: true)
      }
    }
    .task { await load() }
    .onChange(of: model.player.isPresented) { _, shown in
      // Back from playing: another episode may be up next.
      if !shown { Task { await load() } }
    }
  }

  private func load() async {
    guard let browser = model.browser else { return }
    if next == nil, let kept = browser.kept(childrenOf: show) { fill(kept) }
    do {
      fill(try await browser.children(of: show))
    } catch where !Browser.cancelled(error) {
      self.error = Browser.describe(error, loading: .episodes)
    } catch {}
  }

  private func fill(_ children: Browser.Children) {
    title = children.title
    seasons = Season.group(children.items)
    next = DetailFacts.upNext(children.items)
    error = next == nil ? t("Nothing here yet") : nil
  }
}

/// One video with the run it is in beneath it (a season's episodes, a
/// video's parts, a playlist), from it on, as Yolo would play them next. A
/// video in no run is its details alone.
struct RunScreen: View {
  @Environment(AppModel.self) private var model
  let item: MediaItem
  @State private var title: String?
  @State private var run: [MediaItem] = []

  var body: some View {
    DetailScreen(item: item, seasons: run.isEmpty ? [] : Season.group(run), heading: title)
      .task(id: item.id) {
        guard let api = model.browser?.api, let answer = try? await api.sequence(of: item), answer.items.count > 1 else { return }
        title = answer.title
        // The page itself is the item the run starts with.
        run = Array(answer.items.dropFirst())
      }
  }
}

/// What a card opens: the item's picture behind the page's top right, what
/// it is, Play or Resume where Yolo says it was left, its description, what
/// it holds, its ratings, and the people in it, all from the owner's server
/// (`GET /v1/library/items/:id`), as the iPhone's page. Everything below
/// Play takes the focus, which is how the Siri Remote scrolls to it.
struct DetailScreen: View {
  @Environment(AppModel.self) private var model
  let item: MediaItem
  /// The show an episode belongs to, and its seasons.
  var show: String? = nil
  var seasons: [Season] = []
  /// These are a game's versions, choices of one thing, not a season's run.
  var versions = false
  /// What a run's shelf is called when its episodes have no season: the
  /// run's own title, else "Up Next".
  var heading: String? = nil
  /// The item is a show whose episodes are on their way: nothing to play yet.
  var waitingFor = false
  @State private var details: ItemDetails?
  @State private var error: String?
  @State private var expanded = false
  /// The picture dims once the page is read past its top.
  @State private var scrolled = false

  private static let margin: CGFloat = 80
  private static let readable: CGFloat = 1100

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 48) {
        VStack(alignment: .leading, spacing: 24) {
          header
          play
          story
        }
        .padding(.horizontal, Self.margin)
        .focusSection()
        ForEach(seasons) { season in
          Shelf(title: Text(name(of: season)), items: season.episodes, landscape: true, plays: true)
        }
        if let people = details?.people, !people.isEmpty {
          PeopleShelf(people: people)
        }
        information
        if let error {
          Text(error).font(.callout).foregroundStyle(.secondary).padding(.horizontal, Self.margin)
        }
      }
      .padding(.vertical, 40)
      .frame(maxWidth: .infinity, alignment: .leading)
    }
    .onScrollGeometryChange(for: Bool.self) { $0.contentOffset.y + $0.contentInsets.top > 200 } action: { _, now in
      withAnimation(.easeOut(duration: 0.22)) { scrolled = now }
    }
    .background(alignment: .topTrailing) { backdrop.opacity(scrolled ? 0.15 : 1).ignoresSafeArea() }
    .task(id: [item.id, Language.shared.shown.rawValue, waitingFor ? "waiting" : ""]) {
      // Another episode's details never stand in for this one's.
      details = model.browser?.kept(detailsOf: item)
      error = nil
      guard !waitingFor else { return }
      do {
        let answer = try await model.browser?.details(of: item)
        guard !Task.isCancelled else { return }
        withAnimation(.easeOut(duration: 0.22)) { details = answer }
      } catch where !Browser.cancelled(error) {
        // The page still plays from what the card knew.
        if details == nil { self.error = Browser.describe(error, loading: .details) }
      } catch {}
    }
    .onChange(of: model.player.isPresented) { _, shown in
      // Back from playing: Yolo has the new position.
      if !shown, !waitingFor { Task { if let answer = try? await model.browser?.details(of: item) { details = answer } } }
    }
  }

  private var page: DetailFacts { DetailFacts(item: item, details: details, show: show) }

  /// The details are on their way: skeletons keep their places.
  private var waiting: Bool { details == nil && error == nil }

  private func name(of season: Season) -> String {
    if versions { return t("Versions") }
    if season.episodes.allSatisfy({ $0.season == nil }) { return heading ?? t("Up Next") }
    return t("Season \(season.number)")
  }

  /// The picture, fading into the page to its left and below.
  private var backdrop: some View {
    ArtworkView(thumbnail: item.thumbnail, landscape: true)
      .frame(width: 1200, height: 675)
      .mask { LinearGradient(colors: [.clear, .black.opacity(0.7)], startPoint: .leading, endPoint: .trailing) }
      .mask { LinearGradient(colors: [.black, .black, .clear], startPoint: .top, endPoint: .bottom) }
      .accessibilityHidden(true)
  }

  private var header: some View {
    VStack(alignment: .leading, spacing: 12) {
      Text(page.name).font(.largeTitle.bold()).lineLimit(2).minimumScaleFactor(0.7)
      if let episode = page.episodeLine {
        Text(episode).font(.title3.weight(.semibold)).lineLimit(2)
      }
      HStack(spacing: 24) {
        if let site = item.site { Text(site) }
        if let runtime = page.runtime { Text(runtime) }
        if let released = page.released { Text(released) }
        if let rating = details?.contentRating {
          Text(rating).font(.caption.weight(.semibold))
            .padding(.horizontal, 10).padding(.vertical, 2)
            .overlay { RoundedRectangle(cornerRadius: 6).stroke(.secondary, lineWidth: 2) }
        }
        ForEach(details?.ratings ?? [], id: \.self) { rating in
          HStack(spacing: 8) {
            Image(systemName: rating.source == "you" ? "person.fill" : "star.fill").foregroundStyle(.yellow)
            Text(DetailFacts.rating(rating))
          }
        }
      }
      .font(.callout)
      .foregroundStyle(.secondary)
      if let genres = page.genres {
        Text(genres).font(.callout).foregroundStyle(.secondary)
      } else if waiting && page.described {
        Skeleton { SkeletonLine(font: .callout) }.frame(width: 300)
      }
    }
    .frame(maxWidth: Self.readable, alignment: .leading)
  }

  @ViewBuilder private var play: some View {
    if waitingFor {
      Skeleton { Capsule().frame(width: 320, height: 66) }
    } else {
      Button { model.resume(item) } label: {
        if let at = DetailFacts.resume(page.position) {
          Text("Resume") + Text(verbatim: " " + DetailFacts.clock(at)).foregroundStyle(.secondary)
        } else {
          Label("Play", systemImage: "play.fill")
        }
      }
      .monospacedDigit()
    }
  }

  /// The description, three lines until a press opens the rest.
  @ViewBuilder private var story: some View {
    if let description = details?.description {
      Button { withAnimation { expanded.toggle() } } label: {
        Text(description).font(.callout).lineLimit(expanded ? nil : 3).multilineTextAlignment(.leading)
          .frame(maxWidth: Self.readable, alignment: .leading)
      }
      .buttonStyle(ReadingButtonStyle())
    } else if waiting {
      Skeleton {
        VStack(spacing: 0) {
          SkeletonLine(font: .callout)
          SkeletonLine(font: .callout)
          SkeletonLine(font: .callout, width: 0.6)
        }
      }
      .frame(maxWidth: Self.readable)
    }
  }

  /// What the source says beyond the story, and the notices its databases
  /// ask for. It takes the focus as one, to be scrolled to.
  @ViewBuilder private var information: some View {
    let rows = page.information
    let notices = details?.attributions ?? []
    if !rows.isEmpty || !notices.isEmpty {
      Button {} label: {
        VStack(alignment: .leading, spacing: 20) {
          ForEach(rows, id: \.label) { label, value in
            VStack(alignment: .leading, spacing: 4) {
              Text(label).font(.caption).foregroundStyle(.secondary)
              Text(value).font(.callout)
            }
          }
          ForEach(notices, id: \.self) { Text($0.text).font(.caption2).foregroundStyle(.secondary) }
        }
        .multilineTextAlignment(.leading)
        .frame(maxWidth: Self.readable, alignment: .leading)
      }
      .buttonStyle(ReadingButtonStyle())
      .padding(.horizontal, Self.margin)
    }
  }
}

/// Text that takes the focus to be read: a light panel behind it, and no
/// growth, which would blur it.
private struct ReadingButtonStyle: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View { Panel(label: configuration.label) }

  private struct Panel: View {
    @Environment(\.isFocused) private var focused
    let label: ButtonStyleConfiguration.Label

    var body: some View {
      label
        .padding(20)
        .background(.white.opacity(focused ? 0.14 : 0), in: RoundedRectangle(cornerRadius: 16))
        .padding(-20)
        .animation(.easeOut(duration: 0.15), value: focused)
    }
  }
}

/// The cast first, then the crew, in a row that scrolls sideways.
private struct PeopleShelf: View {
  let people: [ItemDetails.Person]

  var body: some View {
    VStack(alignment: .leading, spacing: 20) {
      Text("Cast and Crew").font(.title3.bold()).padding(.horizontal, 80)
      ScrollView(.horizontal) {
        LazyHStack(alignment: .top, spacing: 32) {
          ForEach(Array(people.enumerated()), id: \.offset) { _, person in PersonCard(person: person) }
        }
        .padding(.horizontal, 80)
        .padding(.vertical, 24)
      }
      .scrollClipDisabled()
    }
  }
}

/// Someone's photo in a circle, or their initials until it comes and when
/// there is none, with who they are.
private struct PersonCard: View {
  @Environment(AppModel.self) private var model
  let person: ItemDetails.Person
  @State private var image: UIImage?
  @FocusState private var focused: Bool

  var body: some View {
    VStack(spacing: 12) {
      Circle().fill(.white.opacity(0.1))
        .overlay {
          if let image {
            // A portrait's face is near its top.
            Color.clear.overlay(alignment: .top) { Image(uiImage: image).resizable().scaledToFill() }
          } else {
            Text(person.initials).font(.title3).foregroundStyle(.secondary)
          }
        }
        .frame(width: 150, height: 150)
        .clipShape(Circle())
        .scaleEffect(focused ? 1.1 : 1)
        .animation(.easeOut(duration: 0.15), value: focused)
      Text(person.name).font(.caption).lineLimit(2)
      Text(person.part).font(.caption2).foregroundStyle(.secondary).lineLimit(2)
    }
    .multilineTextAlignment(.center)
    .frame(width: 190)
    .focusable()
    .focused($focused)
    .accessibilityElement(children: .combine)
    .task(id: person.photo) { image = await model.artwork?.image(for: person.photo, landscape: false) }
  }
}
