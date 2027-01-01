import SwiftUI
import YoloKit

/// The home's top: one title at a time over its picture, which fills the
/// screen behind the rows (`FeatureBackdrop`). Left of Play and right of
/// Details turn to the title before and after.
struct FeatureHero: View {
  @Environment(AppModel.self) private var model
  @Environment(\.openDetails) private var openDetails
  @Environment(\.accessibilityReduceMotion) private var still
  @FocusState private var focused: Bool
  let features: [HomeRows.Feature]
  let turns: FeatureTurns

  var body: some View {
    if let feature = turns.current(of: features) {
      VStack(alignment: .leading, spacing: 12) {
        Spacer(minLength: 0)
        Group {
          if let reason = feature.reason { Text(reason).font(.callout.weight(.semibold)) }
          Text(feature.item.title).font(.system(size: 76, weight: .bold)).lineLimit(2).minimumScaleFactor(0.6)
          Text(feature.facts).font(.callout).foregroundStyle(.white.opacity(0.78)).lineLimit(1)
          if let description = feature.description {
            Text(description).font(.callout).foregroundStyle(.white.opacity(0.78)).lineLimit(2)
          }
        }
        .frame(maxWidth: 1000, alignment: .leading)
        HStack(spacing: 32) {
          Button { model.play(title: feature.item, orOpen: openDetails) } label: { Label("Play", systemImage: "play.fill") }
            .onMoveCommand { if $0 == .left { turn(-1) } }
          Button("Details") { openDetails(feature.item) }
            .onMoveCommand { if $0 == .right { turn(1) } }
          Spacer()
          if features.count > 1 { dots(feature) }
        }
        .focused($focused)
        .padding(.top, 16)
      }
      .padding(.horizontal, 80)
      .frame(height: 600)
      .focusSection()
      // Still under the focus: Play must play what was on screen.
      .task(id: [focused, turns.stopped, still, model.player.isPresented]) {
        guard !focused, !turns.stopped, !still, !model.player.isPresented, features.count > 1 else { return }
        while true {
          try? await Task.sleep(for: FeatureTurns.every)
          guard !Task.isCancelled else { return }
          withAnimation(.easeOut(duration: 0.5)) { turns.move(by: 1, in: features) }
        }
      }
    }
  }

  private func turn(_ step: Int) {
    turns.stop()
    withAnimation(.easeOut(duration: still ? 0 : 0.35)) { turns.move(by: step, in: features) }
  }

  private func dots(_ shown: HomeRows.Feature) -> some View {
    HStack(spacing: 14) {
      ForEach(features) { feature in
        Capsule().fill(.white.opacity(feature.id == shown.id ? 1 : 0.4)).frame(width: feature.id == shown.id ? 28 : 12, height: 12)
      }
    }
    .accessibilityHidden(true)
  }
}

/// The title's picture behind the whole home, dark where the words are and
/// gone once the rows are read past it.
struct FeatureBackdrop: View {
  let feature: HomeRows.Feature?
  let scrolled: Bool

  var body: some View {
    ZStack {
      if let feature {
        ArtworkView(thumbnail: feature.backdrop, landscape: false)
          .id(feature.id)
          .transition(.opacity)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .overlay { LinearGradient(colors: [.black.opacity(0.75), .clear], startPoint: .leading, endPoint: UnitPoint(x: 0.65, y: 0.5)) }
    .overlay { LinearGradient(stops: [.init(color: .black.opacity(0.5), location: 0), .init(color: .clear, location: 0.2), .init(color: .clear, location: 0.35), .init(color: .black, location: 0.9)], startPoint: .top, endPoint: .bottom) }
    .opacity(scrolled ? 0 : 1)
    .background(.black)
    .accessibilityHidden(true)
  }
}
