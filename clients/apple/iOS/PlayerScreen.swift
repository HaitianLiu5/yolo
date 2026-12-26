import AVKit
import MediaPlayer
import SwiftUI
import YoloKit

/// The player, full screen in landscape, with the app's own controls over
/// the picture: close, the picture's size, picture in picture, and the volume along
/// the top; back and forward ten seconds and play or pause in the middle;
/// the title, the timeline (played, buffered, the rest), subtitles, what plays
/// next, settings, and AirPlay along the bottom. A tap shows or hides them, and they hide
/// themselves while it plays; a double tap on the left or right third skips
/// ten seconds back or forward, a press and hold plays at 2× until it lets
/// go, and a vertical swipe sets the brightness on the left half and the
/// volume on the right. Text subtitles and danmaku are drawn over the
/// picture, since AVPlayer cannot attach a sidecar WebVTT file to a stream
/// (Agent Note 2026-10-23-iphone-and-ipad-client).
struct PlayerScreen: View {
  @Environment(AppModel.self) private var model
  @Environment(\.scenePhase) private var scenePhase
  @State private var shown = true
  @State private var size = PictureSize.fit
  /// Where the owner drags the timeline, until they let go.
  @State private var scrubbing: Double?
  @State private var surface = PictureSurface()
  /// Restarts the hiding countdown on each touch.
  @State private var touched = 0
  /// The list of what plays next, beside the picture.
  @State private var listing = false
  /// What double-tapping a side of the picture skipped, shown on that side
  /// for a moment; taps in a row add up.
  @State private var skipped: (seconds: Int, at: Date)?
  /// The hidden system volume slider the volume control and swipes set.
  @State private var volume = SystemVolume()
  /// A vertical swipe in progress: brightness on the left half, volume on
  /// the right, with the level it started from.
  @State private var swipe: (kind: SwipeLevel, from: Double)?
  /// What a swipe set, shown at the top while it moves and a moment after.
  @State private var level: (kind: SwipeLevel, value: Double, at: Date)?
  /// A press and hold on the picture is on: at 2× (`player.speedHeld`), or
  /// at 2× or faster already, where it changes nothing.
  @State private var holding = false
  /// A press held past half a second that could not speed up, which acts
  /// as a tap when it lifts.
  @State private var pressStaysTap = false
  /// The press on the picture began while a menu showed: it closes the
  /// menu and does nothing else.
  @State private var pressClosesMenu = false

  /// Where the bottom controls begin, which the subtitles stay above.
  @State private var controlsTop: CGFloat?

  private var player: Player { model.player }
  /// The height of every button and capsule over the picture, as Infuse's.
  static let control: CGFloat = 40

  var body: some View {
    ZStack {
      Color.black.ignoresSafeArea()
      PictureView(surface: surface, player: player.player, caption: player.caption, danmaku: model.danmaku,
                  time: { player.position }, fill: size == .fill,
                  controlsTop: shown && player.current != nil ? controlsTop : nil)
        // Fit keeps clear of the side with the camera but takes the whole
        // height, home indicator's strip included, as Infuse's does.
        .ignoresSafeArea(edges: size == .fit ? .vertical : .all)
      SystemVolumeView(system: volume).frame(width: 1, height: 1).opacity(0.01).allowsHitTesting(false)
      GeometryReader { proxy in
        Color.clear.contentShape(Rectangle())
          .onTapGesture(count: 2) { location in doubleTapped(at: location.x, width: proxy.size.width) }
          .onTapGesture { withAnimation(.easeInOut(duration: 0.2)) { shown.toggle() } }
          .gesture(
            DragGesture(minimumDistance: 12)
              .onChanged { value in swiped(value, in: proxy.size) }
              .onEnded { _ in swipeEnded() }
          )
          .gesture(PressAndHold(pressed: { pressClosesMenu = $0 }, began: holdBegan, ended: holdEnded(lifted:)))
      }
      .ignoresSafeArea()
      if player.speedHeld {
        SpeedChip(speed: Player.holdSpeed)
          .frame(maxHeight: .infinity, alignment: .top)
          .padding(.top, 16)
          .allowsHitTesting(false)
          .transition(.opacity.combined(with: .offset(y: -4)))
      }
      if let level {
        LevelBadge(kind: level.kind, value: level.value)
          .frame(maxHeight: .infinity, alignment: .top)
          .padding(.top, 16)
          .allowsHitTesting(false)
          .transition(.opacity)
      }
      if let skipped {
        SkipOverlay(seconds: skipped.seconds, start: skipped.at)
          .ignoresSafeArea()
          .allowsHitTesting(false)
      }
      // Nothing loaded while the player closes: no empty controls.
      if shown, player.current != nil || model.starting != nil {
        controls.transition(.opacity)
      }
      if listing, player.current != nil {
        Color.black.opacity(0.3).ignoresSafeArea()
          .onTapGesture { withAnimation { listing = false } }
        HStack {
          Spacer()
          UpNextPanel(model: model) { withAnimation { listing = false } }
        }
        .transition(.move(edge: .trailing))
      }
    }
    // UIKit hosts this screen, so it takes nothing from the app's environment.
    .environment(\.locale, Language.shared.locale)
    .statusBarHidden()
    .persistentSystemOverlays(.hidden)
    // A move to a screen someone else is watching asks first.
    .alert("Play there instead?", isPresented: Binding(get: { model.busy != nil }, set: { if !$0 { model.busy = nil } }), presenting: model.busy) { move in
      Button("Play there instead") { model.answerBusy(move, replace: true) }
      Button("Cancel", role: .cancel) { model.answerBusy(move, replace: false) }
    } message: { move in
      Text(move.screen.question)
    }
    .task(id: touched) {
      try? await Task.sleep(for: .seconds(4))
      if !Task.isCancelled, player.isPlaying, scrubbing == nil, !listing { withAnimation { shown = false } }
    }
    .onChange(of: shown) { _, now in if now { touched += 1 } }
    // Closed here or by Yolo: browsing, offscreen behind this screen, would
    // not see it end.
    .onChange(of: player.isPresented || model.starting != nil) { _, open in
      if !open { PlayerPresenter.shared.show(false, model: model) }
    }
    // Once it starts playing, the controls hide on their own as after a touch.
    .onChange(of: player.status) { _, status in if status == .playing { touched += 1 } }
    // Back in the app, the picture leaves its window for the player again.
    .onChange(of: scenePhase) { _, phase in if phase == .active { surface.stopPictureInPicture() } }
    .onDisappear { holdEnded(lifted: false) }
  }

