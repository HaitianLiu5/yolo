import Foundation

/// Adaptive quality (Agent Note 2026-10-11-adaptive-quality), as the
/// player's `quality.js`: the screen lowers its video bitrate cap when the
/// connection cannot carry the stream, and raises it again, one rung at a
/// time, once it comfortably can. A step down is a new stream now
/// (`reason: "quality"`, `maxVideoKbps`), and so is a step up on a stream
/// far below what the link carries; any other step up is where the screen's
/// next stream on that media path starts (`health.rate`). A step's rate,
/// down or far up, is kept only once it has played 90 seconds without a
/// stall. The rules and their numbers are the player's `QUALITY_POLICY`; a
/// change to one changes the other.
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
  static let upMinAfterDown = 120.0
  static let upMaxSustain = 900.0
  static let oscillationWindow = 300.0
  static let penaltyReset = 1800.0
  /// The eager step up (`quality.js`'s `eager*` policy).
  static let eagerSustain = 10.0
  static let eagerBuffer = 8.0
  static let eagerMinGain = 2.0
  static let eagerFilledShare = 0.4
  static let eagerPerItem = 2
  static let eagerAfterDown = 600.0
  static let keepAfter = 90.0
  static let steadyGap = 5.0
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
    /// Ask for a new stream with this cap now, for this stream alone
    /// (`keepRate: false`): a step down, or a step far up.
    case change(maxVideoKbps: Int?)
    /// A rate kept for the next stream on this path: a step up, or a step
    /// that has worked; nil lifts the cap.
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
  /// The source's own video: no higher cap brings a better one.
  private var original = false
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
  /// The least throughput while headroom lasts, for the rung to take.
  private var comfortableKbps = Double.infinity
  private var eagerSince: Double?
  private var eagerKbps = Double.infinity
  private var eagerSteps = 0
  /// A step, down or eagerly up, has not worked yet: this item plays at it,
  /// and it is kept for the next stream only once it has played steadily.
  private var trial = false
  private var steadySince = 0.0
  private var observedAt = 0.0
  private var sustain = upSustain
  private var pending: (at: Double, down: Bool, from: Double?)?

  /// The owner's own cap: nil for Auto, `.some(nil)` for the most the media
  /// path carries. Streams ask for it, and nothing goes above it; on a
  /// connection that cannot carry it the steps below it still apply.
  public private(set) var chosen: Int??

  public init() {}

  /// What a rebuild sends as `maxVideoKbps`: nil to leave it out (unknown),
  /// `.some(nil)` to say "no cap".
  public var requestCap: Int?? {
    if let chosen, !heldBelow { return .some(chosen) }
    return known ? .some(startCap) : nil
  }

  /// Whether the connection holds this item under the owner's quality.
  public var heldBelow: Bool {
    guard let chosen, known, let cap else { return false }
    return chosen.map { cap < $0 } ?? true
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
    Self.ladder.filter { rung in rung == (chosen ?? nil) || (ceiling.map { $0 <= 0 || Double(rung) < $0 } ?? true) }
  }

  /// The owner chose a cap (`.some`), or Auto (nil). A cap is a new stream
  /// at it, which the caller asks for; Auto goes on from what plays.
  public mutating func choose(_ cap: Int??) {
    chosen = cap
    pending = nil
    next = nil
    trial = false
    eagerSince = nil
    insufficientSince = nil
    bufferingSince = nil
    comfortableSince = nil
    if let cap {
      known = true
      self.cap = cap
    }
  }

  /// A new stream's `limits` and `profile`, and the media path it came by
  /// (`lan`, `tailnet`, `wan`, `relay`), at `now` (seconds).
  public mutating func load(limits: JSONValue?, profile: JSONValue?, isLive: Bool, item: String?, path: String? = nil, now: Double) {
    let sameItem = item == self.item
    if !sameItem {
      floor = nil
      eagerSteps = 0
    }
    let capBefore = cap
    var nothingLower = false
    eagerSince = nil
    eagerKbps = .infinity
    comfortableKbps = .infinity
    if let pending, pending.down, let from = pending.from, let video = profile?["videoKbps"]?.number, video >= from * 0.95 {
      // The step down gave no lower bitrate: no point asking again on this item.
      floor = video
      nothingLower = true
    }
    let stepped = pending
    self.item = item
    self.path = ["lan", "tailnet", "wan", "relay"].contains(path) ? path : nil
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
    original = profile?["original"]?.bool == true
    startedAt = now
    // A step's stream tries its rate, and so does a new stream of the item at
    // that rate (a seek's, a recovery's).
    if let stepped {
      trial = sameItem && (stepped.down ? cap != nil && !nothingLower : true)
    } else {
      trial = sameItem && trial && cap != nil && cap == capBefore
    }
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
    guard pending == nil else { return .keep }
    let video = videoKbps ?? 0
    if sample.restBuffered || (sample.remaining.map { $0 < Self.minRemaining } ?? false) {
      insufficientSince = nil
      comfortableSince = nil
      return .keep
    }
    // No download finished for a while and none in flight: the estimate says
    // nothing about the link now.
    let stale = sample.sampleAge.map { $0 > Self.staleSample && !sample.downloading } ?? false
    if let lastDownAt, now - lastDownAt > Self.penaltyReset { sustain = Self.upSustain }
    let speed = max(1, sample.rate)

    // Down: a new stream now, never for a stream that adapts by itself, a
    // live one, or one whose bitrate is unknown.
    bufferingSince = sample.buffering ? (bufferingSince ?? now) : nil
    let insufficient = !live && video > 0 && !sample.adaptive && !stale && sample.sampleCount >= Self.minSamples && sample.throughputKbps > 0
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

    // A step, down or far up, that worked: kept for the next stream.
    if trial, now - steadySince >= Self.keepAfter {
      trial = false
      next = .some(cap)
      return .kept(maxVideoKbps: cap)
    }

    // Up now: a stream far below what the link carries.
    if let cap, !live, !original, !stale, video > 0, !sample.adaptive, !sample.buffering, sample.sampleCount >= Self.upMinSamples, sample.bufferedAhead >= Self.eagerBuffer,
       video >= Double(cap) * Self.eagerFilledShare, eagerSteps < Self.eagerPerItem,
       lastDownAt.map({ now - $0 >= Self.eagerAfterDown }) ?? true {
      eagerKbps = min(eagerKbps, sample.throughputKbps)
      if let leap = carried(above: cap, throughput: eagerKbps, speed: speed), leap.kbps >= Double(cap) * Self.eagerMinGain {
        let since = eagerSince ?? now
        eagerSince = since
        if now - since >= Self.eagerSustain {
          eagerSteps += 1
          lastUpAt = now
          next = nil
          pending = (now, false, video)
          return .change(maxVideoKbps: leap.cap)
        }
      } else {
        eagerSince = nil
        eagerKbps = .infinity
      }
    } else {
      eagerSince = nil
      eagerKbps = .infinity
    }

    // Up: kept for the next stream.
    guard let current = startCap else { return .keep }
    let comfortable = !stale && sample.sampleCount >= Self.upMinSamples && !sample.buffering && (live || sample.bufferedAhead >= Self.healthyBuffer)
      && carried(above: current, throughput: sample.throughputKbps, speed: speed) != nil
    guard comfortable else {
      comfortableSince = nil
      comfortableKbps = .infinity
      return .keep
    }
    comfortableKbps = min(comfortableKbps, sample.throughputKbps)
    let since = comfortableSince ?? now
    comfortableSince = since
    let held = now - since >= sustain && now - startedAt >= sustain
    let afterDown = lastDownAt.map { now - $0 >= Self.upMinAfterDown } ?? true
    guard held && afterDown, let step = carried(above: current, throughput: comfortableKbps, speed: speed) else { return .keep }
    comfortableKbps = .infinity
    lastUpAt = now
    next = .some(step.cap)
    comfortableSince = nil
    return .kept(maxVideoKbps: step.cap)
  }

  /// The highest rate above `current` that the throughput carries
  /// comfortably. Past the ladder, or at the node's ceiling, it is no device
  /// cap at all (`cap` nil).
  private func carried(above current: Int, throughput: Double, speed: Double) -> (cap: Int?, kbps: Double)? {
    let top = ceiling.flatMap { $0 > 0 ? $0 : nil }
    let last = Double(Self.ladder[Self.ladder.count - 1])
    var steps: [(cap: Int?, kbps: Double)] = Self.ladder
      .filter { rung in rung > current && (top.map { Double(rung) < $0 } ?? true) && ((chosen ?? nil).map { rung <= $0 } ?? true) }
      .map { ($0, Double($0)) }
    let limited = (chosen ?? nil).map { limit in !(top.map { Double(limit) >= $0 } ?? false) } ?? false
    if !limited { steps.append((nil, top ?? max(Double(current) * 1.5, last))) }
    return steps.last { throughput >= ($0.kbps + audioKbps) * speed * Self.upHeadroom }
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
