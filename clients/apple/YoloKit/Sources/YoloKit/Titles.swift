import Foundation
import Synchronization

/// Titles in the language this screen shows (Agent Note
/// 2026-10-25-metadata-plugins), as the player's `titles.js`. What `/v1`
/// lists comes in it already, each item with the `originalTitle` it replaced;
/// the Hub's messages (sessions, a `load`) name an item once for every
/// screen, so this screen puts its own language's title in, and asks Yolo
/// for those it has not met.
public final class Titles: Sendable {
  public static let shared = Titles()

  public struct Item: Sendable, Hashable {
    public let source: JSONValue
    public let title: String
    var key: String? { Titles.key(source, title) }
  }

  private struct Store {
    /// "<plugin>:<id>\n<title the Hub gives>" → this screen's title.
    var known: [String: String] = [:]
    var asks: [String: Int] = [:]
    var waiting: [Item] = []
  }
  private let store = Mutex(Store())
  private static let maxAsks = 3

  /// The language changed: what was learned was in the other one.
  public func forget() { store.withLock { $0 = Store() } }

  static func key(_ source: JSONValue?, _ title: String?) -> String? {
    guard let title, !title.isEmpty, let plugin = source?["plugin"]?.string, let id = source?["id"]?.string else { return nil }
    return "\(plugin):\(id)\n\(title)"
  }

  /// Keeps the titles a `/v1` answer carries, wherever in it an item is.
  func learn(_ value: JSONValue) {
    var found: [String: String] = [:]
    Self.collect(value, into: &found)
    if !found.isEmpty { store.withLock { $0.known.merge(found) { $1 } } }
  }

  private static func collect(_ value: JSONValue, into found: inout [String: String]) {
    if let list = value.array {
      for entry in list { collect(entry, into: &found) }
    } else if let fields = value.object {
      if let original = fields["originalTitle"]?.string, let title = fields["title"]?.string {
        if let source = fields["source"] {
          if let key = key(source, original) { found[key] = title }
        } else if let id = fields["id"]?.string {
          found["\(id)\n\(original)"] = title
        }
      }
      for entry in fields.values where entry.array != nil || entry.object != nil { collect(entry, into: &found) }
    }
  }

  /// `title` of `source` as this screen shows it, for now its own, in this
  /// screen's script, when Yolo must be asked.
  public func shown(_ title: String?, of source: JSONValue?) -> String? {
    guard let title, let source, let key = Self.key(source, title), let language = ShownLanguage.tag, !Self.written(title, in: language) else { return title }
    return store.withLock { store in
      if let known = store.known[key] { return known }
      let item = Item(source: source, title: title)
      if store.asks[key, default: 0] < Self.maxAsks, !store.waiting.contains(item) { store.waiting.append(item) }
      return Self.inScript(title, language)
    }
  }

  /// An item (`{ source, title }`) of a Hub's message with this screen's title.
  public func shown(_ item: JSONValue?) -> JSONValue? {
    guard let item, var fields = item.object, let title = fields["title"]?.string,
          let shown = shown(title, of: fields["source"]), shown != title else { return item }
    fields["title"] = .string(shown)
    return .object(fields)
  }

  /// What Yolo must be asked for, once.
  func takeWaiting() -> [Item] {
    store.withLock { store in
      let batch = Array(store.waiting.prefix(100))
      store.waiting.removeFirst(batch.count)
      for item in batch { if let key = item.key { store.asks[key, default: 0] += 1 } }
      return batch
    }
  }

  /// True when Yolo had one of `items` in this screen's language.
  func answered(_ items: [Item], titles: [JSONValue], pending: Bool) -> Bool {
    store.withLock { store in
      var learned = false
      for (index, item) in items.enumerated() {
        guard let key = item.key else { continue }
        if titles.indices.contains(index), let title = titles[index].string {
          store.known[key] = title
          learned = true
        } else if !pending {
          store.asks[key] = Self.maxAsks
        }
      }
      return learned
    }
  }

  /// `text` in the characters `language` is written in: Traditional Chinese
  /// in Simplified, the Chinese a screen shows (`inScript()` in the core).
  static func inScript(_ text: String, _ language: String) -> String {
    guard language.lowercased().hasPrefix("zh"), isChinese(text) else { return text }
    guard let simplified = text.applyingTransform(StringTransform("Hant-Hans"), reverse: false) else { return text }
    // The system reads every 乾 as 干, these words' too.
    return ["隆", "坤"].reduce(simplified) { text.contains("乾\($1)") ? $0.replacingOccurrences(of: "干\($1)", with: "乾\($1)") : $0 }
  }

  private static func isChinese(_ text: String) -> Bool {
    func has(_ pattern: String) -> Bool { text.range(of: pattern, options: .regularExpression) != nil }
    return has(#"\p{Script=Han}"#) && !has(#"[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]"#)
  }

  /// Whether `text` is written for someone who reads `language`, by its
  /// script (`writtenIn()` in the core).
  static func written(_ text: String, in language: String) -> Bool {
    func has(_ pattern: String) -> Bool { text.range(of: pattern, options: .regularExpression) != nil }
    let others = #"[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]"#
    switch language.split(separator: "-").first?.lowercased() {
    case "zh": return isChinese(text) && inScript(text, language) == text
    case "en": return has(#"\p{Script=Latin}"#) && !has(#"\p{Script=Han}"#) && !has(others)
    default: return true
    }
  }
}

extension APIClient {
  /// Asks Yolo for the titles met without one in this screen's language:
  /// whether it had any, and whether some are still being looked up.
  public func askTitles() async -> (learned: Bool, pending: Bool) {
    let items = Titles.shared.takeWaiting()
    guard !items.isEmpty else { return (false, false) }
    let body = JSONValue.object(["items": .array(items.map { .object(["source": $0.source, "title": .string($0.title)]) })])
    let answer = try? await request("/v1/titles", method: "POST", body: body)
    let pending = answer?["pending"]?.bool ?? false
    return (Titles.shared.answered(items, titles: answer?["titles"]?.array ?? [], pending: pending), pending)
  }
}