  private var controls: some View {
    ZStack {
      // Shade top and bottom so white controls read on any picture.
      LinearGradient(colors: [.black.opacity(0.55), .clear, .clear, .black.opacity(0.65)], startPoint: .top, endPoint: .bottom)
        .ignoresSafeArea()
        .allowsHitTesting(false)
      VStack(spacing: 0) {
        HStack(spacing: 10) {
          GlassButton(systemImage: "xmark", label: "Close") { model.leftPlayer() }
          HStack(spacing: 0) {
            GlassIcon(systemImage: size.symbol, label: size.label) {
              withAnimation(.easeInOut(duration: 0.2)) { size = size.next }
              touched += 1
            }
            if surface.pictureInPicturePossible {
              GlassIcon(systemImage: "pip.enter", label: "Picture in Picture") { surface.startPictureInPicture() }
            }
          }
          .glassCapsule()
          Spacer()
          VolumeControl(system: volume)
            .glassCapsule()
        }
        Spacer()
        // The moment's picture takes this room while the owner scrubs.
        transport.opacity(scrubbing == nil ? 1 : 0)
        Spacer()
        bottom
          .onGeometryChange(for: CGFloat.self) { $0.frame(in: .global).minY } action: { controlsTop = $0 }
      }
      .padding(.horizontal, 12)
      .padding(.top, 24)
      .padding(.bottom, 12)
    }
  }

  private var transport: some View {
    HStack(spacing: 56) {
      Button { seek(by: -10) } label: { Image(systemName: "gobackward.10") }
        .accessibilityLabel("Back 10 seconds")
      Button {
        if player.isPlaying { player.player.pause() } else { player.player.play() }
        touched += 1
      } label: {
        // A ring turning around play from the tap until it plays and while
        // it buffers, as Infuse's.
        switch player.current == nil ? .loading : player.status {
        case .loading, .buffering:
          Image(systemName: "play.fill").font(.system(size: 30)).frame(width: 72, height: 64)
            .overlay { LoadingRing() }
        case .playing:
          Image(systemName: "pause.fill").font(.system(size: 54)).frame(width: 72, height: 64)
        default:
          Image(systemName: "play.fill").font(.system(size: 54)).frame(width: 72, height: 64)
        }
      }
      .accessibilityLabel(player.isPlaying ? "Pause" : "Play")
      Button { seek(by: 10) } label: { Image(systemName: "goforward.10") }
        .accessibilityLabel("Forward 10 seconds")
    }
    .font(.system(size: 28))
    .foregroundStyle(.white)
    .buttonStyle(.pressable)
  }

  private var bottom: some View {
    TimelineView(.periodic(from: .now, by: 0.5)) { _ in
      let duration = player.duration ?? 0
      let position = scrubbing ?? player.position
      VStack(alignment: .leading, spacing: 8) {
        HStack(alignment: .bottom) {
          VStack(alignment: .leading, spacing: 2) {
            if let subtitle = player.subtitle {
              Text(subtitle).font(.system(size: 13, weight: .medium)).lineLimit(1)
                .foregroundStyle(.white.opacity(0.85))
            }
            if let title = player.title ?? model.starting {
              Text(title).font(.title3.weight(.semibold)).lineLimit(1)
            }
          }
          .foregroundStyle(.white)
          .shadow(color: .black.opacity(0.4), radius: 4)
          Spacer(minLength: 16)
          HStack(spacing: 0) {
            if !player.tracks.subtitles.isEmpty { SubtitlesMenu(model: model) }
            GlassIcon(systemImage: "list.bullet", label: "Up Next") {
              withAnimation { listing = true }
            }
            SettingsMenu(model: model)
            AirPlayButton().frame(width: PlayerScreen.control + 4, height: PlayerScreen.control)
          }
          .glassCapsule()
        }
        VStack(spacing: 4) {
          Timeline(
            position: position, buffered: player.bufferedEnd, duration: duration,
            preview: scrubbing.map { ScrubPreview(image: model.previews.image(near: $0), time: $0, showsPicture: model.previews.available) },
            aspect: player.player.currentItem?.presentationSize
          ) { value in
            if scrubbing == nil { model.previews.began() }
            scrubbing = value
            model.previews.scrub(to: value, duration: duration)
            touched += 1
          } onEnd: { value in
            scrubbing = nil
            model.previews.ended()
            model.seekHere(to: value)
          }
          HStack {
            Text(Self.clock(position))
            Spacer()
            Text("-" + Self.clock(max(0, duration - position)))
          }
          .font(.caption.monospacedDigit())
          .foregroundStyle(.white.opacity(0.75))
        }
      }
    }
  }

  /// A double tap on the left or right third of the picture skips back or
  /// forward ten seconds; the middle third does nothing.
  private func doubleTapped(at x: CGFloat, width: CGFloat) {
    guard width > 0, player.current != nil else { return }
    let step: Int
    switch x / width {
    case ..<(1.0 / 3): step = -10
    case (2.0 / 3)...: step = 10
    default: return
    }
    seek(by: Double(step))
    let now = Date()
    let total = skipped.map { $0.seconds.signum() == step.signum() && now.timeIntervalSince($0.at) < 1.2 ? $0.seconds + step : step } ?? step
    skipped = (total, now)
    Task {
      try? await Task.sleep(for: .seconds(SkipOverlay.duration))
      if skipped?.at == now { skipped = nil }
    }
  }

