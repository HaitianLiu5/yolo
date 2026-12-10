import Foundation

/// Adaptive quality (Agent Note 2026-10-11-adaptive-quality), as the
/// player's `quality.js`: the screen lowers its video bitrate cap when the
/// connection cannot carry the stream, and raises it again, one rung at a
/// time, once it comfortably can. A step down is a new stream now
/// (`reason: "quality"`, `maxVideoKbps`); a step up never replaces the
/// stream that plays and its buffer, it is where the screen's next stream
/// on that media path starts (`health.rate`), as a step down's rate is once
/// it has played 90 seconds without a stall. The Hub keeps either for this
/// device and path. The rules and their numbers are the player's
/// `QUALITY_POLICY`; a change to one changes the other.
public struct QualityController: Sendable {
  public static let ladder: [Int] = [400, 700, 1000, 1500, 2200, 3000, 4000, 6000, 9000, 13000]
  static let requiredHeadroom = 1.15
  static let downSafety = 0.75
  static let downAfterBuffering = 8.0
  static let downAfterDraining = 20.0
  static let downCooldown = 20.0
  static let lowBuffer = 20.0
  static let healthyBuffer = 30.0
  static let upHeadroom = 1.6
  static let upSustain = 90.0
  static let keepDownAfter = 90.0
  static let steadyGap = 5.0
  static let upMinAfterDown = 120.0
  static let upMaxSustain = 900.0
  static let oscillationWindow = 300.0
  static let penaltyReset = 1800.0
  static let minSamples = 2
  static let upMinSamples = 3
  static let defaultAudioKbps = 128.0
  static let staleSample = 30.0
  static let minRemaining = 20.0
  static let pendingTimeout = 60.0

  /// One measurement, about every second.
  public struct Sample: Sendable {
    public var throughputKbps: Double
    public var sampleCount: Int
    public var bufferedAhead: Double
    public var buffering: Bool
    /// The stream switches variants by itself (a multi-variant playlist).
    public var adaptive: Bool
    public var downloading: Bool
    public var sampleAge: Double?
    /// Nil for a live stream.
    public var remaining: Double?
    public var restBuffered: Bool
    public var rate: Double

    public init(
      throughputKbps: Double, sampleCount: Int, bufferedAhead: Double, buffering: Bool, adaptive: Bool = false,
      downloading: Bool = true, sampleAge: Double? = nil, remaining: Double?, restBuffered: Bool = false, rate: Double = 1
    ) {
      self.throughputKbps = throughputKbps
      self.sampleCount = sampleCount
      self.bufferedAhead = bufferedAhead
      self.buffering = buffering
      self.adaptive = adaptive
      self.downloading = downloading
      self.sampleAge = sampleAge
      self.remaining = remaining
      self.restBuffered = restBuffered
      self.rate = rate
    }
  }

  public enum Decision: Sendable, Equatable {
    case keep
    /// A step down: ask for a new stream with this cap now.
    case change(maxVideoKbps: Int?)
    /// A rate kept for the next stream on this path, a step up or a step
    /// down that has worked; nil lifts the cap.
    case kept(maxVideoKbps: Int?)
  }

  /// Whether a stream reported its limits: until then a rebuild leaves the
  /// cap out and the Hub uses what it remembers.
  public private(set) var known = false
  public private(set) var cap: Int?
  private var ceiling: Double?
  private var videoKbps: Double?
  private var audioKbps = defaultAudioKbps
  private var live = false
  private var path: String?
  /// A step up kept for the next stream: `.some(nil)` for no cap, nil for
  /// none since this stream started.
  private var next: Int??
  private var floor: Double?
  private var item: String?
  private var startedAt = 0.0
  private var insufficientSince: Double?
  private var bufferingSince: Double?
  private var comfortableSince: Double?
  private var lastDownAt: Double?
  private var lastUpAt: Double?
  private var sustain = upSustain
  /// The cap is a step down's that has not worked yet: this item plays at
  /// it, and it is kept for the next stream only once it has.
  private var trial = false
  private var steadySince = 0.0
  private var observedAt = 0.0
  private var pending: (at: Double, down: Bool, from: Double?)?

