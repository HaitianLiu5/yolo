import Foundation
import Observation
import os
import YoloKit

/// What the app shows and the work behind each screen: finding the owner's
/// server, pairing, and staying on the realtime channel once paired.
@MainActor @Observable
final class AppModel {
  /// What the realtime channel made this screen do: `log stream --predicate
  /// 'subsystem == "dev.yolo.tv"'` (or `dev.yolo.ios`) on the Mac shows it.
  static let log = Logger(subsystem: ThisDevice.logSubsystem, category: "realtime")

  enum Screen: Equatable {
    case starting
    case findServer(error: String?)
    /// A server Bonjour found, shown in full for the owner to confirm before
    /// pairing (Agent Note 2026-10-19-client-protocol, Discovery).
    case confirm(DiscoveredServer)
    case checking(ServerAddress)
    case pairing(ServerAddress)
    case updateClient(ServerAddress)
    case updateServer(ServerAddress)
    /// Paired, while the server's protocols are checked: the app shows its
    /// tabs already, the home as skeletons.
    case resuming
    case ready
  }

  private(set) var screen: Screen = .starting
  private(set) var discovered: [DiscoveredServer] = []
  private(set) var pairingCode: DeviceCode?
  private(set) var pairingStatus = ""
  private(set) var paired: PairedServer?
  private(set) var realtimeStatus: RealtimeStatus = .offline
  private(set) var mediaPath: MediaPathChoice?
  /// The paths the last welcome or `media` message listed.
  private var media: MediaInfo?
  /// Probes again while the LAN does not answer; its count picks the wait.
  private var reprobe: Task<Void, Never>?
  private var reprobes = 0
  /// One round at a time: a round asked for meanwhile runs after it, so the
  /// Hub hears each change of path once.
  private var probing = false
  private var probeAgain: (media: MediaInfo, announce: Bool)?
  private var probeRounds = 0
  @ObservationIgnored private var pathSpeeds = PathSpeeds()
  @ObservationIgnored private var speedCheck: Task<Void, Never>?
  /// The long LAN probe of a round before the LAN was ever reached. It runs
  /// apart, so a `media` message meanwhile is not held behind it, and a
  /// newer round discards what it finds.
  private var firstReach: Task<Void, Never>?
  /// Whether this install ever reached the LAN listener: until then the
  /// system's local network prompt may hold the first probe.
  private static let lanReachedKey = "yolo.lanReached"
  private var lanReached = false {
    didSet { if lanReached { UserDefaults.standard.set(true, forKey: Self.lanReachedKey) } }
  }
  /// The Hub's status of this screen's own session, from the latest welcome
  /// or `state` broadcast.
  private(set) var playback: String?
  /// Every screen's session, this one's own and the others', who watches
  /// here, and the screens (Agent Note 2026-10-31-screen-sessions).
  private(set) var sessions = Sessions()
  /// A move that someone else's viewing on its screen holds until the owner
  /// answers (`screen_busy`).
  var busy: BusyMove?
  /// The session of another screen whose item the home warmed last.
  @ObservationIgnored private var askingTitles: Task<Void, Never>?
  @ObservationIgnored private var warmedHandover: String?
  /// The other screens' sessions the history was read again for.
  @ObservationIgnored private var historyReadFor: Set<String> = []
  /// The Yolo version the server's `/.well-known/yolo` names, once checked.
  private(set) var serverVersion: String?
  let player = Player()
  /// The home screen's rows, once paired.
  private(set) var browser: Browser?
  private(set) var artwork: ArtworkLoader?
  /// Requests to the owner's agent.
  private(set) var ask: AskModel?
  /// What a press asked to play, until its `load` arrives.
  private(set) var starting: String?
  /// The press `starting` shows, and one the owner closed the player on
  /// while it loaded: which `load` answers which.
  @ObservationIgnored private var presses = Presses()
  /// A share link to show as a QR code over the player, for a minute.
  private(set) var shareLink: URL?
  private var shareHide: Task<Void, Never>?
  var playError: String?
  @ObservationIgnored private var localSeekID: UUID?
  /// What agents placed on this screen (Agent Note 2026-10-21-agent-canvas),
  /// drawn as of `canvasNow`, which moves when the next object expires.
  private(set) var canvas = Canvas()
  private(set) var canvasNow = Date()
  private var canvasExpiry: Task<Void, Never>?
  private var canvasReread: Task<Void, Never>?

  private let store: any PairingStore
  /// The last pause or resume and seek dealt with for the stream on screen.
  private var settled = SettledCommands()
  /// The screen's danmaku: settings, comments, and layout.
  let danmaku: Danmaku
  /// The small pictures shown while the owner scrubs.
  let previews = ScrubPreviews()
  /// Per danmaku setting, the id of the last change from Yolo applied to it,
  /// and what the owner changed here unheard before the last welcome.
  private var danmakuHeard: [String: String] = [:]
  private var danmakuOwnAtWelcome: Set<String> = []
  /// Adaptive quality: the device's bitrate cap. It changes with every
  /// sample, so views read `chosenQuality` and `qualityChoices` instead.
  @ObservationIgnored private var quality = QualityController()
  @ObservationIgnored private let clockStart = ContinuousClock.now
  /// What the owner did here that Yolo may not have heard.
  private var ownActions: OwnActions?
  /// A stream the owner left with Back that Yolo may not have heard left,
  /// kept across launches.
  private var leftStream: LeftStream? {
    didSet { LeftStreamDefaults.save(leftStream) }
  }
  /// What the Hub last sent this screen: `state`, `queue`, `playlists`, and
  /// `devices`.
  private var shown: [String: JSONValue] = [:]
  private var deviceId: String?
  private var browsing: Task<Void, Never>?
  private var pairing: Task<Void, Never>?
  private var listening: Task<Void, Never>?
  private var realtime: RealtimeConnection?

  init(store: (any PairingStore)? = nil) {
    self.store = store ?? KeychainPairingStore()
    danmaku = Danmaku()
    leftStream = LeftStreamDefaults.load()
    lanReached = UserDefaults.standard.bool(forKey: Self.lanReachedKey)
    chosenQuality = QualityDefaults.load()
    if let chosenQuality { quality.choose(chosenQuality) }
  }

  /// SwiftUI may run the root view's task again; the app starts once.
  private var launched = false

  func launch() {
    guard !launched, screen == .starting else { return }
    launched = true
    #if DEBUG
    // Acceptance on the local stack (.agents/skills/yolo-acceptance): a
    // debug build launched with `-YoloServer http://127.0.0.1:<port>` goes
    // straight to that server's pairing code, past Bonjour, which would
    // offer the owner's own instance.
    if store.load() == nil, let server = UserDefaults.standard.string(forKey: "YoloServer") {
      connect(typed: server)
      return
    }
    #endif
    if let paired = store.load() {
      screen = .resuming
      Task { await resume(paired) }
    } else {
      findServer()
    }
  }