  /// A press and hold on the picture, after half a second without moving,
  /// plays at 2× and hides the controls until the finger lifts, then goes
  /// back to the owner's speed, as the player's (Agent Note
  /// 2026-10-23-iphone-and-ipad-client). Paused, live, or while the owner
  /// scrubs or a list or question is up, it stays a tap; a press that
  /// closes a menu does only that.
  private func holdBegan() {
    if pressClosesMenu { return }
    guard scrubbing == nil, !listing, model.busy == nil, swipe == nil, player.holdSpeed(true) else {
      pressStaysTap = true
      return
    }
    holding = true
    if player.speedHeld { withAnimation(.easeOut(duration: 0.2)) { shown = false } }
  }

  /// `lifted` when the finger let go, not when the press was cancelled.
  private func holdEnded(lifted: Bool) {
    if pressStaysTap {
      pressStaysTap = false
      if lifted { withAnimation(.easeInOut(duration: 0.2)) { shown.toggle() } }
    }
    guard holding else { return }
    holding = false
    withAnimation(.easeOut(duration: 0.2)) { _ = player.holdSpeed(false) }
  }

  /// A vertical swipe sets the screen's brightness on the left half and the
  /// volume on the right, as Infuse's: the picture's height is the whole
  /// range. A swipe that starts sideways, or at the very top or bottom
  /// where the system's own swipes begin, sets nothing.
  private func swiped(_ value: DragGesture.Value, in size: CGSize) {
    guard player.current != nil, size.height > 0, !holding else { return }
    if swipe == nil {
      let start = value.startLocation
      guard abs(value.translation.height) > abs(value.translation.width),
            start.y > 40, start.y < size.height - 40
      else { return }
      let kind: SwipeLevel = start.x < size.width / 2 ? .brightness : .volume
      swipe = (kind, kind == .brightness ? Double(UIScreen.main.brightness) : Double(AVAudioSession.sharedInstance().outputVolume))
    }
    guard let swipe else { return }
    let value = min(1, max(0, swipe.from - value.translation.height / (size.height * 0.8)))
    switch swipe.kind {
    case .brightness: UIScreen.main.brightness = CGFloat(value)
    case .volume: volume.set(Float(value))
    }
    withAnimation(.easeOut(duration: 0.15)) { level = (swipe.kind, value, Date()) }
  }

  private func swipeEnded() {
    guard swipe != nil else { return }
    swipe = nil
    let at = level?.at
    Task {
      try? await Task.sleep(for: .seconds(0.8))
      if swipe == nil, level?.at == at { withAnimation { level = nil } }
    }
  }

  private func seek(by seconds: Double) {
    let duration = player.duration ?? .infinity
    model.seekHere(to: min(max(0, player.position + seconds), duration))
    touched += 1
  }

  static func clock(_ seconds: Double) -> String {
    let total = Int(seconds.isFinite ? seconds : 0)
    return total >= 3600
      ? String(format: "%d:%02d:%02d", total / 3600, total / 60 % 60, total % 60)
      : String(format: "%d:%02d", total / 60, total % 60)
  }
}

/// What the timeline shows above the finger while it drags.
private struct ScrubPreview {
  let image: UIImage?
  let time: Double
  /// The stream has pictures; else only the time shows.
  let showsPicture: Bool
}

/// The picture of the moment under the finger with its time, as Infuse's
/// (Agent Note 2026-11-07-scrub-previews).
private struct ScrubPreviewCard: View {
  let preview: ScrubPreview
  let size: CGSize

  var body: some View {
    VStack(spacing: 6) {
      if preview.showsPicture {
        ZStack {
          Color.black.opacity(0.6)
          if let image = preview.image {
            Image(uiImage: image).resizable().scaledToFit()
          }
        }
        .frame(width: size.width, height: size.height)
        .clipShape(RoundedRectangle(cornerRadius: 8))
        .overlay(RoundedRectangle(cornerRadius: 8).stroke(.white.opacity(0.35), lineWidth: 1))
      }
      Text(PlayerScreen.clock(preview.time))
        .font(.callout.monospacedDigit().weight(.semibold))
        .foregroundStyle(.white)
        .shadow(color: .black.opacity(0.6), radius: 3)
    }
    .frame(width: size.width)
  }
}

/// The thin line Infuse-style players draw: what played in white, what is
/// buffered lighter, the rest dark; it thickens under the finger, and the
/// moment under it shows above it.
private struct Timeline: View {
  let position: Double
  let buffered: Double?
  let duration: Double
  let preview: ScrubPreview?
  /// The picture's own size, for the card's shape.
  let aspect: CGSize?
  let onChange: (Double) -> Void
  let onEnd: (Double) -> Void
  @State private var dragging = false