  /// The owner's own cap, which adaptive quality leaves alone until the
  /// owner goes back to Auto: nil for Auto, `.some(nil)` for the most the
  /// media path carries.
  public private(set) var chosen: Int??

  public init() {}

  /// What a rebuild sends as `maxVideoKbps`: nil to leave it out (unknown),
  /// `.some(nil)` to say "no cap".
  public var requestCap: Int?? {
    if let chosen { return .some(chosen) }
    return known ? .some(startCap) : nil
  }

  /// Where the next stream on this path starts: a kept step up, else the
  /// cap this one plays with.
  private var startCap: Int? { next ?? cap }

  /// A kept step up for the report's `health.rate`: the playing stream's
  /// path and the rate (nil for no cap), until a stream starts there.
  public var rate: (path: String, kbps: Int?)? {
    guard let next, let path else { return nil }
    return (path, next)
  }

  /// The rungs worth offering the owner: those under the path's ceiling.
  public var choices: [Int] {
    Self.ladder.filter { rung in ceiling.map { $0 <= 0 || Double(rung) < $0 } ?? true }
  }

  /// The owner chose a cap (`.some`), or Auto (nil). A cap is a new stream
  /// at it, which the caller asks for; Auto goes on from what plays.
  public mutating func choose(_ cap: Int??) {
    chosen = cap
    pending = nil
    next = nil
    insufficientSince = nil
    bufferingSince = nil
    comfortableSince = nil
    if let cap {
      known = true
      self.cap = cap
    }
  }

  /// A new stream's `limits` and `profile`, and the media path it came by
  /// (`lan`, `wan`, `relay`), at `now` (seconds).
  public mutating func load(limits: JSONValue?, profile: JSONValue?, isLive: Bool, item: String?, path: String? = nil, now: Double) {
    let capBefore = cap
    let sameItem = item == self.item
    if !sameItem { floor = nil }
    let steppedDown = pending?.down == true
    var nothingLower = false
    if steppedDown, let from = pending?.from, let video = profile?["videoKbps"]?.number, video >= from * 0.95 {
      // The step down gave no lower bitrate: no point asking again on this item.
      floor = video
      nothingLower = true
    }
    self.item = item
    self.path = ["lan", "wan", "relay"].contains(path) ? path : nil
    pending = nil
    next = nil
    if let limits, limits.object != nil {
      known = true
      ceiling = limits["ceilingKbps"]?.number
      cap = limits["capped"]?.bool == true ? limits["maxVideoKbps"]?.int : nil
    }
    videoKbps = profile?["videoKbps"]?.number
    audioKbps = profile?["audioKbps"]?.number ?? Self.defaultAudioKbps
    live = isLive
    startedAt = now
    // A step down's stream tries its rate, and so does a new stream of the
    // item at that rate (a seek's, a recovery's).
    trial = chosen == nil && sameItem && cap != nil && (steppedDown ? !nothingLower : trial && cap == capBefore)
    steadySince = now
    observedAt = now
    insufficientSince = nil
    bufferingSince = nil
    comfortableSince = nil
  }

  /// A requested stream never came, or was refused: a step down may be
  /// asked for again in 10 seconds.
  public mutating func abandon(now: Double) {
    if pending?.down == true { lastDownAt = now - Self.downCooldown + 10 }
    pending = nil
  }

