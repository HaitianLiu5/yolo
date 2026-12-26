import SwiftUI
import YoloKit

/// What a cover opens: the item's picture across the top, what it is, Play
/// or Resume where Yolo says it was left, its description, ratings, the
/// people in it, and what it holds, all from the owner's server
/// (`GET /v1/library/items/:id`). For a show it is the episode chosen,
/// under the show's name, with the seasons' episodes to choose from, as
/// Infuse's show page is. Full screen, without the tab bar.
struct DetailScreen: View {
  @Environment(AppModel.self) private var model
  let item: MediaItem
  /// The show an episode belongs to, its seasons, and choosing another.
  var show: String? = nil
  /// The show's picture, on screen until the episode's own comes.
  var showThumbnail: String? = nil
  var seasons: [Season] = []
  /// These are a game's versions, choices of one thing, not a season's run.
  var versions = false
  /// What a run's strip is called when its episodes have no season: the
  /// run's own title, else "Up Next".
  var heading: String? = nil
  var choose: (MediaItem) -> Void = { _ in }
  @State private var details: ItemDetails?
  @State private var error: String?
  @State private var expanded = false

  var body: some View {
    ScrollView {
      VStack(spacing: 16) {
        header
        VStack(spacing: 6) {
          facts
          if let genres = details?.genres, !genres.isEmpty {
            Text(genres.map(genreName).joined(separator: ", ")).font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(.center)
          } else if waiting && described {
            Skeleton { SkeletonLine(font: .subheadline) }.frame(width: 160)
          }
        }
        .padding(.horizontal, CardsAcross.margin)
        HStack(spacing: 12) {
          PlayButton(position: position, duration: duration) { model.resume(item) }
          if downloadable { DownloadButton(item: item) }
        }
        .frame(maxWidth: 480)
        .padding(.horizontal, 40)
        VStack(alignment: .leading, spacing: 20) {
          if let description = details?.description {
            Text(description)
              .font(.callout)
              .lineLimit(expanded ? nil : 3)
              .frame(maxWidth: 720, alignment: .leading)
              .onTapGesture { withAnimation { expanded.toggle() } }
          } else if waiting {
            DescriptionSkeleton()
          }
          ForEach(seasons) { season in
            EpisodeStrip(season: season, versions: versions, heading: heading, chosen: item.id, choose: choose)
          }
          if let ratings = details?.ratings, !ratings.isEmpty {
            HStack(spacing: 20) {
              ForEach(ratings, id: \.self) { rating in
                Label {
                  Text(rating.value.formatted(.number.precision(.fractionLength(0...1))) + (rating.source.map { " \(ratingSource($0))" } ?? ""))
                } icon: {
                  Image(systemName: rating.source == "you" ? "person.fill" : "star.fill").foregroundStyle(.yellow)
                }
                .font(.subheadline)
              }
            }
          }
          if let people = details?.people, !people.isEmpty {
            PeopleRow(people: people)
          } else if waiting && described {
            PeopleSkeleton()
          }
          information
          ForEach(details?.attributions ?? [], id: \.self) { notice in
            Group {
              if let url = notice.url { Link(notice.text, destination: url) } else { Text(notice.text) }
            }
            .font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.leading)
          }
          if let error {
            Text(error).font(.footnote).foregroundStyle(.secondary)
          }
        }
        .frame(maxWidth: Self.readable, alignment: .leading)
        .padding(.horizontal, CardsAcross.margin)
        .frame(maxWidth: .infinity)
      }
      .padding(.bottom, 24)
    }
    .ignoresSafeArea(edges: .top)
    .toolbarBackground(.hidden, for: .navigationBar)
    .toolbar(.hidden, for: .tabBar)
    .navigationBarTitleDisplayMode(.inline)
    .task(id: [item.id, Language.shared.shown.rawValue]) {
      // Another episode's details never stand in for this one's.
      details = model.browser?.kept(detailsOf: item)
      error = nil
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
      if !shown { Task { if let answer = try? await model.browser?.details(of: item) { details = answer } } }
    }
  }

  private var header: some View {
    DetailHeader(thumbnail: item.thumbnail, meanwhile: showThumbnail) {
      Text(name).font(show == nil ? .title.bold() : .title3.weight(.semibold))
        .lineLimit(3).minimumScaleFactor(0.7)
      if let episode = episodeLine {
        Text(episode).font(show == nil ? .headline : .title2.bold())
      }
    }
  }

  /// The show's name, or the item's own: in this screen's language once the
  /// details have it, and what the card said until then.
  private var name: String {
    let known = show != nil || item.kind == .episode ? details?.series?.title : details?.title
    return known ?? show ?? item.title
  }

  private var episodeLine: String? {
    guard item.kind == .episode else { return nil }
    let number = [item.season.map { "S\($0)" }, item.episode.map { "E\($0)" }].compactMap { $0 }.joined(separator: " • ")
    return [number.isEmpty ? nil : number, details?.series?.episodeTitle ?? item.episodeTitle].compactMap { $0 }.joined(separator: " - ")
  }

  /// The details are on their way: skeletons keep their places.
  private var waiting: Bool { details == nil && error == nil }

  /// A movie or an episode has genres, ratings, and people; a web video
  /// seldom does, so nothing holds a place for them.
  private var described: Bool { item.site == nil }

  private var duration: Double? { details?.duration ?? item.duration }

  /// One video to keep offline: not a show or a season, and not live.
  private var downloadable: Bool { item.kind != .show && item.kind != .season && !item.isLive }

  /// Yolo's progress, unless the item was watched to its end.
  private var position: Double? {
    let watched = details?.watched ?? item.watched
    let at = details?.position ?? item.position
    guard let at, at > 0, !watched || item.progress > 0 else { return nil }
    return at
  }

  /// The site a web video is on, how long it runs, when it came out, and
  /// its rating in a box, as Infuse's line is.
  private var facts: some View {
    HStack(spacing: 14) {
      if let site = item.site { Text(site) }
      if let duration, duration > 0 {
        let minutes = Int(duration / 60)
        Text(minutes >= 60 ? "\(minutes / 60) h \(minutes % 60) min" : "\(max(1, minutes)) min")
      }
      if let released = Self.released(details?.date) {
        Text(released)
      } else if let year = details?.year ?? item.year {
        Text(String(year))
      }
      if let rating = details?.contentRating {
        Text(rating).font(.caption.weight(.semibold))
          .padding(.horizontal, 5).padding(.vertical, 1)
          .overlay { RoundedRectangle(cornerRadius: 3).stroke(.secondary, lineWidth: 1) }
      }
    }
    .font(.subheadline)
    .foregroundStyle(.secondary)
  }

  /// What the source says about it beyond the story: who published it, its
  /// studio, and its audio and subtitles.
  @ViewBuilder private var information: some View {
    let rows = [
      (t("Channel"), details?.channel),
      (t("Studio"), details?.studio),
      (t("Audio"), details.flatMap { $0.audio.isEmpty ? nil : $0.audio.map { trackName($0.name, language: $0.language) }.joined(separator: ", ") }),
      (t("Subtitles"), details.flatMap { $0.subtitles.isEmpty ? nil : $0.subtitles.map { trackName($0.name, language: $0.language) }.joined(separator: ", ") }),
    ].compactMap { label, value in value.map { (label, $0) } }
    if !rows.isEmpty {
      VStack(alignment: .leading, spacing: 10) {
        ForEach(rows, id: \.0) { label, value in
          VStack(alignment: .leading, spacing: 2) {
            Text(label).font(.caption).foregroundStyle(.secondary)
            Text(value).font(.subheadline)
          }
        }
      }
    }
  }

  /// How wide the page's text runs on an iPad: wider is hard to read.
  static let readable: CGFloat = 820

  /// "2026-10-09" as "Oct 9, 2026"; a year alone is left to the year.
  static func released(_ date: String?) -> String? {
    guard let date, date.count == 10, let day = try? Date(date, strategy: .iso8601.year().month().day()) else { return nil }
    // The day as written, not that midnight in UTC seen from here.
    var style = Date.FormatStyle.dateTime.month(.abbreviated).day().year().locale(Language.shared.locale)
    style.timeZone = TimeZone(identifier: "UTC")!
    return day.formatted(style)
  }
}

