import SwiftUI
import YoloKit

/// The home's top, under the status bar: one title at a time over its
/// picture, a swipe away from the next.
struct FeatureHero: View {
  @Environment(AppModel.self) private var model
  @Environment(\.openDetails) private var openDetails
  @Environment(\.horizontalSizeClass) private var sizeClass
  @Environment(\.accessibilityReduceMotion) private var still
  let features: [HomeRows.Feature]
  let turns: FeatureTurns

  private var regular: Bool { sizeClass == .regular }

  var body: some View {
    @Bindable var turns = turns
    ScrollView(.horizontal, showsIndicators: false) {
      LazyHStack(spacing: 0) {
        ForEach(features) { slide($0).containerRelativeFrame(.horizontal) }
      }
      .scrollTargetLayout()
    }
    .scrollTargetBehavior(.paging)
    .scrollPosition(id: $turns.shown)
    .onScrollPhaseChange { _, phase in if phase == .interacting { turns.stop() } }
    .containerRelativeFrame(.vertical) { height, _ in Self.height(of: height, regular: regular) }
    .overlay(alignment: regular ? .bottomTrailing : .bottom) { dots }
    .task(id: [turns.stopped, still, model.player.isPresented]) {
      guard !turns.stopped, !still, !model.player.isPresented, features.count > 1 else { return }
      while true {
        try? await Task.sleep(for: FeatureTurns.every)
        guard !Task.isCancelled else { return }
        withAnimation(.easeInOut(duration: 0.5)) { turns.move(by: 1, in: features) }
      }
    }
    // The next picture is there before its turn.
    .task(id: features.map(\.id)) { await model.artwork?.prefetch(features.map(\.backdrop), landscape: false) }
  }

  /// Most of the screen, with the first row showing under it.
  static func height(of screen: CGFloat, regular: Bool) -> CGFloat {
    min(max(screen * (regular ? 0.62 : 0.66), 420), regular ? 720 : 600)
  }

  private func slide(_ feature: HomeRows.Feature) -> some View {
    Color.clear
      .overlay { ArtworkView(thumbnail: feature.backdrop, landscape: false) }
      .clipped()
      .overlay {
        LinearGradient(stops: [
          .init(color: .black.opacity(0.35), location: 0), .init(color: .clear, location: 0.2),
          .init(color: .clear, location: 0.35), .init(color: Color(.systemBackground).opacity(0.75), location: 0.7), .init(color: Color(.systemBackground), location: 1),
        ], startPoint: .top, endPoint: .bottom)
      }
      .overlay(alignment: .bottomLeading) { words(feature) }
      .accessibilityElement(children: .contain)
  }

  private func words(_ feature: HomeRows.Feature) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      if let reason = feature.reason { Text(reason).font(.subheadline.weight(.semibold)).lineLimit(1) }
      Text(feature.item.title).font(regular ? .system(size: 44, weight: .bold) : .largeTitle.bold()).lineLimit(2).minimumScaleFactor(0.7)
      Text(feature.facts).font(.subheadline).foregroundStyle(.white.opacity(0.78)).lineLimit(2)
      if let description = feature.description {
        Text(description).font(.subheadline).foregroundStyle(.white.opacity(0.78)).lineLimit(2)
      }
      HStack(spacing: 12) {
        Button {
          turns.stop()
          model.play(title: feature.item, orOpen: openDetails)
        } label: {
          Label("Play", systemImage: "play.fill").fontWeight(.semibold).foregroundStyle(.black).padding(.horizontal, 24).frame(minHeight: 48).background(.white, in: Capsule())
        }
        .accessibilityLabel("Play \(feature.item.title)")
        Button {
          turns.stop()
          openDetails(feature.item)
        } label: {
          Text("Details").fontWeight(.semibold).foregroundStyle(.white).padding(.horizontal, 24).frame(minHeight: 48).background(.white.opacity(0.18), in: Capsule())
        }
      }
      .buttonStyle(.plain)
      .padding(.top, 8)
    }
    .frame(maxWidth: 560, alignment: .leading)
    .padding(.horizontal, CardsAcross.margin)
    .padding(.bottom, regular ? 16 : 36)
  }

  @ViewBuilder private var dots: some View {
    if features.count > 1 {
      let shown = turns.current(of: features)?.id
      HStack(spacing: 8) {
        ForEach(features) { feature in
          Capsule().fill(.white.opacity(feature.id == shown ? 1 : 0.4)).frame(width: feature.id == shown ? 18 : 7, height: 7)
        }
      }
      .padding(.horizontal, CardsAcross.margin)
      .padding(.bottom, regular ? 36 : 12)
      .animation(.easeOut(duration: 0.2), value: shown)
      .allowsHitTesting(false)
      .accessibilityHidden(true)
    }
  }
}