  // MARK: Finding the server

  func findServer(error: String? = nil) {
    screen = .findServer(error: error)
    guard browsing == nil else { return }
    browsing = Task {
      for await servers in Bonjour.servers() {
        discovered = servers
      }
    }
  }

  private func stopBrowsing() {
    browsing?.cancel()
    browsing = nil
  }

  func choose(_ server: DiscoveredServer) {
    screen = .confirm(server)
  }

  /// An address the owner typed: explicit already, so it is checked at once.
  func connect(typed text: String) {
    guard let address = ServerAddress(text) else {
      findServer(error: t("Type your Yolo's address, such as yolo.example.com."))
      return
    }
    Task { await check(address) }
  }

  func confirm(_ server: DiscoveredServer) {
    Task { await check(server.address) }
  }

  private func check(_ address: ServerAddress) async {
    screen = .checking(address)
    do {
      switch try await Discovery.check(address) {
      case .ready(let info):
        serverVersion = info.version
        startPairing(address)
      case .updateClient: screen = .updateClient(address)
      case .updateServer: screen = .updateServer(address)
      case .notYolo: findServer(error: t("\(address.host) is not a Yolo server."))
      }
    } catch {
      findServer(error: t("Cannot reach \(address.host): \(error.localizedDescription)"))
    }
  }

  // MARK: Pairing

  private func startPairing(_ address: ServerAddress) {
    stopBrowsing()
    screen = .pairing(address)
    pairingCode = nil
    pairingStatus = ""
    let client = PairingClient(address: address, deviceName: ThisDevice.name, identity: ThisDevice.identity)
    pairing = Task {
      do {
        let credential = try await client.pair { event in await self.show(event) }
        let paired = PairedServer(address: address, credential: credential)
        do {
          try store.save(paired)
        } catch {
          pairingStatus = t("Paired, but this \(ThisDevice.noun) could not keep the credential (\(String(describing: error))).")
          return
        }
        start(paired)
      } catch {
        // Cancelled: the owner went back.
      }
    }
  }

  private func show(_ event: PairingEvent) {
    switch event {
    case .code(let code):
      pairingCode = code
      pairingStatus = ""
    case .unreachable(let message):
      pairingStatus = t("Cannot reach Yolo (\(message)). Trying again…")
    case .refused(let message):
      pairingStatus = t("\(message). Trying again…")
    case .denied:
      pairingStatus = t("This \(ThisDevice.noun) was denied. A new code follows shortly.")
    }
  }

  func cancelPairing() {
    pairing?.cancel()
    pairing = nil
    findServer()
  }

  // MARK: Paired

  /// A paired app checks the server's protocols at each start, so an
  /// update is asked for before anything plays.
  private func resume(_ paired: PairedServer) async {
    let check = try? await Discovery.check(paired.address)
    switch check {
    case .updateClient: screen = .updateClient(paired.address)
    case .updateServer: screen = .updateServer(paired.address)
    default:
      if case .ready(let info) = check { serverVersion = info.version }
      start(paired)
    }
  }

  private func start(_ paired: PairedServer) {
    self.paired = paired
    let api = APIClient(address: paired.address, credential: paired.credential)
    browser = Browser(api: api)
    artwork = ArtworkLoader(api: api)
    ask = AskModel(api: api)
    screen = .ready
    let connection = RealtimeConnection(
      api: APIClient(address: paired.address, credential: paired.credential),
      hello: { await ThisDevice.hello() }
    )
    realtime = connection
    player.send = { type, fields in
      Task { await connection.send(type, fields) }
    }
    let confirm: OwnActions.Confirm = { heard in await connection.confirm(heard) }
    let own = OwnActions(confirm: confirm)
    ownActions = own
    player.onOwnAction = { action in own.note(action) }
    player.confirm = { heard in await connection.confirm(heard) }
    player.danmaku = danmaku
    player.previews = previews
    player.onSample = { [weak self] sample in self?.sampled(sample) }
    player.onFailed = { [weak self] load, position, message in
      Task { await self?.streamFailed(load, at: position, message: message, on: connection) }
    }
    listening = Task {
      await connection.start()
      for await event in connection.events {
        await handle(event, from: connection)
      }
    }
  }

  private func handle(_ event: RealtimeEvent, from connection: RealtimeConnection) async {
    switch event {
    case .status(let status):
      realtimeStatus = status
    case .message(let message, let welcomed):
      remember(message)
      defer { askTitles() }
      if let welcome = Welcome(message) {
        deviceId = welcome.deviceId ?? deviceId
        if let language = welcome.language { Language.shared.heardAccount(language.string) }
        sessions.welcome(welcome)
        await self.welcomed(welcome, on: connection)
        warmHandover()
      } else if let load = Load(message) {
        switch presses.arrived(load, onScreen: player.sessionId) {
        case .leave:
          // Not what the owner pressed: Yolo hears at once that it is left.
          let left = LeftStream(sessionId: load.stream.sessionId, position: load.startTime)
          leftStream = left
          await connection.send("report", left.idleReport.fields)
        case .play(let answers):
          leftStream = nil
          if answers || presses.waiting == nil { starting = nil }
          start(load)
        }
      } else if let command = PlaybackCommand(message) {
        apply(command, id: message.id, welcomed: welcomed)
      } else if message.type == "danmaku" {
        let patch = DanmakuSettings.toApply(message, heard: danmakuHeard, own: danmakuOwnAtWelcome)
        if let id = message.id {
          for name in DanmakuSettings.patch(message["settings"]).keys { danmakuHeard[name] = id }
        }
        danmaku.update(patch)
      } else if message.type == "tracks" {
        player.applyTracks(message["tracks"], selected: message["selected"])
      } else if message.type == "state" {
        // Every screen's session changes come here; this screen's own is
        // the one its `deviceId` names.
        let handed = sessions.own?.handedTo
        guard sessions.state(message["state"]) else {
          warmHandover()
          return
        }
        playback = message["state"]?["status"]?.string
        if let left = leftStream, left.settled(by: message["state"], deviceId: await connection.deviceId) { leftStream = nil }
        // Another screen just continued the stream on screen here: it paused
        // already, and the player closes, as Back leaves it.
        if handed == nil, let to = sessions.own?.handedTo, sessions.own?.sessionId == player.sessionId, player.current != nil {
          Self.log.info("continued on \(to, privacy: .public)")
          player.stop(reportIdle: false)
        }
        warmHandover()
      } else if message.type == "devices" {
        sessions.devices(message["devices"], profiles: message["profiles"])
      } else if message.type == "language", let language = message["language"] {
        Language.shared.heardAccount(language.string)
      } else if message.type == "media", let media = message["media"] {
        await chooseMediaPath(MediaInfo(json: media), on: connection, announce: false)
      } else if message.type == "canvas_ops" {
        if canvas.apply(message) == .reread { rereadCanvas() }
        canvasChanged()
      }
    case .upgradeRequired:
      if let paired { screen = .updateClient(paired.address) }
      await connection.stop()
    case .revoked:
      unpair()
    }
  }