  var body: some View {
    GeometryReader { proxy in
      let width = proxy.size.width
      let fraction = { (value: Double) in duration > 0 ? CGFloat(min(1, max(0, value / duration))) : 0 }
      ZStack(alignment: .leading) {
        Capsule().fill(.white.opacity(0.25))
        if let buffered {
          Capsule().fill(.white.opacity(0.45)).frame(width: width * fraction(buffered))
        }
        Capsule().fill(.white).frame(width: width * fraction(position))
      }
      .frame(height: dragging ? 10 : 5)
      .frame(maxHeight: .infinity)
      .overlay(alignment: .bottomLeading) {
        if let preview {
          let card = cardSize(in: proxy.size.width)
          ScrubPreviewCard(preview: preview, size: card)
            .fixedSize()
            // Over the finger, kept on screen at the timeline's ends.
            .offset(x: min(max(0, width * fraction(preview.time) - card.width / 2), max(0, width - card.width)), y: -24)
            .allowsHitTesting(false)
        }
      }
      // The finger's target reaches past the line's short frame.
      .contentShape(Rectangle().inset(by: -12))
      .gesture(
        DragGesture(minimumDistance: 0)
          .onChanged { value in
            dragging = true
            onChange(Double(min(1, max(0, value.location.x / width))) * duration)
          }
          .onEnded { value in
            dragging = false
            onEnd(Double(min(1, max(0, value.location.x / width))) * duration)
          }
      )
      .animation(.easeOut(duration: 0.15), value: dragging)
    }
    .frame(height: 12)
    .accessibilityElement()
    .accessibilityLabel("Timeline")
    .accessibilityValue(PlayerScreen.clock(position))
  }

  /// A quarter of the timeline wide, in the picture's shape.
  private func cardSize(in width: CGFloat) -> CGSize {
    let cardWidth = min(320, max(180, width / 4))
    let shape = aspect.flatMap { $0.width > 0 && $0.height > 0 ? $0.width / $0.height : nil } ?? 16.0 / 9
    return CGSize(width: cardWidth, height: (cardWidth / shape).rounded())
  }
}

/// What plays after this: the item's run from it on, as Yolo's source
/// gives it (a show's episodes, a video's parts); a tap plays one here.
private struct UpNextPanel: View {
  let model: AppModel
  let close: () -> Void
  @State private var title: String?
  @State private var items: [MediaItem] = []
  @State private var loaded = false

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack {
        Text(title ?? t("Up Next")).font(.headline).lineLimit(1)
        Spacer()
        Button(action: close) { Image(systemName: "xmark").font(.headline) }
          .buttonStyle(.pressable)
          .accessibilityLabel("Close")
      }
      .padding(16)
      if !loaded {
        // As tall as the panel, whatever the rows come to.
        ScrollView {
          VStack(spacing: 4) {
            ForEach(0..<4, id: \.self) { index in
              Skeleton(index: index) {
                HStack(spacing: 12) {
                  RoundedRectangle(cornerRadius: 6).frame(width: 128, height: 72)
                  VStack(alignment: .leading, spacing: 4) {
                    SkeletonLine(font: .subheadline.weight(.medium), width: 0.9)
                    SkeletonLine(font: .caption, width: 0.35)
                  }
                }
                .padding(8)
              }
            }
          }
          .padding(.horizontal, 8)
        }
        .scrollDisabled(true)
      } else if items.isEmpty {
        Text("Nothing plays after this.")
          .foregroundStyle(.secondary)
          .frame(maxWidth: .infinity, maxHeight: .infinity)
      } else {
        ScrollView {
          LazyVStack(spacing: 4) {
            ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
              Button {
                if index > 0 {
                  model.play(item)
                  close()
                }
              } label: {
                row(item, playing: index == 0)
              }
              .buttonStyle(.pressable)
            }
          }
          .padding(.horizontal, 8)
          .padding(.bottom, 16)
        }
      }
    }
    .foregroundStyle(.white)
    .frame(width: 380)
    .frame(maxHeight: .infinity)
    .background(.ultraThinMaterial)
    .environment(\.colorScheme, .dark)
    .task(id: model.player.sessionId) {
      (title, items) = await model.upNext()
      loaded = true
    }
  }

  private func row(_ item: MediaItem, playing: Bool) -> some View {
    HStack(spacing: 12) {
      Color.clear
        .frame(width: 128, height: 72)
        .overlay { ArtworkView(thumbnail: item.thumbnail, landscape: true) }
        .clipShape(RoundedRectangle(cornerRadius: 6))
        .overlay {
          if playing {
            Image(systemName: "waveform").font(.title3).padding(6).background(.black.opacity(0.5), in: Circle())
          }
        }
      VStack(alignment: .leading, spacing: 4) {
        Text(item.title).font(.subheadline.weight(.medium)).lineLimit(2)
        if playing {
          Text("Now Playing").font(.caption).foregroundStyle(.secondary)
        } else if let duration = item.duration, duration > 0 {
          Text("\(max(1, Int(duration / 60))) min").font(.caption).foregroundStyle(.secondary)
        }
      }
      Spacer(minLength: 0)
    }
    .padding(8)
    .background(playing ? Color.white.opacity(0.1) : .clear, in: RoundedRectangle(cornerRadius: 10))
    .contentShape(Rectangle())
  }
}

/// The subtitles, one press away.
private struct SubtitlesMenu: View {
  let model: AppModel

  var body: some View {
    let tracks = model.player.tracks
    Menu {
      Picker("Subtitles", selection: Binding(get: { tracks.selected.first ?? "" }, set: { id in
        model.chooseSubtitles(id.isEmpty ? [] : [id])
      })) {
        Text("Off").tag("")
        ForEach(tracks.subtitles, id: \.id) { track in Text(track.name ?? track.language ?? track.id).tag(track.id) }
      }
    } label: {
      Image(systemName: tracks.selected.isEmpty ? "captions.bubble" : "captions.bubble.fill")
        .font(.system(size: 17))
        .foregroundStyle(.white)
        .frame(width: PlayerScreen.control + 4, height: PlayerScreen.control)
    }
    .menuOrder(.fixed)
    .accessibilityLabel("Subtitles")
  }
}

/// The gear's menu, as the player's on the web: quality, speed, audio, and
/// danmaku, then "Move to", which sends what plays here to another screen
/// with its item, position, tracks, what follows, and queue; this screen
/// pauses and the player closes once Yolo says it moved (Agent Note
/// 2026-10-31-screen-sessions).
private struct SettingsMenu: View {
  let model: AppModel

  private static let speeds: [Float] = [0.5, 0.75, 1, 1.25, 1.5, 2]