/// The landscape picture, fading into the page, with the title over it.
struct DetailHeader<Title: View>: View {
  @Environment(\.horizontalSizeClass) private var sizeClass
  let thumbnail: String?
  var meanwhile: String? = nil
  @ViewBuilder let title: Title

  var body: some View {
    backdrop
      .overlay { ArtworkView(thumbnail: thumbnail, landscape: true, meanwhile: meanwhile) }
      .clipped()
      .overlay {
        LinearGradient(colors: [.clear, .clear, Color(.systemBackground)], startPoint: .top, endPoint: .bottom)
      }
      .overlay(alignment: .bottom) {
        VStack(spacing: 4) { title }
          .multilineTextAlignment(.center)
          .padding(.horizontal, CardsAcross.margin)
      }
  }

  /// A phone's picture is 4:3 of its width; an iPad's, as wide as the page,
  /// stops at half the screen so what it is and Play show without scrolling.
  @ViewBuilder private var backdrop: some View {
    if sizeClass == .regular {
      Color.clear.frame(maxWidth: .infinity).containerRelativeFrame(.vertical) { height, _ in height / 2 }
    } else {
      Color.clear.aspectRatio(4 / 3, contentMode: .fit)
    }
  }
}

/// A show's page while its episodes are on their way: the picture and name
/// its card had, and the places of the rest.
struct DetailSkeleton: View {
  let show: MediaItem