  /// Titles the Hub gave in another language than this screen shows: Yolo is
  /// asked for them, and again while it still looks some up.
  private func askTitles() {
    guard askingTitles == nil, let api = browser?.api else { return }
    askingTitles = Task { [weak self] in
      defer { self?.askingTitles = nil }
      while true {
        let (learned, pending) = await api.askTitles()
        guard let self, !Task.isCancelled else { return }
        if learned { self.retitle() }
        guard pending else { return }
        try? await Task.sleep(for: .seconds(8))
        self.retitle()
      }
    }
  }

  private func retitle() {
    sessions.retitle()
    player.retitle()
  }

  /// The screen's language changed: the home and the titles come in it.
  func languageChanged() {
    retitle()
    askTitles()
    Task { await browser?.load() }
  }

  private func start(_ load: Load) {
    guard let paired, let url = load.stream.mediaURL(server: paired.address) else {
      player.send("error", [
        "sessionId": .string(load.stream.sessionId), "code": "UNSUPPORTED_DELIVERY",
        "message": .string("\(ThisDevice.noun) cannot open a \(load.stream.deliveryType) stream"),
      ])
      return
    }
    let base = URL(string: (load.stream.origin ?? paired.address.origin) + "/")
    quality.load(
      limits: load.stream.limits, profile: load.stream.profile, isLive: load.stream.isLive,
      item: load.item?["source"]?.encodedString(), path: load.stream.network, now: seconds
    )
    let choices = Self.offered(quality.choices)
    if qualityChoices != choices { qualityChoices = choices }
    lastSample = nil
    showPicture()
    player.start(load, url: url, base: base, server: paired.address)
    player.retitle()
    if player.series == nil, let api = browser?.api, let json = load.item, let item = MediaItem(playing: json) {
      Task {
        guard let series = try? await api.details(of: item).series, player.current?.item?["source"] == json["source"] else { return }
        player.series = series
      }
    }
  }

  /// A live command. Its id settles it for the stream it names, whatever the
  /// screen shows when it arrives, so a welcome naming it again changes
  /// nothing.
  private func apply(_ command: PlaybackCommand, id: String?, welcomed: Bool) {
    let stream = command.stream(onScreen: player.sessionId)
    switch command {
    case .pause, .resume: settled.settle(stream, .playback, id: id)
    case .seek: settled.settle(stream, .seek, id: id)
    case .stop, .deactivate: break
    }
    guard command.applies(to: player.sessionId, welcomed: welcomed) else {
      Self.log.info("command \(String(describing: command), privacy: .public) left for another stream")
      return
    }
    Self.log.info("command \(String(describing: command), privacy: .public)")
    switch command {
    case .pause: player.pause()
    case .resume: player.resume()
    case .seek(_, let position): seek(to: position)
    case .stop, .deactivate: player.stop(reportIdle: false)
    }
  }

  /// The owner sought with the app's own controls; a position the stream
  /// cannot reach takes a new stream there.
  func seekHere(to position: Double) {
    guard let session = player.sessionId else { return }
    let autoplay = player.isPlaying
    let seekID = UUID()
    localSeekID = seekID
    ownActions?.note(.seek)
    player.ownerSeek(to: position) { [weak self] in
      Task { @MainActor in
        guard let self, self.localSeekID == seekID, self.player.sessionId == session else { return }
        if !(await self.rebuild(at: position, reason: "seek", autoplay: autoplay)),
           self.localSeekID == seekID, self.player.sessionId == session {
          self.playError = t("Yolo could not skip there")
        }
      }
    }
  }

  private func seek(to position: Double) {
    localSeekID = nil
    if !player.seek(to: position) { Task { await requestStream(at: position) } }
  }

  /// A welcome: the reconnect may have lost commands Yolo sent this screen
  /// and reports this screen sent Yolo (Agent Note
  /// 2026-10-07-hub-and-realtime-channel, What a dead connection takes).
  /// Read against what the owner did here unheard, the welcome's commands
  /// for the stream on screen are done or left out, and settled either way;
  /// from this welcome on, what Yolo sends is newer than anything the owner
  /// did before it.
  private func welcomed(_ welcome: Welcome, on connection: RealtimeConnection) async {
    let deviceId = await connection.deviceId
    let own = ownActions?.take() ?? []
    danmakuOwnAtWelcome = Set(own.compactMap { if case .danmaku(let name) = $0 { name } else { nil } })
    if let ask { Task { await ask.refresh() } }
    let onScreen = player.sessionId
    let missed = MissedCommands(welcome: welcome, deviceId: deviceId, sessionId: onScreen, settled: settled, own: own)
    settled.settleWelcome(welcome.commands, sessionId: onScreen)
    Self.log.info("welcome missed: \(String(describing: missed), privacy: .public) own: \(String(describing: own), privacy: .public)")
    playback = welcome.state?["status"]?.string
    canvas.replace(welcome.canvas)
    canvasChanged()
    if let media = welcome.media { await chooseMediaPath(media, on: connection, announce: true) }

    // Left with Back: say `idle` again while Yolo still has it here.
    if let left = leftStream {
      if left.settled(by: welcome.state, deviceId: deviceId) {
        leftStream = nil
      } else if player.current == nil {
        await connection.send("report", left.idleReport.fields)
        return
      }
    }
    guard let load = player.current else {
      // A press waits for its own stream: what played before is not asked
      // for, but the press's own is when its `load` went with the old
      // connection.
      if presses.waiting == nil || presses.welcomed(state: welcome.state) { await recover(welcome, deviceId: deviceId) }
      return
    }
    let state = welcome.state
    // Yolo stopped this screen's session while offline, or another screen
    // continued it.
    guard state?["deviceId"]?.string == deviceId, let hubStream = state?["sessionId"]?.string, sessions.own?.handedTo == nil else {
      player.stop(reportIdle: false)
      return
    }
    // Yolo has another stream for this screen: its `load` went with the old
    // connection. Ask for it in place of the one on screen; only if that
    // fails does the screen leave its stream.
    if hubStream != load.stream.sessionId {
      let here = load.item?["source"].map { (source: $0, position: player.position) }
      await recover(welcome, deviceId: deviceId, here: here, leaveOnFailure: true)
      return
    }
    // The stream on screen is Yolo's: the subtitles Yolo chose for it, the
    // pause or resume, then the seek, then one report of where that left it.
    if let ids = player.tracks.toFollow(state, deviceId: deviceId, sessionId: hubStream) { player.showSubtitles(ids) }
    if missed.pause { player.pause(report: false) } else if missed.resume { player.resume() }
    if let position = missed.seek { seek(to: position) }
    player.reportNow()
    if let finished = player.finished, finished.sendsAgain(after: welcome, missed: missed) { player.sendEndedAgain() }
  }