  /// The danmaku settings, as the Apple TV's transport bar offers them.
  private var danmaku: some View {
    let settings = model.danmaku.settings
    func choices(_ title: String, _ key: String, _ options: [(String, JSONValue)], current: JSONValue) -> some View {
      Picker(title, selection: Binding(get: { current }, set: { model.changeDanmaku([key: $0]) })) {
        ForEach(options, id: \.0) { label, value in Text(label).tag(value) }
      }
      .pickerStyle(.menu)
    }
    return Menu {
      Toggle("Show Danmaku", isOn: Binding(get: { settings.enabled }, set: { model.changeDanmaku(["enabled": .bool($0)]) }))
      choices(t("Density"), "density", [(t("Fewer"), "low"), (t("Normal"), "normal"), (t("All"), "high")], current: .string(settings.density))
      choices(t("Area"), "area", [(t("Full"), "full"), (t("Top half"), "half"), (t("Top quarter"), "quarter")], current: .string(settings.area))
      choices(t("Opacity"), "opacity", DanmakuSettings.opacities.map { ("\(Int($0 * 100))%", .number($0)) },
              current: .number(DanmakuSettings.opacities.min { abs($0 - settings.opacity) < abs($1 - settings.opacity) } ?? 0.8))
      choices(t("Text Size"), "fontSize", [(t("Small"), "small"), (t("Normal"), "normal"), (t("Large"), "large")], current: .string(settings.fontSize))
    } label: {
      Label("Danmaku", systemImage: settings.enabled ? "text.bubble.fill" : "text.bubble")
    }
  }

  var body: some View {
    let tracks = model.player.tracks
    Menu {
      Menu {
        Picker("Quality", selection: Binding(get: { QualityTag(model.chosenQuality) }, set: { model.chooseQuality($0.cap) })) {
          Text("Auto").tag(QualityTag.auto)
          Text("Highest").tag(QualityTag.capped(nil))
          ForEach(model.qualityChoices.reversed(), id: \.self) { kbps in
            Text(AppModel.rate(kbps)).tag(QualityTag.capped(kbps))
          }
        }
      } label: {
        Label(QualityTag(model.chosenQuality).name, systemImage: "slider.horizontal.3")
      }
      Menu {
        Picker("Playback Speed", selection: Binding(get: { model.player.player.defaultRate }, set: { rate in
          model.player.player.defaultRate = rate
          if model.player.isPlaying { model.player.player.rate = rate }
        })) {
          ForEach(Self.speeds, id: \.self) { speed in
            (speed == 1 ? Text("Normal") : Text(verbatim: "\(speed.formatted())×")).tag(speed)
          }
        }
      } label: {
        Label("Playback Speed", systemImage: "gauge.with.dots.needle.33percent")
      }
      if tracks.audio.count > 1 {
        Menu {
          Picker("Audio", selection: Binding(get: { tracks.currentAudio ?? "" }, set: { model.chooseAudio($0) })) {
            ForEach(tracks.audio, id: \.id) { track in Text(track.label ?? t("Unknown")).tag(track.id) }
          }
        } label: {
          Label(tracks.audio.first { $0.id == tracks.currentAudio }?.label ?? t("Audio"), systemImage: "music.note")
        }
      }
      if model.danmaku.available {
        danmaku
      }
      if !model.moveTargets.isEmpty {
        Menu {
          ForEach(model.moveTargets) { device in
            Button(device.name) { model.move(to: device.id) }
          }
        } label: {
          Label("Move to", systemImage: "rectangle.portrait.and.arrow.right")
        }
      }
    } label: {
      Image(systemName: "gearshape.fill")
        .font(.system(size: 17))
        .foregroundStyle(.white)
        .frame(width: PlayerScreen.control + 4, height: PlayerScreen.control)
    }
    // Opened from the bottom, a menu would list Auto last.
    .menuOrder(.fixed)
    .accessibilityLabel("Settings")
  }

  /// The quality picker's choices: Auto, or a cap (nil for the highest).
  enum QualityTag: Hashable {
    case auto
    case capped(Int?)

    init(_ chosen: Int??) {
      if let chosen { self = .capped(chosen) } else { self = .auto }
    }

    var cap: Int?? {
      if case .capped(let cap) = self { return .some(cap) }
      return nil
    }

    @MainActor var name: String {
      switch self {
      case .auto: t("Quality: Auto")
      case .capped(nil): t("Quality: Highest")
      case .capped(let kbps?): t("Quality: \(AppModel.rate(kbps))")
      }
    }
  }
}

/// A round glass button, as the close button.
private struct GlassButton: View {
  let systemImage: String
  let label: LocalizedStringKey
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      Image(systemName: systemImage)
        .font(.system(size: 16, weight: .semibold))
        .foregroundStyle(.white)
        .frame(width: PlayerScreen.control, height: PlayerScreen.control)
    }
    .buttonStyle(.pressable)
    .glassCapsule()
    .accessibilityLabel(label)
  }
}

/// One icon inside a glass capsule of several.
private struct GlassIcon: View {
  let systemImage: String
  let label: LocalizedStringKey
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      Image(systemName: systemImage)
        .font(.system(size: 17))
        .foregroundStyle(.white)
        .frame(width: PlayerScreen.control + 4, height: PlayerScreen.control)
    }
    .buttonStyle(.pressable)
    .accessibilityLabel(label)
  }
}

/// The press feedback system buttons give: dimmed and a little smaller
/// while the finger is down.
struct PressableButtonStyle: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .contentShape(Rectangle())
      .opacity(configuration.isPressed ? 0.4 : 1)
      .scaleEffect(configuration.isPressed ? 0.92 : 1)
      .animation(.easeOut(duration: configuration.isPressed ? 0.08 : 0.2), value: configuration.isPressed)
  }
}