  var body: some View {
    ScrollView {
      VStack(spacing: 16) {
        DetailHeader(thumbnail: show.thumbnail) {
          Text(show.title).font(.title3.weight(.semibold)).lineLimit(3).minimumScaleFactor(0.7)
          Skeleton { SkeletonLine(font: .title2.bold()) }.frame(width: 220)
        }
        VStack(spacing: 6) {
          Skeleton { SkeletonLine(font: .subheadline) }.frame(width: 160)
          Skeleton { SkeletonLine(font: .subheadline) }.frame(width: 160)
        }
        Skeleton {
          HStack(spacing: 12) {
            Capsule().frame(height: 50)
            Circle().frame(width: 50, height: 50)
          }
        }
        .frame(maxWidth: 480)
        .padding(.horizontal, 40)
        VStack(alignment: .leading, spacing: 20) {
          DescriptionSkeleton()
          VStack(alignment: .leading, spacing: 10) {
            Skeleton { SkeletonLine(font: .title3.bold()) }.frame(width: 120)
            ScrollView(.horizontal, showsIndicators: false) {
              HStack(alignment: .top, spacing: 12) {
                ForEach(0..<5, id: \.self) { index in
                  Skeleton(index: index) {
                    VStack(alignment: .leading, spacing: 6) {
                      RoundedRectangle(cornerRadius: 10).aspectRatio(16 / 9, contentMode: .fit)
                      SkeletonLine(font: .subheadline, width: 0.8)
                    }
                  }
                  .frame(width: 200)
                }
              }
              .padding(.vertical, 3)
            }
            .scrollDisabled(true)
            .padding(.horizontal, -CardsAcross.margin)
            .contentMargins(.horizontal, CardsAcross.margin, for: .scrollContent)
          }
          PeopleSkeleton()
        }
        .frame(maxWidth: DetailScreen.readable, alignment: .leading)
        .padding(.horizontal, CardsAcross.margin)
        .frame(maxWidth: .infinity)
      }
      .padding(.bottom, 24)
    }
    .ignoresSafeArea(edges: .top)
    .toolbarBackground(.hidden, for: .navigationBar)
    .navigationBarTitleDisplayMode(.inline)
  }
}

/// The three lines a description shows before it is opened.
private struct DescriptionSkeleton: View {
  var body: some View {
    Skeleton {
      VStack(spacing: 0) {
        SkeletonLine(font: .callout)
        SkeletonLine(font: .callout)
        SkeletonLine(font: .callout, width: 0.6)
      }
    }
    .frame(maxWidth: 720)
  }
}

/// The ratings' line and the first of the people, in `PeopleRow`'s boxes.
private struct PeopleSkeleton: View {
  var body: some View {
    VStack(alignment: .leading, spacing: 20) {
      Skeleton { SkeletonLine(font: .subheadline) }.frame(width: 110)
      VStack(alignment: .leading, spacing: 10) {
        Skeleton { SkeletonLine(font: .title3.bold()) }.frame(width: 140)
        HStack(alignment: .top, spacing: 14) {
          ForEach(0..<4, id: \.self) { index in
            Skeleton(index: index) {
              VStack(spacing: 6) {
                Circle().frame(width: 64, height: 64)
                SkeletonLine(font: .caption)
              }
            }
            .frame(width: 76)
          }
        }
      }
    }
  }
}

/// A season's episodes in a row, numbered, the chosen one outlined; a tap
/// chooses one for the page above.
struct EpisodeStrip: View {
  @Environment(AppModel.self) private var model
  let season: Season
  let versions: Bool
  var heading: String? = nil
  let chosen: String
  let choose: (MediaItem) -> Void

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      Group {
        if versions {
          Text("Versions")
        } else if season.episodes.allSatisfy({ $0.season == nil }) {
          Text(heading ?? t("Up Next")).lineLimit(1)
        } else {
          Text("Season \(season.number)")
        }
      }
      .font(.title3.bold())
      ScrollViewReader { reader in
        ScrollView(.horizontal, showsIndicators: false) {
          LazyHStack(alignment: .top, spacing: 12) {
            ForEach(season.episodes) { episode in
              Button { withAnimation { choose(episode) } } label: { card(episode) }
                .buttonStyle(.plain)
                .id(episode.id)
            }
          }
          .padding(.vertical, 3)
        }
        .task(id: season.id) { await model.artwork?.prefetch(season.episodes.map(\.thumbnail), landscape: true) }
        .padding(.horizontal, -CardsAcross.margin)
        .contentMargins(.horizontal, CardsAcross.margin, for: .scrollContent)
        .onAppear { reader.scrollTo(chosen, anchor: .leading) }
      }
    }
  }

  private func card(_ episode: MediaItem) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      Color.clear
        .aspectRatio(16 / 9, contentMode: .fit)
        .overlay { ArtworkView(thumbnail: episode.thumbnail, landscape: true) }
        .overlay(alignment: .bottomLeading) {
          if episode.shownProgress > 0 {
            GeometryReader { proxy in
              ZStack(alignment: .leading) {
                Rectangle().fill(.black.opacity(0.4))
                Rectangle().fill(.white).frame(width: proxy.size.width * episode.shownProgress)
              }
            }
            .frame(height: 3)
          }
        }
        .clipShape(RoundedRectangle(cornerRadius: 10))
        .overlay {
          if episode.id == chosen {
            RoundedRectangle(cornerRadius: 12).stroke(Color.accentColor, lineWidth: 3).padding(-3)
          }
        }
      HStack(alignment: .firstTextBaseline, spacing: 5) {
        if episode.unplayed { Circle().fill(Color.accentColor).frame(width: 7, height: 7) }
        Text([episode.episode.map { "\($0)." }, episode.episodeTitle ?? episode.title].compactMap { $0 }.joined(separator: " "))
          .font(.subheadline).lineLimit(2).multilineTextAlignment(.leading)
      }
    }
    .frame(width: 200)
  }
}