  /// A seek the stream on screen cannot reach (before a resumed
  /// transcode's first segment): ask for a stream of its own there.
  private func requestStream(at position: Double) async {
    _ = await rebuild(at: position, reason: "seek")
  }

  /// Asks for a new stream of what plays, in place of the one on screen,
  /// with the device's bitrate cap once a stream told it (as the player's
  /// `requestCap()`); `cap` overrides it for a quality change. A rate named
  /// is for this stream alone (`keepRate: false`), as the player's requests
  /// say; where later streams start is what the reports' `health.rate`
  /// keeps, or the owner's own choice, which the `network` report carries.
  private func rebuild(at position: Double, reason: String, cap: Int?? = nil, network: MediaPath?? = nil, autoplay: Bool? = nil) async -> Bool {
    guard let paired, let load = player.current, let source = load.item?["source"] else { return false }
    var body: [String: JSONValue] = [
      "source": source, "startTime": .number(position), "reason": .string(reason), "autoplay": .bool(autoplay ?? (player.isPlaying || load.autoplay && reason == "recovery")),
      "sessionId": .string(load.stream.sessionId), "deviceId": (deviceId ?? paired.credential.deviceId).map { .string($0) } ?? .null,
      "network": (network ?? mediaPath?.path).map { .string($0.rawValue) } ?? .null,
    ]
    if let max = cap ?? quality.requestCap {
      body["maxVideoKbps"] = max.map { .number(Double($0)) } ?? .null
      body["keepRate"] = false
    }
    do {
      try await APIClient(address: paired.address, credential: paired.credential).play(.object(body))
      return true
    } catch {
      return false
    }
  }

  private var seconds: Double {
    let elapsed = ContinuousClock.now - clockStart
    return Double(elapsed.components.seconds) + Double(elapsed.components.attoseconds) / 1e18
  }

  /// A quality measurement: a step down, or a step far up, is a new stream
  /// at the same position (`reason: "quality"`), and the old one plays until
  /// it comes; any other step up only becomes where the next stream starts
  /// (Agent Note 2026-10-11-adaptive-quality).
  private func sampled(_ sample: QualityController.Sample) {
    lastSample = sample
    showPicture()
    switch quality.observe(sample, now: seconds) {
    case .change(let cap):
      Task {
        if !(await rebuild(at: player.position, reason: "quality", cap: .some(cap))) { quality.abandon(now: seconds) }
      }
    case .kept:
      player.keep(rate: quality.rate)
    case .keep:
      break
    }
  }

  /// The owner's quality: nil for Auto, `.some(nil)` for the most the
  /// media path carries, else a cap in kbps (QualityController.choose). It
  /// holds for every video on this device until they change it.
  private(set) var chosenQuality: Int??
  private(set) var qualityChoices = AppModel.offered(QualityController.ladder)

  /// The rungs the menus offer, by the picture such a rate usually carries,
  /// as the web player's do (player-menu.js). The sources choose the picture
  /// for a rate themselves, so the rate stands beside it.
  private static let pictures = [700: "360p", 1500: "480p", 4000: "720p", 9000: "1080p"]

  private static func offered(_ rungs: [Int]) -> [Int] { rungs.filter { pictures[$0] != nil } }

  /// The size that plays now ("720p", "4K"), as the player's menu names it.
  private(set) var playingPicture: String?
  /// Why what plays is not the best there is, for the quality menu.
  private(set) var qualityNote: String?
  @ObservationIgnored private var lastSample: QualityController.Sample?

  /// Reads the picture on screen, or until its first frame what its source
  /// said, as the web player's menu does (player-menu.js).
  private func showPicture() {
    let size = player.player.currentItem?.presentationSize ?? .zero
    let profile = player.current?.stream.profile
    let width = size.width > 0 ? Double(size.width) : profile?["width"]?.number ?? 0
    let height = size.height > 0 ? Double(size.height) : profile?["height"]?.number ?? 0
    var lines: Int?
    if width > 0, height > 0 {
      let filled = width >= height ? max(height, width * 9 / 16) : width
      lines = [240, 360, 480, 720, 1080, 1440, 2160].min { abs(Double($0) - filled) < abs(Double($1) - filled) }
    }
    let picture = lines.map { $0 == 2160 ? "4K" : "\($0)p" }
    if playingPicture != picture { playingPicture = picture }
    let note = noteText(lines: lines, original: profile?["original"]?.bool == true)
    if qualityNote != note { qualityNote = note }
  }

  private func noteText(lines: Int?, original: Bool) -> String? {
    guard let lines else { return nil }
    let viaRelay = pathSpeeds.relayFaster && player.current?.stream.network == MediaPath.relay.rawValue
    let path = viaRelay ? t("Playing through the relay, which is faster than Tailscale right now.") : nil
    let notes = [path, pictureNote(lines: lines, original: original)].compactMap { $0 }
    return notes.isEmpty ? nil : notes.joined(separator: " ")
  }

  private func pictureNote(lines: Int, original: Bool) -> String? {
    // To a tenth of a Mbps, so the note does not change every second.
    let carried = lastSample.flatMap { $0.sampleCount >= 2 && $0.throughputKbps > 0 ? Self.rate(max(100, Int($0.throughputKbps / 100) * 100)) : nil }
    if quality.heldBelow, !original {
      // A connection that has become fast enough is on its way back up.
      if let sample = lastSample, sample.sampleCount >= 2, sample.throughputKbps >= Double((chosenQuality ?? nil) ?? 9000) * 1.6 { return nil }
      return carried.map { t("The connection is too slow for this quality, at about \($0).") } ?? t("The connection is too slow for this quality.")
    }
    if chosenQuality != nil, let carried, let sample = lastSample,
       let need = player.current?.stream.profile?["videoKbps"]?.number, sample.throughputKbps < need {
      return t("This connection carries about \(carried), and this picture needs \(Self.rate(Int(need))).")
    }
    if original { return chosenQuality == nil ? nil : t("The source has nothing sharper.") }
    let wanted = (chosenQuality ?? nil).flatMap { Self.pictures[$0] }.flatMap { Int($0.dropLast()) } ?? 2160
    guard lines < wanted else { return nil }
    // The relay carries 720p: a smaller picture is the source's own, or a step down's.
    if lines >= 720, player.current?.stream.network == MediaPath.relay.rawValue {
      if let next = mediaPath?.path, next != .relay { return t("This video came through the relay, which limits quality. Choose again to switch.") }
      return t("The relay limits quality.")
    }
    return chosenQuality == nil ? nil : t("The source or this screen allows no more.")
  }