extension ButtonStyle where Self == PressableButtonStyle {
  static var pressable: PressableButtonStyle { PressableButtonStyle() }
}

extension View {
  /// Liquid glass where the system has it, a material capsule before.
  @ViewBuilder func glassCapsule() -> some View {
    if #available(iOS 26, *) {
      glassEffect(.regular.interactive(), in: Capsule())
    } else {
      background(.ultraThinMaterial, in: Capsule())
    }
  }
}

/// The system's AirPlay picker.
private struct AirPlayButton: UIViewRepresentable {
  func makeUIView(context: Context) -> AVRoutePickerView {
    let view = AVRoutePickerView()
    view.tintColor = .white
    view.activeTintColor = .systemBlue
    view.prioritizesVideoDevices = true
    return view
  }

  func updateUIView(_ view: AVRoutePickerView, context: Context) {}
}

/// The system's volume slider, which follows the hardware buttons.
enum SwipeLevel { case brightness, volume }

/// What a swipe sets, in a capsule at the top as Infuse shows it.
private struct LevelBadge: View {
  let kind: SwipeLevel
  let value: Double

  var body: some View {
    HStack(spacing: 14) {
      Group {
        switch kind {
        case .brightness: Image(systemName: "sun.max")
        case .volume: Image(systemName: value == 0 ? "speaker.slash.fill" : "speaker.wave.3.fill", variableValue: value)
        }
      }
      .font(.system(size: 18, weight: .medium))
      .frame(width: 24)
      Text(verbatim: "\(Int((value * 100).rounded()))%")
        .font(.system(size: 15, weight: .medium).monospacedDigit())
        .frame(width: 44, alignment: .trailing)
    }
    .foregroundStyle(.white)
    .frame(height: PlayerScreen.control)
    .padding(.horizontal, 20)
    .glassCapsule()
  }
}

/// The speed over the top of the picture while a press is held, as the
/// player's speed chip.
private struct SpeedChip: View {
  let speed: Float

  var body: some View {
    HStack(spacing: 4) {
      Text(verbatim: "\(speed.formatted())×")
        .font(.system(size: 15, weight: .semibold).monospacedDigit())
      Image(systemName: "forward.fill")
        .font(.system(size: 12, weight: .semibold))
    }
    .foregroundStyle(.white)
    .frame(height: 32)
    .padding(.horizontal, 14)
    .glassCapsule()
  }
}

/// A press that stays put for half a second, as the player's `HOLD_MS`,
/// until the finger lifts; moving once it holds does not end it. `pressed`
/// is the finger's touch down, with whether a menu shows: UIKit closes it
/// only after, and SwiftUI's menus do not say they are open.
private struct PressAndHold: UIGestureRecognizerRepresentable {
  let pressed: (_ closesMenu: Bool) -> Void
  let began: () -> Void
  let ended: (_ lifted: Bool) -> Void

  final class Recognizer: UILongPressGestureRecognizer {
    var pressed: (_ closesMenu: Bool) -> Void = { _ in }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
      if state == .possible {
        // UIKit shows a menu in a container over the window's content.
        let menu = view?.window?.subviews.contains { String(describing: type(of: $0)).contains("ContextMenu") } ?? false
        pressed(menu)
      }
      super.touchesBegan(touches, with: event)
    }
  }

  func makeUIGestureRecognizer(context: Context) -> Recognizer {
    let recognizer = Recognizer()
    recognizer.minimumPressDuration = 0.5
    recognizer.allowableMovement = 10
    recognizer.pressed = pressed
    return recognizer
  }

  func updateUIGestureRecognizer(_ recognizer: Recognizer, context: Context) {
    recognizer.pressed = pressed
  }

  func handleUIGestureRecognizerAction(_ recognizer: Recognizer, context: Context) {
    switch recognizer.state {
    case .began: began()
    case .ended: ended(true)
    case .cancelled, .failed: ended(false)
    default: break
    }
  }
}

/// An arc turning around the play button while the stream loads.
private struct LoadingRing: View {
  @State private var turning = false

  var body: some View {
    ZStack {
      Circle().stroke(.white.opacity(0.25), lineWidth: 2.5)
      Circle().trim(from: 0, to: 0.3)
        .stroke(.white, style: StrokeStyle(lineWidth: 2.5, lineCap: .round))
        .rotationEffect(.degrees(turning ? 360 : 0))
        .animation(.linear(duration: 0.9).repeatForever(autoreverses: false), value: turning)
    }
    .frame(width: 60, height: 60)
    .onAppear { turning = true }
  }
}

/// The skip a double tap made, as Infuse plays it once per tap: that side of
/// the picture lit by a wide arc and "10 seconds" fading in, then three
/// triangles, each in its fixed place, lighting one by one in the skip's
/// direction and going out the same way, before it all fades out.
private struct SkipOverlay: View {
  static let duration = 1.1
  let seconds: Int
  let start: Date

  private var forward: Bool { seconds > 0 }

  /// A ramp from 0 to 1 between two moments of the animation.
  private static func ramp(_ t: Double, _ from: Double, _ to: Double) -> Double {
    min(1, max(0, (t - from) / (to - from)))
  }

  /// Triangle `index` in the skip's direction: it appears dim and brightens,
  /// one after another, then dims and goes the same way.
  private static func triangle(_ index: Int, at t: Double) -> Double {
    let i = Double(index)
    let rise = ramp(t, 0.06 + 0.13 * i, 0.22 + 0.13 * i)
    let fall = ramp(t, 0.55 + 0.11 * i, 0.71 + 0.11 * i)
    guard rise > 0, fall < 1 else { return 0 }
    return (0.3 + 0.7 * rise) * (1 - 0.7 * fall)
  }

