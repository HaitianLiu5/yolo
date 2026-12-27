import AVKit
import SwiftUI
import YoloKit

/// The player, full screen: the picture in the system's player view, with
/// the app's controls over it (PlayerController). Text subtitles are drawn
/// over the picture in its content overlay, since AVPlayer cannot attach a
/// sidecar WebVTT file to a stream (Agent Note 2026-10-19-apple-tv-client).
struct PlayerScreen: UIViewControllerRepresentable {
  let playback: Player
  let previews: ScrubPreviews
  let caption: String?
  /// The owner chose a moment on the timeline.
  var seek: (Double) -> Void = { _ in }
  /// The owner left with Back.
  var close: () -> Void = {}
  /// The stream's subtitles for the controls' menu, the ones on screen
  /// checked.
  var tracks: StreamTracks = .none
  var chooseSubtitles: ([String]) -> Void = { _ in }
  var chooseAudio: (String) -> Void = { _ in }
  /// The owner's quality and its choices, as `AppModel` keeps them.
  var chosenQuality: Int?? = nil
  var qualityChoices: [Int] = []
  /// The size that plays now, and why it is not the best there is.
  var playingPicture: String?
  var qualityNote: String?
  var chooseQuality: (Int??) -> Void = { _ in }
  var share: () -> Void = {}
  /// "Move to": the other screens online that play, and the move.
  var moveTargets: [ScreenDevice] = []
  var move: (String) -> Void = { _ in }
  /// Danmaku: drawn over the picture, under the subtitles.
  var danmaku: Danmaku?
  var danmakuSettings = DanmakuSettings()
  var danmakuAvailable = false
  var changeDanmaku: ([String: JSONValue]) -> Void = { _ in }

  func makeUIViewController(context: Context) -> PlayerController {
    let controller = PlayerController(playback: playback, previews: previews, seek: seek, close: close)
    _ = controller.view
    let player = playback.player
    let label = UILabel()
    label.numberOfLines = 0
    label.textAlignment = .center
    label.textColor = .white
    label.font = .systemFont(ofSize: 48, weight: .semibold)
    label.layer.shadowColor = UIColor.black.cgColor
    label.layer.shadowRadius = 4
    label.layer.shadowOpacity = 0.9
    label.layer.shadowOffset = .zero
    label.translatesAutoresizingMaskIntoConstraints = false
    if let overlay = controller.video.contentOverlayView {
      let comments = DanmakuView(frame: overlay.bounds)
      comments.autoresizingMask = [.flexibleWidth, .flexibleHeight]
      comments.danmaku = danmaku
      comments.time = { [weak playback] in playback?.position ?? 0 }
      comments.subtitles = { [weak label] in label?.text?.isEmpty == false }
      // The picture, aspect-fit in the screen: tvOS has no videoBounds.
      comments.picture = { [weak player, weak comments] in
        guard let comments else { return .zero }
        let size = player?.currentItem?.presentationSize ?? .zero
        return size.width > 0 ? AVMakeRect(aspectRatio: size, insideRect: comments.bounds) : comments.bounds
      }
      overlay.addSubview(comments)
      overlay.addSubview(label)
      let bottom = label.bottomAnchor.constraint(equalTo: overlay.bottomAnchor, constant: controller.controlsVisible ? -PlayerController.controlsHeight : -96)
      NSLayoutConstraint.activate([
        label.centerXAnchor.constraint(equalTo: overlay.centerXAnchor),
        label.widthAnchor.constraint(lessThanOrEqualTo: overlay.widthAnchor, multiplier: 0.8),
        bottom,
      ])
      // Over the controls while they show, so neither covers the other.
      controller.controlsShown = { [weak overlay] shown in
        bottom.constant = shown ? -PlayerController.controlsHeight : -96
        UIView.animate(withDuration: 0.2) { overlay?.layoutIfNeeded() }
      }
    }
    context.coordinator.label = label
    return controller
  }