  /// What the menus show for the choice that is on: its name, and the size
  /// that plays unless the name says it.
  func withPicture(_ name: String) -> String {
    guard let playingPicture, playingPicture != name else { return name }
    return "\(name) · \(playingPicture)"
  }

  /// A cap as the menus name it.
  static func qualityName(_ kbps: Int) -> String { pictures[kbps] ?? rate(kbps) }

  /// A cap as the menus offer it, with its rate.
  static func qualityChoice(_ kbps: Int) -> String { "\(qualityName(kbps)) · \(rate(kbps))" }

  private static func rate(_ kbps: Int) -> String {
    kbps >= 1000 ? "\((Double(kbps) / 1000).formatted()) Mbps" : "\(kbps) kbps"
  }

  /// The owner chose a quality: a cap is a new stream at it, at the same
  /// position; Auto goes on adapting from what plays.
  func chooseQuality(_ cap: Int??) {
    let before = chosenQuality
    keepQuality(cap)
    guard let cap, player.current != nil else { return }
    Task {
      guard !(await rebuild(at: player.position, reason: "quality", cap: .some(cap))) else { return }
      keepQuality(before)
      playError = t("Yolo could not change the quality")
    }
  }

  /// Keeps the owner's quality here, and tells Yolo, which starts the plays
  /// others ask for on this screen at it.
  private func keepQuality(_ cap: Int??) {
    quality.choose(cap)
    chosenQuality = cap
    QualityDefaults.save(cap)
    showPicture()
    guard let mediaPath, let realtime else { return }
    let fields = mediaPath.networkFields(reason: "quality", quality: cap)
    Task { await realtime.send("network", fields) }
  }

  /// What plays after the item on screen: its run from it on (a show's
  /// episodes, a video's parts), empty when it is in none.
  func upNext() async -> (title: String?, items: [MediaItem]) {
    guard let api = browser?.api, let json = player.current?.item, let item = MediaItem(playing: json) else { return (nil, []) }
    return (try? await api.sequence(of: item)) ?? (nil, [])
  }

  /// The owner chose an audio track: Yolo rebuilds the stream (`load`,
  /// reason `tracks`, the same session).
  func chooseAudio(_ id: String) {
    guard let paired else { return }
    Task {
      do {
        try await APIClient(address: paired.address, credential: paired.credential).setAudio(id)
      } catch let error as YoloAPIError {
        playError = error.message
      } catch {
        playError = error.localizedDescription
      }
    }
  }

  /// The owner changed a danmaku setting on this screen: unheard by Yolo
  /// until it answers a ping after it.
  func changeDanmaku(_ patch: [String: JSONValue]) {
    let valid = DanmakuSettings.patch(.object(patch))
    danmaku.update(valid)
    for name in valid.keys { ownActions?.note(.danmaku(name)) }
  }

  // MARK: Playing from the home screen

  /// Plays an item here: the `load` arrives on the realtime channel.
  func play(_ item: MediaItem) {
    play(item.playReference, title: item.episodeTitle ?? item.title)
  }

  /// Plays a video link here.
  func play(url: String) {
    play(["url": .string(url)], title: url)
  }

  private func play(_ reference: [String: JSONValue], title: String) {
    guard let paired, starting == nil else { return }
    starting = title
    let press = presses.press(.reference(reference))
    let connection = realtime
    Task {
      do {
        let deviceId = await connection?.deviceId ?? paired.credential.deviceId
        try await APIClient(address: paired.address, credential: paired.credential).playHere(reference, deviceId: deviceId, network: mediaPath?.path)
        answered(press)
      } catch let error as YoloAPIError {
        // A newer play replaced this one, and the newer one is what plays.
        if error.code != "superseded" { playError = error.message }
        refused(press)
      } catch {
        playError = error.localizedDescription
        lost(press)
      }
    }
  }

  /// Yolo refused a press: no `load` comes for it.
  private func refused(_ press: Press) {
    if presses.waiting == press { starting = nil }
    presses.refused(press)
  }

  /// Yolo played a press: its `load` went before the answer, and has had
  /// time to come within a few seconds.
  private func answered(_ press: Press) {
    forget(press, after: .seconds(10))
  }

  /// A press's request failed on its way: Yolo may still be preparing it,
  /// for up to a prepare's timeout twice over (an item found again under
  /// another id), and its `load` is left if it comes.
  private func lost(_ press: Press) {
    if presses.waiting == press { starting = nil }
    presses.lost(press)
    forget(press, after: .seconds(150))
  }

  private func forget(_ press: Press, after wait: Duration) {
    Task {
      try? await Task.sleep(for: wait)
      presses.settled(press)
    }
  }

  /// The owner chose subtitles from the transport bar: Yolo answers with a
  /// `tracks` message, or a `load` for a track it burns in.
  func chooseSubtitles(_ ids: [String]) {
    guard let paired else { return }
    Task {
      do {
        try await APIClient(address: paired.address, credential: paired.credential).setTracks(subtitles: ids)
      } catch let error as YoloAPIError {
        playError = error.message
      } catch {
        playError = error.localizedDescription
      }
    }
  }

  /// A share link for what plays here, shown as a QR code a friend scans
  /// (Agent Note 2026-10-20-share-links).
  func share() {
    guard let paired, let source = player.current?.item?["source"] else { return }
    Task {
      do {
        let link = try await APIClient(address: paired.address, credential: paired.credential).share(["source": source])
        shareLink = link
        shareHide?.cancel()
        shareHide = Task {
          try? await Task.sleep(for: .seconds(60))
          if !Task.isCancelled { shareLink = nil }
        }
      } catch let error as YoloAPIError {
        playError = error.message
      } catch {
        playError = error.localizedDescription
      }
    }
  }

  // MARK: Other screens' sessions (Agent Note 2026-10-31-screen-sessions)

  /// Continue Watching: what this profile watched last on any screen (Agent
  /// Note 2026-10-31-screen-sessions).
  var continueWatching: [ContinueItem] { sessions.continueWatching(browser?.history ?? []) }

  /// Plays an item here. One that waits or plays on another screen comes
  /// over with its whole context, from a card or its page alike.
  func resume(_ item: MediaItem) {
    let cards = continueWatching.filter { $0.item.id == item.id }
    if let session = (cards.first(where: \.inHistory) ?? cards.first)?.session {
      continueHere(session)
    } else {
      play(item)
    }
  }

  /// The screen's name, or "another screen".
  func screenName(_ deviceId: String?) -> String {
    sessions.name(of: deviceId) ?? t("another screen")
  }

