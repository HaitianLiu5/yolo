import SwiftUI

/// Yolo for Apple TV (Agent Note 2026-10-19-apple-tv-client): a screen of
/// kind "tv" that speaks Yolo's client protocol through YoloKit.
@main
struct YoloTVApp: App {
  @State private var model = AppModel()
  @Environment(\.scenePhase) private var scenePhase

  var body: some Scene {
    WindowGroup {
      RootView()
        .environment(model)
        .task { model.launch() }
        .onChange(of: scenePhase) { old, phase in
          // Back from the background, not the launch.
          if phase == .active && old == .background { model.becameActive() }
        }
    }
  }
}

struct RootView: View {
  @Environment(AppModel.self) private var model

  var body: some View {
    Group {
      switch model.screen {
      case .starting:
        // Gone before it is seen: the launch finds a pairing or none at once.
        Color.clear
      case .findServer(let error):
        FindServerView(error: error)
      case .confirm(let server):
        ConfirmServerView(server: server)
      case .checking(let address):
        ProgressView("Checking \(address.host)…")
      case .pairing(let address):
        PairingView(address: address)
      case .updateClient(let address):
        UpdateView(address: address, appIsOlder: true)
      case .updateServer(let address):
        UpdateView(address: address, appIsOlder: false)
      case .resuming, .ready:
        MainTabs()
      }
    }
    .animation(.default, value: model.screen)
    .fullScreenCover(isPresented: Binding(get: { model.player.isPresented }, set: { shown in
      if !shown { model.leftPlayer() }
    })) {
      ZStack(alignment: .topTrailing) {
        PlayerScreen(
          playback: model.player, previews: model.previews, caption: model.player.caption,
          seek: { model.seekHere(to: $0) }, close: { model.leftPlayer() }, tracks: model.player.tracks,
          chooseSubtitles: { model.chooseSubtitles($0) }, chooseAudio: { model.chooseAudio($0) },
          chosenQuality: model.chosenQuality, qualityChoices: model.qualityChoices, playingPicture: model.playingPicture, qualityNote: model.qualityNote, chooseQuality: { model.chooseQuality($0) }, share: { model.share() },
          moveTargets: model.moveTargets, move: { model.move(to: $0) },
          danmaku: model.danmaku, danmakuSettings: model.danmaku.settings, danmakuAvailable: model.danmaku.available,
          changeDanmaku: { model.changeDanmaku($0) }
        )
        .ignoresSafeArea()
        CanvasLayer(playing: true)
        if let link = model.shareLink {
          ShareCard(link: link)
        }
      }
      .alert("Play there instead?", isPresented: Binding(get: { model.busy != nil }, set: { if !$0 { model.busy = nil } }), presenting: model.busy) { move in
        Button("Play there instead") { model.answerBusy(move, replace: true) }
        Button("Cancel", role: .cancel) { model.answerBusy(move, replace: false) }
      } message: { move in
        Text(move.screen.question)
      }
    }
    .onChange(of: Language.shared.shown) { model.languageChanged() }
    // Outside the cover, which takes the environment from here.
    .environment(\.locale, Language.shared.locale)
  }
}
