import Foundation

/// The home's large pictures and the rows from the owner's libraries that
/// suit what this profile watched (Agent Note
/// 2027-01-01-home-recommendations). The node chooses them and a screen only
/// draws them, as the player's `home-rows.js` does.
public struct HomeRows: Sendable, Hashable {
  /// Why a title is here.
  public enum Why: Sendable, Hashable {
    case recent
    /// Like the title named, which was watched.
    case like(String)
    /// Of a genre this profile watches.
    case genre(String)

    init?(json: JSONValue?) {
      switch json?["kind"]?.string {
      case "recent": self = .recent
      case "like": guard let title = json?["title"]?.string, !title.isEmpty else { return nil }; self = .like(title)
      case "genre": guard let genre = json?["genre"]?.string, !genre.isEmpty else { return nil }; self = .genre(genre)
      default: return nil
      }
    }
  }

  /// A title the large picture shows.
  public struct Feature: Sendable, Hashable, Identifiable {
    public let item: MediaItem
    /// Its wide picture.
    public let backdrop: String
    public let description: String?
    public let genres: [String]
    /// Out of 10.
    public let rating: Double?
    public let contentRating: String?
    public let why: Why?
    public var id: String { item.id }

    init?(json: JSONValue) {
      guard let item = MediaItem(library: json), let backdrop = json["backdrop"]?.string else { return nil }
      self.item = item
      self.backdrop = backdrop
      description = json["description"]?.string.flatMap { $0.isEmpty ? nil : $0 }
      genres = (json["genres"]?.array ?? []).compactMap(\.string)
      rating = json["rating"]?.number
      contentRating = json["contentRating"]?.string
      why = Why(json: json["why"])
    }
  }

  public struct Row: Sendable, Hashable, Identifiable {
    /// What it is called: what was added last, what suits the profile, what
    /// is like a title watched, or a genre.
    public enum Role: Sendable, Hashable {
      case recent, picks, like(String), genre(String)
    }

    public let id: String
    public let role: Role
    public let items: [MediaItem]
    /// When each came into its library, by item id.
    public let added: [String: Date]

    /// A card is new for a week after its title was added.
    public static let newFor: TimeInterval = 7 * 24 * 3600

    /// The cards that say New.
    public func new(now: Date = Date()) -> Set<String> {
      guard role == .recent else { return [] }
      return Set(added.filter { now.timeIntervalSince($0.value) < Self.newFor }.keys)
    }

    init?(json: JSONValue) {
      guard let id = json["id"]?.string else { return nil }
      switch json["role"]?.string {
      case "recent": role = .recent
      case "picks": role = .picks
      case "like": guard let title = json["why"]?["title"]?.string else { return nil }; role = .like(title)
      case "genre": guard let genre = json["genre"]?.string else { return nil }; role = .genre(genre)
      // One a later server adds.
      default: return nil
      }
      self.id = id
      let entries = json["items"]?.array ?? []
      items = entries.compactMap(MediaItem.init(library:))
      added = Dictionary(entries.compactMap { entry in
        guard let id = entry["id"]?.string, let at = entry["addedAt"]?.number else { return nil }
        return (id, Date(timeIntervalSince1970: at / 1000))
      }, uniquingKeysWith: { first, _ in first })
      if items.isEmpty { return nil }
    }
  }

  public let features: [Feature]
  public let rows: [Row]

  public init() {
    features = []
    rows = []
  }

  public init(json: JSONValue) {
    features = (json["hero"]?.array ?? []).compactMap(Feature.init(json:))
    rows = (json["rows"]?.array ?? []).compactMap(Row.init(json:))
  }

  public var isEmpty: Bool { features.isEmpty && rows.isEmpty }
  public var recent: Row? { rows.first { $0.role == .recent } }
  /// The rows besides what was added last.
  public var suited: [Row] { rows.filter { $0.role != .recent } }
}

extension APIClient {
  /// The home's large pictures and rows. An older server has none.
  public func homeRows() async throws -> HomeRows {
    do {
      return HomeRows(json: try await request("/v1/home/rows"))
    } catch let error as YoloAPIError where error.status == 404 {
      return HomeRows()
    }
  }
}