  /// Continues another screen's session here in one press: the item at its
  /// position, with its tracks, what follows, and its queue; that screen
  /// pauses, and the `load` arrives on the realtime channel.
  func continueHere(_ session: ScreenSession) {
    guard let paired, starting == nil, let here = deviceId ?? paired.credential.deviceId else { return }
    starting = session.title ?? t("Playing")
    let press = presses.press(.transfer)
    let api = APIClient(address: paired.address, credential: paired.credential)
    Task {
      do {
        try await api.transfer(to: here, from: session.deviceId)
        answered(press)
      } catch let error as YoloAPIError {
        if error.code != "superseded" { playError = error.message }
        refused(press)
      } catch {
        playError = error.localizedDescription
        lost(press)
      }
    }
  }

  /// A Continue Watching card's line: the other screen it is on and its
  /// profile when not the owner's, else the site a web video is on; then how
  /// long it runs, and when it last played.
  func continueLine(_ card: ContinueItem, now: Date = Date()) -> String {
    let session = card.session
    let online = sessions.device(session?.deviceId)?.online ?? false
    let inUse = session?.inUse(online: online, now: now) ?? false
    let minutes = Int((session?.duration ?? card.item.duration ?? 0) / 60)
    let runtime = minutes >= 60 ? t("\(minutes / 60) h \(minutes % 60) min") : minutes > 0 ? t("\(minutes) min") : nil
    let playing = inUse && session?.status != "paused"
    let updated = card.inHistory && !playing ? card.item.updatedAt : session?.updatedAt.map { Date(timeIntervalSince1970: $0) }
    Self.ago.locale = Language.shared.locale
    // A screen that is playing reports moments ahead of this clock: "now",
    // never "in 0 sec."
    let ago = updated.map { Self.ago.localizedString(for: min($0, now), relativeTo: now) }
    return [
      session.map { screenName($0.deviceId) } ?? card.item.site,
      session.flatMap { $0.profile.isOwner ? nil : $0.profile.name },
      // A live stream left a while ago may have ended since.
      session?.isLive == true ? (inUse ? t("Live") : nil) : runtime,
      ago,
    ].compactMap { $0 }.joined(separator: " · ")
  }

  /// How far a card's item is, 0 to 1: where the other screen is now, else
  /// what the history says.
  func continueProgress(_ card: ContinueItem) -> Double {
    guard let session = card.session else { return card.item.shownProgress }
    guard let duration = session.duration, duration > 0, !session.isLive else { return 0 }
    return min(1, session.livePosition() / duration)
  }

  private static let ago: RelativeDateTimeFormatter = {
    let formatter = RelativeDateTimeFormatter()
    formatter.unitsStyle = .short
    formatter.dateTimeStyle = .named
    return formatter
  }()

  /// Where "Move to" can send what plays here.
  var moveTargets: [ScreenDevice] { sessions.moveTargets }

  /// Sends this screen's session to `device` with its whole context; this
  /// screen pauses and the player closes once Yolo says it moved. Someone
  /// else watching there asks first (`busy`).
  func move(to device: String) {
    guard let here = deviceId ?? paired?.credential.deviceId else { return }
    transfer(to: device, from: here, replace: false)
  }

  /// The owner's answer to `busy`: play there instead, or leave it.
  func answerBusy(_ move: BusyMove, replace: Bool) {
    if busy == move { busy = nil }
    if replace { transfer(to: move.screen.deviceId, from: move.from, replace: true) }
  }

  private func transfer(to device: String, from: String, replace: Bool) {
    guard let paired else { return }
    let api = APIClient(address: paired.address, credential: paired.credential)
    Task {
      do {
        try await api.transfer(to: device, from: from, replace: replace)
      } catch let error as YoloAPIError {
        if let screen = BusyScreen(error), !replace {
          busy = BusyMove(screen: screen, from: from)
        } else {
          playError = error.message
        }
      } catch {
        playError = error.localizedDescription
      }
    }
  }

  /// Another screen's session at the row's front is the likeliest press:
  /// its item is resolved ahead where it would start, once per session.
  private func warmHandover() {
    readHistoryForNewSessions()
    guard let paired, let first = continueWatching.first?.session, let source = first.source else { return }
    let key = "\(first.deviceId):\(first.sessionId ?? "")"
    guard key != warmedHandover else { return }
    warmedHandover = key
    let api = APIClient(address: paired.address, credential: paired.credential)
    let entry = (source: source, startTime: first.isLive ? 0 : first.livePosition())
    let path = mediaPath?.path
    Task { await api.warm([entry], network: path) }
  }

  /// Another screen started an item after the history was read: its entry,
  /// which names that screen, is what keeps the card once it pauses. Yolo
  /// writes the entry just after the session's state, so it is read a
  /// moment later, once per session.
  private func readHistoryForNewSessions() {
    guard let browser, browser.loaded else { return }
    for card in continueWatching where !card.current {
      guard let session = card.session else { continue }
      let key = "\(session.deviceId):\(session.sessionId ?? "")"
      guard historyReadFor.insert(key).inserted else { continue }
      Task {
        try? await Task.sleep(for: .seconds(2))
        if !(await browser.refreshHistory()) { historyReadFor.remove(key) }
      }
    }
  }

  // MARK: The agent canvas

  /// A change went missing: read the whole canvas again, once at a time.
  private func rereadCanvas() {
    guard let paired, canvasReread == nil else { return }
    canvasReread = Task {
      defer { canvasReread = nil }
      do {
        canvas.replace(try await APIClient(address: paired.address, credential: paired.credential).canvas())
        canvasChanged()
      } catch {
        Self.log.error("canvas: could not read it again: \(String(describing: error), privacy: .public)")
      }
    }
  }

  /// Draws as of now, and again when the next object expires.
  private func canvasChanged() {
    canvasNow = Date()
    canvasExpiry?.cancel()
    guard let next = canvas.nextExpiry(after: canvasNow) else { return }
    canvasExpiry = Task {
      try? await Task.sleep(for: .seconds(max(0.1, next.timeIntervalSinceNow + 0.05)))
      if !Task.isCancelled { canvasChanged() }
    }
  }

  /// The owner picked a choice: play it here now, or after what plays.
  /// The Hub plays or queues it and closes the choices, so they go at once.
  func pick(_ choice: CanvasChoice, of object: CanvasObject, after: Bool = false) {
    var press: Press?
    if !after, starting == nil, let item = choice.item {
      starting = item.title ?? ""
      press = presses.press(.unknown)
    }
    gesture(on: object, press: press) { api in try await api.pickCanvasChoice(choice.index, objectId: object.id, after: after) }
  }

  func dismiss(_ object: CanvasObject) {
    gesture(on: object) { api in try await api.sendCanvasGesture(.dismiss, objectId: object.id) }
  }