  public mutating func observe(_ sample: Sample, now: Double) -> Decision {
    if sample.buffering || now - observedAt > Self.steadyGap { steadySince = now }
    observedAt = now
    if let pending, now - pending.at > Self.pendingTimeout { self.pending = nil }
    guard chosen == nil, pending == nil else { return .keep }
    let video = videoKbps ?? 0
    if sample.restBuffered || (sample.remaining.map { $0 < Self.minRemaining } ?? false) {
      insufficientSince = nil
      comfortableSince = nil
      return .keep
    }
    // No download finished for a while and none in flight: the estimate
    // says nothing about the link now.
    let stale = sample.sampleAge.map { $0 > Self.staleSample && !sample.downloading } ?? false
    if let lastDownAt, now - lastDownAt > Self.penaltyReset { sustain = Self.upSustain }
    let speed = max(1, sample.rate)

    // Down: a new stream now, never for a stream that adapts by itself, a
    // live one, or one whose bitrate is unknown.
    bufferingSince = sample.buffering ? (bufferingSince ?? now) : nil
    let insufficient = !live && !stale && video > 0 && !sample.adaptive && sample.sampleCount >= Self.minSamples && sample.throughputKbps > 0
      && sample.throughputKbps < (video + audioKbps) * speed * Self.requiredHeadroom
      && (sample.buffering || sample.bufferedAhead < Self.lowBuffer)
    insufficientSince = insufficient ? (insufficientSince ?? now) : nil
    if insufficient {
      let stalled = bufferingSince.map { now - $0 >= Self.downAfterBuffering } ?? false
      let draining = insufficientSince.map { now - $0 >= Self.downAfterDraining } ?? false
      let cooled = lastDownAt.map { now - $0 >= Self.downCooldown } ?? true
      if (stalled || draining) && cooled, let target = downTarget(sample, video: video, speed: speed) {
        if let lastUpAt, now - lastUpAt < Self.oscillationWindow { sustain = min(Self.upMaxSustain, sustain * 2) }
        lastDownAt = now
        pending = (now, true, video)
        cap = target
        next = nil
        comfortableSince = nil
        return .change(maxVideoKbps: target)
      }
    }

    // A step down that worked: kept for the next stream.
    if trial && now - steadySince >= Self.keepDownAfter {
      trial = false
      next = .some(cap)
      return .kept(maxVideoKbps: cap)
    }

    // Up: kept for the next stream, which a rebuild now would throw the
    // buffer away for.
    guard let current = startCap else { return .keep }
    // Past the ladder, or at the node's ceiling: no device cap at all.
    let higher = Self.ladder.first { $0 > current }
    let top = ceiling.flatMap { $0 > 0 ? $0 : nil }
    let target: Int? = higher.flatMap { rung in top.map { Double(rung) >= $0 } ?? false ? nil : rung }
    let need = (target.map(Double.init) ?? top ?? max(Double(current) * 1.5, Double(Self.ladder[Self.ladder.count - 1]))) + audioKbps
    let comfortable = !stale && sample.sampleCount >= Self.upMinSamples && !sample.buffering && (live || sample.bufferedAhead >= Self.healthyBuffer)
      && sample.throughputKbps >= need * speed * Self.upHeadroom
    guard comfortable else {
      comfortableSince = nil
      return .keep
    }
    let since = comfortableSince ?? now
    comfortableSince = since
    let held = now - since >= sustain && now - startedAt >= sustain
    let afterDown = lastDownAt.map { now - $0 >= Self.upMinAfterDown } ?? true
    guard held && afterDown else { return .keep }
    lastUpAt = now
    trial = false
    next = .some(target)
    comfortableSince = nil
    return .kept(maxVideoKbps: target)
  }

  private func downTarget(_ sample: Sample, video: Double, speed: Double) -> Int? {
    if let floor, video <= floor * 1.05 { return nil }
    let budget = (sample.throughputKbps * Self.downSafety / speed - audioKbps).rounded(.down)
    var rung = Self.ladder.last { Double($0) <= budget } ?? Self.ladder[0]
    if Double(rung) >= video * 0.85 {
      let limit = min(video * 0.85, Double(rung))
      guard let lower = Self.ladder.last(where: { Double($0) < limit }) else { return nil }
      rung = lower
    }
    if let cap, rung >= cap { return nil }
    return rung
  }
}