  func updateUIViewController(_ controller: PlayerController, context: Context) {
    context.coordinator.label?.text = caption
    let selected = Set(tracks.selected)
    let off = UIAction(title: t("Off"), state: selected.isEmpty ? .on : .off) { _ in chooseSubtitles([]) }
    let choices = tracks.subtitles.map { track in
      UIAction(title: track.name ?? track.language ?? track.id, state: selected.contains(track.id) ? .on : .off) { _ in
        chooseSubtitles([track.id])
      }
    }
    // Subtitles are one press away; the gear has what else can change about
    // what plays, as the player's on the web and the phone's.
    var first: [UIMenuElement] = []
    if !tracks.subtitles.isEmpty {
      first.append(UIMenu(title: t("Subtitles"), image: UIImage(systemName: "captions.bubble"), options: .singleSelection, children: [off] + choices))
    }
    var more: [UIMenuElement] = []
    // Audio: only with more than one track; a change is a new stream.
    if tracks.audio.count > 1 {
      let current = tracks.currentAudio
      let audio = tracks.audio.map { track in
        UIAction(title: trackName(track.name, language: track.language), state: track.id == current ? .on : .off) { _ in chooseAudio(track.id) }
      }
      more.append(UIMenu(title: t("Audio"), image: UIImage(systemName: "speaker.wave.2"), options: .singleSelection, children: audio))
    }
    if danmakuAvailable { more.append(danmakuMenu()) }
    var last: [UIMenuElement] = []
    // Sends what plays here to another screen with its whole context
    // (Agent Note 2026-10-31-screen-sessions).
    if !moveTargets.isEmpty {
      last.append(UIMenu(title: t("Move to"), image: UIImage(systemName: "rectangle.portrait.and.arrow.right"), children: moveTargets.map { device in
        UIAction(title: device.name) { _ in move(device.id) }
      }))
    }
    last.append(UIAction(title: t("Share"), image: UIImage(systemName: "qrcode")) { _ in share() })
    let quality = qualityMenu()
    controller.setMenus { [first, more, last] speed in
      first + [UIMenu(title: t("Settings"), image: UIImage(systemName: "gearshape"), children: [quality, speed] + more)] + last
    }
  }

  /// Auto, the most the media path carries, or a cap, the best first.
  private func qualityMenu() -> UIMenu {
    func choice(_ title: String, _ cap: Int??) -> UIAction {
      let on = chosenQuality == cap
      return UIAction(title: title, subtitle: on ? playingPicture : nil, state: on ? .on : .off) { _ in chooseQuality(cap) }
    }
    return UIMenu(title: t("Quality"), subtitle: qualityNote, image: UIImage(systemName: "slider.horizontal.3"), options: .singleSelection, children:
      [choice(t("Auto"), nil), choice(t("Highest"), .some(nil))] + qualityChoices.reversed().map { choice(AppModel.qualityChoice($0), .some($0)) })
  }

  /// The player's danmaku settings, as Settings > This screen offers them.
  private func danmakuMenu() -> UIMenu {
    let settings = danmakuSettings
    func choices(_ title: String, _ key: String, _ options: [(String, JSONValue)], current: JSONValue) -> UIMenu {
      UIMenu(title: title, options: .singleSelection, children: options.map { label, value in
        UIAction(title: label, state: value == current ? .on : .off) { _ in changeDanmaku([key: value]) }
      })
    }
    let toggle = UIAction(title: settings.enabled ? t("Hide danmaku") : t("Show danmaku")) { _ in changeDanmaku(["enabled": .bool(!settings.enabled)]) }
    return UIMenu(title: t("Danmaku"), image: UIImage(systemName: settings.enabled ? "text.bubble.fill" : "text.bubble"), children: [toggle] + (settings.enabled ? [
      choices(t("Density"), "density", [(t("Fewer"), "low"), (t("Normal"), "normal"), (t("All"), "high")], current: .string(settings.density)),
      choices(t("Area"), "area", [(t("Full"), "full"), (t("Top half"), "half"), (t("Top quarter"), "quarter")], current: .string(settings.area)),
      choices(t("Opacity"), "opacity", DanmakuSettings.opacities.map { ("\(Int($0 * 100))%", .number($0)) },
              current: .number(DanmakuSettings.opacities.min { abs($0 - settings.opacity) < abs($1 - settings.opacity) } ?? 0.8)),
      choices(t("Text size"), "fontSize", [(t("Small"), "small"), (t("Normal"), "normal"), (t("Large"), "large")], current: .string(settings.fontSize)),
    ] : []))
  }

  func makeCoordinator() -> Coordinator { Coordinator() }

  final class Coordinator {
    var label: UILabel?
  }
}