  func press(_ object: CanvasObject) {
    gesture(on: object) { api in try await api.sendCanvasGesture(.press, objectId: object.id) }
  }

  private func gesture(on object: CanvasObject, press: Press? = nil, _ send: @escaping @Sendable (APIClient) async throws -> Void) {
    guard let paired else { return }
    canvas.settle(object.id)
    Task {
      do {
        try await send(APIClient(address: paired.address, credential: paired.credential))
        if let press { answered(press) }
      } catch {
        canvas.unsettle(object.id)
        if let press {
          if error is YoloAPIError { refused(press) } else { lost(press) }
        } else {
          starting = nil
        }
        playError = (error as? YoloAPIError)?.message ?? error.localizedDescription
        rereadCanvas()
      }
    }
  }

  /// The owner pressed Back on the player.
  func leftPlayer() {
    shareLink = nil
    if player.current == nil, starting != nil {
      // Closed while it loads: the stream the Hub still sends is left at once.
      starting = nil
      presses.leave()
      return
    }
    guard let left = player.stop(reportIdle: true) else { return }
    leftStream = left
    ownActions?.note(.playback)
  }

  /// A welcome that names this device still playing a stream it does not
  /// have (the app was closed or the connection lost it): ask for it again.
  private func recover(
    _ welcome: Welcome, deviceId: String?, here: (source: JSONValue, position: Double)? = nil, leaveOnFailure: Bool = false
  ) async {
    guard let paired,
          let request = RecoveryRequest(welcomeState: welcome.state, deviceId: deviceId, playing: player.sessionId, network: mediaPath?.path, here: here)
    else { return }
    do {
      try await APIClient(address: paired.address, credential: paired.credential).play(request.body)
    } catch let error as YoloAPIError where error.code == "superseded" {
      // The stream on screen is newer than the welcome, or the Hub moved
      // on and its `load` follows: play on.
    } catch {
      if leaveOnFailure { player.stop(reportIdle: false) }
    }
  }

  /// Probes the media paths and tells the Hub (`network`) when the path
  /// changed, and once after each welcome. A LAN listener that does not
  /// answer is probed again later: tvOS and iOS hold connections to the
  /// home network until the owner allows local network access, and the first
  /// probe may come while its prompt shows (Agent Note
  /// 2026-10-12-lan-direct-play).
  private func chooseMediaPath(_ media: MediaInfo, on connection: RealtimeConnection, announce: Bool) async {
    guard paired != nil else { return }
    self.media = media
    if probing {
      probeAgain = (media, announce || (probeAgain?.announce ?? false))
      return
    }
    probing = true
    await probeRound(media, on: connection, announce: announce)
    while let next = probeAgain {
      probeAgain = nil
      await probeRound(next.media, on: connection, announce: next.announce)
    }
    probing = false
  }

  private func probeRound(_ media: MediaInfo, on connection: RealtimeConnection, announce: Bool) async {
    guard let paired else { return }
    probeRounds += 1
    let round = probeRounds
    firstReach?.cancel()
    let prober = MediaPathProber(server: paired.address)
    let choice = pathSpeeds.applied(to: await prober.choose(media), media: media)
    let changed = choice.path != mediaPath?.path
    mediaPath = choice
    if changed || announce {
      await connection.send("network", choice.networkFields(reason: "probe", quality: chosenQuality))
    }
    if choice.probes[.lan] == .ok { lanReached = true }
    measurePaths(prober, media: media, on: connection)
    guard media.lan != nil, choice.probes[.lan] != .ok, !lanReached else {
      scheduleReprobe(after: choice, media: media, on: connection)
      return
    }
    // Plays take the quick round's path meanwhile.
    firstReach = Task { [weak self] in
      let answer = await prober.choose(media, lanTimeout: 60)
      guard let self, !Task.isCancelled, round == self.probeRounds else { return }
      let long = self.pathSpeeds.applied(to: answer, media: media)
      if long.probes[.lan] == .ok { self.lanReached = true }
      if long.path != self.mediaPath?.path {
        self.mediaPath = long
        await connection.send("network", long.networkFields(reason: "probe", quality: chosenQuality))
      }
      self.scheduleReprobe(after: long, media: media, on: connection)
    }
  }

  /// Times the tailnet the round chose, and the relay where the tailnet is
  /// slow, and tells Yolo what it found. Not while a stream plays, which it
  /// would take from; a slow tailnet is timed again every ten minutes.
  private func measurePaths(_ prober: MediaPathProber, media: MediaInfo, on connection: RealtimeConnection) {
    speedCheck?.cancel()
    guard let listener = media.tailnet, let choice = mediaPath, choice.probes[.tailnet] == .ok,
          choice.path == .tailnet || (choice.path == .relay && pathSpeeds.relayFaster) else { return }
    speedCheck = Task { [weak self] in
      while !Task.isCancelled {
        guard let self, let credential = self.paired?.credential else { return }
        if !self.player.isPlaying, self.pathSpeeds.isDue(listener.origin) {
          await self.timePaths(prober, listener: listener, media: media, credential: credential, on: connection)
        }
        guard !Task.isCancelled, self.pathSpeeds.slow, media.relay else { return }
        try? await Task.sleep(for: .seconds(60))
      }
    }
  }

  private func timePaths(_ prober: MediaPathProber, listener: MediaListener, media: MediaInfo, credential: DeviceCredential, on connection: RealtimeConnection) async {
    guard let tailnet = await prober.speed(of: listener), !Task.isCancelled, !player.isPlaying else { return }
    if pathSpeeds.measured(tailnet: tailnet, origin: listener.origin), media.relay {
      let relay = await prober.relaySpeed(credential: credential)
      if player.isPlaying || Task.isCancelled {
        pathSpeeds.interrupted()
      } else if let relay {
        pathSpeeds.measured(relay: relay)
      }
    }
    guard !Task.isCancelled, let choice = mediaPath, choice.probes[.tailnet] == .ok, choice.path == .tailnet || choice.path == .relay else { return }
    let next = pathSpeeds.applied(to: MediaPathChoice(path: .tailnet, probes: choice.probes, hairpin: choice.hairpin), media: media)
    mediaPath = next
    await connection.send("network", next.networkFields(reason: "speed", quality: chosenQuality))
  }

  /// 30 seconds, a minute, two, then every five while the LAN does not
  /// answer; nothing once it does.
  private func scheduleReprobe(after choice: MediaPathChoice, media: MediaInfo, on connection: RealtimeConnection) {
    reprobe?.cancel()
    guard media.lan != nil, choice.probes[.lan] != .ok, choice.probes[.lan] != .off else {
      reprobes = 0
      return
    }
    let waits: [Duration] = [.seconds(30), .seconds(60), .seconds(120)]
    let wait = reprobes < waits.count ? waits[reprobes] : .seconds(300)
    reprobes += 1
    reprobe = Task {
      try? await Task.sleep(for: wait)
      guard !Task.isCancelled, let media = self.media else { return }
      await chooseMediaPath(media, on: connection, announce: false)
    }
  }

