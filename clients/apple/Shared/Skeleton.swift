import SwiftUI

/// Placeholders where items are on their way, as the player's home draws
/// them (Agent Note 2026-10-11-yolo-web-client): the shapes given, in the
/// tone a picture's place has, with a soft band of light that crosses card
/// after card along a row. Still when the owner asked for less motion.
struct Skeleton<Shapes: View>: View {
  @Environment(\.accessibilityReduceMotion) private var still
  /// Its place in the row: each card's band starts a little after the last.
  var index = 0
  @ViewBuilder let shapes: Shapes

  private static var period: Double { 1.6 }

  var body: some View {
    shapes
      .hidden()
      .overlay {
        Rectangle().fill(.white.opacity(0.08))
        if !still {
          // Drawn from the clock, so a skeleton built again goes on where
          // the last one was.
          TimelineView(.animation) { timeline in
            GeometryReader { proxy in
              LinearGradient(colors: [.clear, .white.opacity(0.09), .clear], startPoint: .leading, endPoint: .trailing)
                .offset(x: proxy.size.width * offset(at: timeline.date))
            }
          }
        }
      }
      .mask { shapes }
      .allowsHitTesting(false)
      .accessibilityHidden(true)
  }

  /// From one width left of the shapes to one right of them in the first 60
  /// percent of the period, then a rest.
  private func offset(at date: Date) -> Double {
    let time = date.timeIntervalSinceReferenceDate - Double(index) * 0.09
    let phase = min(1, time.truncatingRemainder(dividingBy: Self.period) / Self.period / 0.6)
    return phase * phase * (3 - 2 * phase) * 2 - 1
  }
}

/// The bar that stands for one line of text: the line's own height in its
/// font, so the text takes its place without moving anything.
struct SkeletonLine: View {
  let font: Font
  /// How much of the width it fills.
  var width: CGFloat = 1

  var body: some View {
    Text(verbatim: " ")
      .font(font)
      .frame(maxWidth: .infinity)
      .hidden()
      .overlay {
        GeometryReader { proxy in
          Capsule()
            .frame(width: proxy.size.width * width, height: proxy.size.height * 0.6)
            .frame(maxHeight: .infinity)
        }
      }
  }
}