  var body: some View {
    TimelineView(.animation) { context in
      let t = context.date.timeIntervalSince(start) / Self.duration
      let shown = Self.ramp(t, 0, 0.1) * (1 - Self.ramp(t, 0.85, 1))
      GeometryReader { proxy in
        let size = proxy.size
        // A circle taller than the screen, its near edge 40% in from the side.
        let diameter = size.height * 1.6
        let edge = size.width * 0.4
        ZStack {
          Circle()
            .fill(.white.opacity(0.1))
            .frame(width: diameter, height: diameter)
            .position(x: forward ? size.width - edge + diameter / 2 : edge - diameter / 2, y: size.height / 2)
            .opacity(shown)
          VStack(spacing: 10) {
            HStack(spacing: 1) {
              // Each triangle keeps its place; only its opacity changes.
              ForEach(0..<3) { index in
                Image(systemName: "play.fill").opacity(Self.triangle(index, at: t))
              }
            }
            .scaleEffect(x: forward ? 1 : -1)
            .font(.system(size: 17))
            .frame(height: 20)
            Text("\(abs(seconds)) seconds").font(.system(size: 14, weight: .medium)).opacity(shown)
          }
          .foregroundStyle(.white)
          .shadow(color: .black.opacity(0.3), radius: 4)
          .position(x: forward ? size.width - edge * 0.68 : edge * 0.68, y: size.height / 2)
        }
        .frame(width: size.width, height: size.height)
        .clipped()
      }
    }
  }
}

/// The volume as Infuse draws it: the level in percent, a thin line to drag,
/// and the speaker. iOS lets an app set the system volume only through
/// MPVolumeView's slider, so the player keeps a nearly invisible one that
/// takes the value; while it is on screen the system's own volume bezel
/// stays away. The level follows the hardware buttons through the audio
/// session's output volume.
private struct VolumeControl: View {
  let system: SystemVolume
  @State private var level = Double(AVAudioSession.sharedInstance().outputVolume)
  @State private var observation: NSKeyValueObservation?

  var body: some View {
    HStack(spacing: 10) {
      Text(verbatim: "\(Int((level * 100).rounded()))%")
        .font(.system(size: 15, weight: .medium).monospacedDigit())
        .frame(width: 40, alignment: .leading)
      GeometryReader { proxy in
        let width = proxy.size.width
        ZStack(alignment: .leading) {
          Capsule().fill(.white.opacity(0.25)).frame(height: 4)
          Capsule().fill(.white).frame(width: width * level, height: 4)
          Circle().fill(.white).frame(width: 12, height: 12)
            .offset(x: max(0, min(width - 12, width * level - 6)))
        }
        .frame(maxHeight: .infinity)
        .contentShape(Rectangle())
        .gesture(
          DragGesture(minimumDistance: 0).onChanged { value in
            level = min(1, max(0, value.location.x / width))
            system.set(Float(level))
          }
        )
      }
      .frame(width: 100)
      Image(systemName: level == 0 ? "speaker.slash.fill" : "speaker.wave.3.fill", variableValue: level)
        .font(.system(size: 14))
        .frame(width: 24)
    }
    .foregroundStyle(.white)
    .frame(height: PlayerScreen.control)
    .padding(.horizontal, 14)
    .accessibilityElement()
    .accessibilityLabel("Volume")
    .accessibilityValue("\(Int((level * 100).rounded())) percent")
    .accessibilityAdjustableAction { direction in
      level = min(1, max(0, level + (direction == .increment ? 0.0625 : -0.0625)))
      system.set(Float(level))
    }
    .onAppear {
      observation = AVAudioSession.sharedInstance().observe(\.outputVolume) { session, _ in
        let volume = Double(session.outputVolume)
        Task { @MainActor in level = volume }
      }
    }
    .onDisappear { observation = nil }
  }
}

/// The hidden MPVolumeView's slider, the one way to set the system volume;
/// the view adds it only once laid out, so it is found when first needed.
@MainActor
private final class SystemVolume {
  fileprivate weak var view: MPVolumeView?

  func set(_ value: Float) {
    guard let slider = view?.subviews.compactMap({ $0 as? UISlider }).first else { return }
    slider.setValue(value, animated: false)
    slider.sendActions(for: .valueChanged)
  }
}

private struct SystemVolumeView: UIViewRepresentable {
  let system: SystemVolume

  func makeUIView(context: Context) -> MPVolumeView {
    let view = MPVolumeView()
    system.view = view
    return view
  }

  func updateUIView(_ view: MPVolumeView, context: Context) {}
}

/// What the controls ask of the picture: picture in picture, which the
/// system also starts by itself when the owner leaves the app while it
/// plays; and the Now Playing session the lock screen shows.
@MainActor @Observable
final class PictureSurface {
  fileprivate(set) var pictureInPicturePossible = false
  @ObservationIgnored fileprivate var pictureInPicture: AVPictureInPictureController?
  @ObservationIgnored private var possible: NSKeyValueObservation?

  @ObservationIgnored private var nowPlaying: MPNowPlayingSession?
  @ObservationIgnored private let restorer = Restorer()

  fileprivate func attach(_ layer: AVPlayerLayer) {
    if nowPlaying == nil, let player = layer.player {
      // The lock screen and Control Center show what plays and control it.
      let session = MPNowPlayingSession(players: [player])
      session.automaticallyPublishesNowPlayingInfo = true
      session.remoteCommandCenter.playCommand.addTarget { _ in player.play(); return .success }
      session.remoteCommandCenter.pauseCommand.addTarget { _ in player.pause(); return .success }
      session.remoteCommandCenter.togglePlayPauseCommand.addTarget { _ in
        if player.timeControlStatus == .paused { player.play() } else { player.pause() }
        return .success
      }
      session.becomeActiveIfPossible()
      nowPlaying = session
    }
    guard pictureInPicture == nil, AVPictureInPictureController.isPictureInPictureSupported(),
          let controller = AVPictureInPictureController(playerLayer: layer)
    else { return }
    controller.canStartPictureInPictureAutomaticallyFromInline = true
    controller.delegate = restorer
    pictureInPicture = controller
    possible = controller.observe(\.isPictureInPicturePossible, options: [.initial, .new]) { [weak self] controller, _ in
      let value = controller.isPictureInPicturePossible
      Task { @MainActor in self?.pictureInPicturePossible = value }
    }
  }

