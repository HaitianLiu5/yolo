import Foundation

/// What the tailnet and the relay carry, as this screen timed them, and
/// which of the two carries its streams, by `media-paths.js`'s rules: a
/// tailnet with less than a 720p stream needs gives way to a relay that
/// measures `gain` times faster, and has the streams back once it is no
/// slower (Agent Note 2026-10-13-media-off-the-worker).
public struct PathSpeeds: Sendable, Equatable {
  /// A tailnet this fast is never compared with the relay, whose ceiling is
  /// 720p.
  public static let enoughKbps = 4000
  static let gain = 1.5
  static let kept: TimeInterval = 600

  private struct Measured: Sendable, Equatable {
    var kbps: Int
    var at: Date
  }

  private var tailnetOrigin: String?
  private var tailnet: Measured?
  private var relay: Measured?
  /// Whether the relay carries this screen's streams for its speed.
  public private(set) var relayFaster = false

  public init() {}

  /// Whether the tailnet at `origin` is to be timed: never, or not lately.
  public func isDue(_ origin: String, now: Date = Date()) -> Bool {
    guard origin == tailnetOrigin, let tailnet else { return true }
    return now.timeIntervalSince(tailnet.at) >= Self.kept
  }

  /// Keeps a new reading of the tailnet. True when the relay is to be timed
  /// too: one that failed lately is not.
  public mutating func measured(tailnet kbps: Int, origin: String, now: Date = Date()) -> Bool {
    if origin != tailnetOrigin { relayFaster = false }
    tailnetOrigin = origin
    tailnet = Measured(kbps: kbps, at: now)
    guard kbps < Self.enoughKbps else {
      relayFaster = false
      return false
    }
    if let relay, relay.kbps == 0 { return now.timeIntervalSince(relay.at) >= Self.kept }
    return true
  }

  public mutating func measured(relay kbps: Int, now: Date = Date()) {
    guard let tailnet else { return }
    relay = Measured(kbps: kbps, at: now)
    relayFaster = Double(kbps) > Double(tailnet.kbps) * (relayFaster ? 1 : Self.gain)
  }

  /// A stream started before the relay was timed: both are due again.
  public mutating func interrupted() { tailnet?.at = .distantPast }

  /// A stream failed on the relay taken for its speed.
  public mutating func relayFailed(now: Date = Date()) {
    relayFaster = false
    relay = Measured(kbps: 0, at: now)
  }

  /// Whether to time both again later.
  public var slow: Bool { relayFaster || (tailnet?.kbps ?? 0) < Self.enoughKbps }

  /// The round's choice with these readings: the relay in place of a slower
  /// tailnet, and what the path carries.
  public func applied(to choice: MediaPathChoice, media: MediaInfo) -> MediaPathChoice {
    guard choice.path == .tailnet, media.tailnet?.origin == tailnetOrigin else { return choice }
    let viaRelay = relayFaster && media.relay
    return MediaPathChoice(path: viaRelay ? .relay : .tailnet, probes: choice.probes, hairpin: choice.hairpin, kbps: viaRelay ? relay?.kbps : tailnet?.kbps)
  }
}

/// Times one response as it arrives, as `measureSpeed()` in `media-paths.js`.
public enum SpeedTest {
  static let skipBytes = 512 * 1024
  static let readSeconds = 1.2
  static let timedSeconds = 0.6
  static let maxSeconds = 4.0

  /// What the path carries, in kbps, or nil when it did not say.
  public static func run(_ request: URLRequest) async -> Int? {
    let meter = Meter()
    let session = URLSession(configuration: .ephemeral, delegate: meter, delegateQueue: nil)
    var request = request
    request.cachePolicy = .reloadIgnoringLocalCacheData
    let task = session.dataTask(with: request)
    let kbps = await withTaskCancellationHandler {
      await withCheckedContinuation { continuation in
        meter.start(continuation)
        task.resume()
        DispatchQueue.global().asyncAfter(deadline: .now() + maxSeconds) { meter.finish() }
      }
    } onCancel: {
      meter.finish(nothing: true)
    }
    session.invalidateAndCancel()
    return kbps
  }

  private final class Meter: NSObject, URLSessionDataDelegate, @unchecked Sendable {
    private let lock = NSLock()
    private var continuation: CheckedContinuation<Int?, Never>?
    private var over = false
    private var started = ProcessInfo.processInfo.systemUptime
    private var total = 0
    private var since: Double?
    private var last = 0.0
    private var timed = 0
    private var late = 0

    func start(_ continuation: CheckedContinuation<Int?, Never>) {
      lock.lock()
      let ended = over
      if !ended { self.continuation = continuation }
      started = ProcessInfo.processInfo.systemUptime
      lock.unlock()
      if ended { continuation.resume(returning: nil) }
    }

    func finish(nothing: Bool = false) {
      lock.lock()
      over = true
      let waiting = continuation
      continuation = nil
      let kbps = nothing ? nil : answer()
      lock.unlock()
      waiting?.resume(returning: kbps)
    }

    private func answer() -> Int? {
      if let since, last > since { return Int(Double(timed) * 8 / 1000 / (last - since)) }
      // It never got through the bytes to skip: its second half says.
      let seconds = ProcessInfo.processInfo.systemUptime - started - maxSeconds / 2
      return late > 0 && seconds > 0 ? Int(Double(late) * 8 / 1000 / seconds) : nil
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse, completionHandler: @escaping @Sendable (URLSession.ResponseDisposition) -> Void) {
      let ok = (response as? HTTPURLResponse)?.statusCode == 200
      completionHandler(ok ? .allow : .cancel)
      if !ok { finish(nothing: true) }
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
      lock.lock()
      let now = ProcessInfo.processInfo.systemUptime
      total += data.count
      if now - started >= maxSeconds / 2 { late += data.count }
      var enough = false
      if let since {
        timed += data.count
        last = now
        enough = now - started >= readSeconds && now - since >= timedSeconds
      } else if total >= skipBytes {
        since = now
      }
      lock.unlock()
      if enough { finish() }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) { finish() }
  }
}