/// Play, or Resume at the time Yolo recorded, as Infuse draws it: a light
/// capsule filled white as far as it played, dark text on it. A position
/// under half a minute is no place to resume from, so it offers Play.
struct PlayButton: View {
  let position: Double?
  let duration: Double?
  let action: () -> Void

  private var resume: Double? { position.flatMap { $0 >= 30 ? $0 : nil } }

  var body: some View {
    Button(action: action) {
      HStack(spacing: 6) {
        if let resume {
          Text("Resume").fontWeight(.semibold) + Text(" " + Self.clock(resume)).foregroundStyle(.black.opacity(0.6))
        } else {
          Image(systemName: "play.fill")
          Text("Play").fontWeight(.semibold)
        }
      }
      .font(.headline.monospacedDigit())
      .foregroundStyle(.black)
      .frame(maxWidth: .infinity, minHeight: 50)
      .background {
        GeometryReader { proxy in
          ZStack(alignment: .leading) {
            Capsule().fill(resume == nil ? .white : Color(white: 0.72))
            if let resume, let duration, duration > 0 {
              Rectangle().fill(.white).frame(width: proxy.size.width * min(1, resume / duration))
            }
          }
        }
      }
      .clipShape(Capsule())
    }
    .buttonStyle(.plain)
  }

  static func clock(_ seconds: Double) -> String {
    let total = Int(seconds)
    return String(format: "%02d:%02d:%02d", total / 3600, total / 60 % 60, total % 60)
  }
}

/// The cast first, then the crew, in a row that scrolls sideways.
struct PeopleRow: View {
  let people: [ItemDetails.Person]

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      Text("Cast and Crew").font(.title3.bold())
      ScrollView(.horizontal, showsIndicators: false) {
        LazyHStack(alignment: .top, spacing: 14) {
          ForEach(Array(people.enumerated()), id: \.offset) { _, person in
            VStack(spacing: 6) {
              PersonFace(person: person)
              Text(person.name).font(.caption).lineLimit(2).multilineTextAlignment(.center)
              Text(Self.part(person))
                .font(.caption2).foregroundStyle(.secondary).lineLimit(2).multilineTextAlignment(.center)
            }
            .frame(width: 76)
          }
        }
      }
      .padding(.horizontal, -CardsAcross.margin)
      .contentMargins(.horizontal, CardsAcross.margin, for: .scrollContent)
    }
  }

  /// A cast member's character, unless it is their own name (someone who
  /// plays themself); crew by their job.
  static func part(_ person: ItemDetails.Person) -> String {
    if person.role != "cast", person.character == nil { return roleName(person.role) }
    guard let character = person.character, character != person.name else { return "" }
    return character
  }
}

/// Someone's photo in a circle, or their initials until it comes and when
/// there is none.
struct PersonFace: View {
  @Environment(AppModel.self) private var model
  let person: ItemDetails.Person
  @State private var image: UIImage?

  var body: some View {
    Circle().fill(.white.opacity(0.1))
      .overlay {
        if let image {
          // A portrait's face is near its top.
          Color.clear.overlay(alignment: .top) { Image(uiImage: image).resizable().scaledToFill() }
        } else {
          Text(initials).font(.headline).foregroundStyle(.secondary)
        }
      }
      .frame(width: 64, height: 64)
      .clipShape(Circle())
      .task(id: person.photo) { image = await model.artwork?.image(for: person.photo, landscape: false) }
  }

  private var initials: String {
    person.name.split(separator: " ").prefix(2).compactMap(\.first).map(String.init).joined()
  }
}