  func startPictureInPicture() {
    pictureInPicture?.startPictureInPicture()
  }

  func stopPictureInPicture() {
    if pictureInPicture?.isPictureInPictureActive == true { pictureInPicture?.stopPictureInPicture() }
  }

  /// The player screen stays behind the window, so the picture always has
  /// its place to go back to.
  private final class Restorer: NSObject, AVPictureInPictureControllerDelegate {
    func pictureInPictureController(
      _ controller: AVPictureInPictureController,
      restoreUserInterfaceForPictureInPictureStopWithCompletionHandler completion: @escaping (Bool) -> Void
    ) {
      completion(true)
    }
  }
}

/// How big the picture is, as Infuse cycles it: whole between the sides'
/// safe areas,
/// whole across the screen up to its edges, or filling the screen and
/// cropped.
enum PictureSize: CaseIterable {
  case fit, screen, fill

  var next: PictureSize {
    let all = Self.allCases
    return all[(all.firstIndex(of: self)! + 1) % all.count]
  }

  var symbol: String {
    switch self {
    case .fit: "rectangle"
    case .screen: "rectangle.arrowtriangle.2.outward"
    case .fill: "crop"
    }
  }

  var label: LocalizedStringKey {
    switch self {
    case .fit: LocalizedStringKey("Fit")
    case .screen: LocalizedStringKey("Fit to Screen")
    case .fill: LocalizedStringKey("Fill")
    }
  }
}

/// The picture, with the subtitles and danmaku over it.
private struct PictureView: UIViewRepresentable {
  let surface: PictureSurface
  let player: AVPlayer
  let caption: String?
  let danmaku: Danmaku?
  let time: () -> Double
  let fill: Bool
  /// The top of the controls on screen, in the window; nil while hidden.
  let controlsTop: CGFloat?

  func makeUIView(context: Context) -> PlayerLayerView {
    let view = PlayerLayerView()
    view.playerLayer.player = player
    let comments = DanmakuView(frame: view.bounds)
    comments.danmaku = danmaku
    comments.time = time
    comments.baseFontSize = DanmakuGeometry.handheldFontSize
    let label = UILabel()
    label.numberOfLines = 0
    label.textAlignment = .center
    label.textColor = .white
    label.font = .systemFont(ofSize: 24, weight: .semibold)
    label.layer.shadowColor = UIColor.black.cgColor
    label.layer.shadowRadius = 3
    label.layer.shadowOpacity = 0.9
    label.layer.shadowOffset = .zero
    label.translatesAutoresizingMaskIntoConstraints = false
    comments.subtitles = { [weak label] in label?.text?.isEmpty == false }
    comments.picture = { [weak view, weak comments] in
      guard let view, let comments else { return .zero }
      return view.convert(view.playerLayer.videoRect, to: comments)
    }
    view.overlay = comments
    view.addSubview(comments)
    view.addSubview(label)
    let bottom = label.bottomAnchor.constraint(equalTo: view.topAnchor)
    view.captionBottom = bottom
    NSLayoutConstraint.activate([
      label.centerXAnchor.constraint(equalTo: view.centerXAnchor),
      label.widthAnchor.constraint(lessThanOrEqualTo: view.safeAreaLayoutGuide.widthAnchor, multiplier: 0.85),
      bottom,
    ])
    context.coordinator.label = label
    surface.attach(view.playerLayer)
    return view
  }

  func updateUIView(_ view: PlayerLayerView, context: Context) {
    if context.coordinator.label?.text != caption {
      context.coordinator.label?.text = caption
      // The picture's size may be known by now.
      view.setNeedsLayout()
    }
    if view.controlsTop != controlsTop {
      view.controlsTop = controlsTop
      view.setNeedsLayout()
      UIView.animate(withDuration: 0.2) { view.layoutIfNeeded() }
    }
    let gravity: AVLayerVideoGravity = fill ? .resizeAspectFill : .resizeAspect
    if view.playerLayer.videoGravity != gravity { view.playerLayer.videoGravity = gravity }
  }

  func makeCoordinator() -> Coordinator { Coordinator() }

  final class Coordinator {
    var label: UILabel?
  }
}

final class PlayerLayerView: UIView {
  override static var layerClass: AnyClass { AVPlayerLayer.self }
  var playerLayer: AVPlayerLayer { layer as! AVPlayerLayer }
  /// The danmaku, which spans the whole window even when the picture keeps
  /// to the safe area, so comments enter at the screen's edge.
  var overlay: UIView?
  /// Where the subtitles end: over the picture's bottom edge, which on a
  /// phone or an iPad held upright is far above the screen's, else the
  /// safe area's bottom.
  var captionBottom: NSLayoutConstraint?
  /// The top of the controls while they show: the subtitles end above it.
  var controlsTop: CGFloat?

  override func layoutSubviews() {
    super.layoutSubviews()
    if let overlay { overlay.frame = window.map { convert($0.bounds, from: $0) } ?? bounds }
    if let captionBottom {
      let picture = playerLayer.videoRect
      let floor = safeAreaLayoutGuide.layoutFrame.maxY
      let controls = controlsTop.map { convert(CGPoint(x: 0, y: $0), from: nil).y } ?? .infinity
      let edge = min(picture.height > 0 ? min(picture.maxY, floor) : floor, controls) - 16
      if captionBottom.constant != edge { captionBottom.constant = edge }
    }
  }
}