  /// The app came back to the foreground: the network may have changed.
  func becameActive() {
    guard let media, let connection = realtime else { return }
    reprobes = 0
    Task { await chooseMediaPath(media, on: connection, announce: false) }
  }

  /// What this screen shows of the Hub's broadcasts: its own state and
  /// queue, which protocol 2 sends for every screen by `deviceId`.
  private func remember(_ message: RealtimeMessage) {
    switch message.type {
    case "welcome":
      for key in ["state", "queue", "playlists"] { if let value = message[key] { shown[key] = value } }
    case "state":
      if let state = message["state"], state["deviceId"]?.string == deviceId || state["deviceId"]?.string == nil { shown["state"] = state }
    case "queue":
      if message["deviceId"]?.string == deviceId, let items = message["items"] { shown["queue"] = items }
    default:
      if RealtimeMessage.broadcasts.contains(message.type), let value = message[message.type] { shown[message.type] = value }
    }
  }

  /// A stream that fails on its path moves the screen down the order at
  /// once, and the stream is rebuilt there at the same position (Agent Note
  /// 2026-10-13-media-off-the-worker); with no path left, Yolo hears
  /// `error`. A probe 30 seconds later may move it back up for the next
  /// stream.
  private func streamFailed(_ load: Load, at position: Double, message: String, on connection: RealtimeConnection) async {
    guard let paired, let media, let choice = mediaPath, let source = load.item?["source"] else {
      player.reportError(load, message: message)
      return
    }
    let on = media.path(ofOrigin: load.stream.origin)
    // A relay taken for its speed has the tailnet under it.
    let viaFasterRelay = on == .relay && pathSpeeds.relayFaster && choice.probes[.tailnet] == .ok
    if viaFasterRelay { pathSpeeds.relayFailed() }
    guard let next = viaFasterRelay ? .tailnet : choice.below(on, relay: media.relay) else {
      player.reportError(load, message: message)
      return
    }
    mediaPath = choice.movedDown(to: next)
    await connection.send("network", choice.movedDown(to: next).networkFields(reason: "media_error", quality: chosenQuality))
    _ = paired
    _ = source
    if !(await rebuild(at: position, reason: "recovery", network: .some(next))) {
      player.reportError(load, message: message)
    }
    Task {
      try? await Task.sleep(for: .seconds(30))
      if let media = self.media { await chooseMediaPath(media, on: connection, announce: false) }
    }
  }

  // MARK: What Settings shows

  /// The realtime connection, in a word.
  var realtimeLine: String {
    switch realtimeStatus {
    case .connecting: t("connecting")
    case .online: t("online")
    case .offline: t("offline")
    }
  }

  /// The media path this screen uses, in the words the player's Settings has.
  var mediaPathLine: String {
    guard let choice = mediaPath else { return "—" }
    return switch choice.path {
    case .lan: t("Home network")
    case .tailnet: t("Tailscale")
    case .wan: t("Remote direct play")
    case .relay: t("Relay")
    case nil: t("None")
    }
  }

  /// What the Hub says this screen's session is doing.
  var playbackLine: String {
    switch playback {
    case nil: "—"
    case "loading": t("loading")
    case "playing": t("playing")
    case "paused": t("paused")
    case "buffering": t("buffering")
    case "idle": t("idle")
    case let other?: other
    }
  }

  /// What the connection is doing, for Settings › Diagnostics.
  var diagnostics: [(label: String, value: String)] {
    [
      (t("Media path"), mediaPathLine),
      (t("Realtime"), realtimeLine),
      (t("Playback"), playbackLine),
      (t("Server version"), serverVersion ?? "—"),
      (t("Device"), paired?.credential.deviceId ?? "—"),
    ]
  }

  /// The marketing version and its build, the UTC time archive.sh stamps.
  static var appVersion: String {
    let info = Bundle.main.infoDictionary
    let version = info?["CFBundleShortVersionString"] as? String ?? "—"
    guard let build = info?["CFBundleVersion"] as? String else { return version }
    return "\(version) (\(build))"
  }

  /// The owner chose to forget this server here.
  func forgetServer() async {
    if let paired {
      try? await APIClient(address: paired.address, credential: paired.credential).forgetSelf()
    }
    unpair()
  }

  private func unpair() {
    player.stop(reportIdle: false)
    leftStream = nil
    settled = SettledCommands()
    ownActions = nil
    let connection = realtime
    realtime = nil
    listening?.cancel()
    listening = nil
    Task { await connection?.stop() }
    store.clear()
    reprobe?.cancel()
    speedCheck?.cancel()
    reprobe = nil
    media = nil
    paired = nil
    ask?.stop()
    ask = nil
    deviceId = nil
    sessions = Sessions()
    busy = nil
    warmedHandover = nil
    historyReadFor = []
    shown = [:]
    canvas = Canvas()
    canvasExpiry?.cancel()
    browser = nil
    artwork = nil
    starting = nil
    presses = Presses()
    mediaPath = nil
    playback = nil
    realtimeStatus = .offline
    findServer()
  }
}

/// A move to a screen where someone else is watching, until the owner says
/// whether to play there instead.
struct BusyMove: Equatable {
  let screen: BusyScreen
  let from: String
}

extension BusyScreen {
  /// "Family is watching Title on Living room TV."
  @MainActor var question: String {
    t("\(profile?.name ?? t("Someone")) is watching \(title ?? t("something")) on \(name).")
  }
}

/// The owner's quality on this device: 0 for the highest, a cap in kbps, or
/// nothing for Auto.
private enum QualityDefaults {
  private static let key = "yolo.quality"

  static func load() -> Int?? {
    guard let kept = UserDefaults.standard.object(forKey: key) as? Int else { return nil }
    return .some(kept > 0 ? kept : nil)
  }

  static func save(_ quality: Int??) {
    if let quality {
      UserDefaults.standard.set(quality ?? 0, forKey: key)
    } else {
      UserDefaults.standard.removeObject(forKey: key)
    }
  }
}

/// Where the left stream survives a relaunch: UserDefaults, as the player
/// keeps it in the tab's sessionStorage.
enum LeftStreamDefaults {
  private static let key = "yolo.leftStream"

  static func load() -> LeftStream? {
    UserDefaults.standard.data(forKey: key).flatMap { try? JSONDecoder().decode(LeftStream.self, from: $0) }
  }

  static func save(_ left: LeftStream?) {
    if let left, let data = try? JSONEncoder().encode(left) {
      UserDefaults.standard.set(data, forKey: key)
    } else {
      UserDefaults.standard.removeObject(forKey: key)
    }
  }
}
