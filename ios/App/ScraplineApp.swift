import SwiftUI

@main
struct ScraplineApp: App {
    var body: some Scene {
        WindowGroup {
            GameView()
                .ignoresSafeArea()
                .background(Color("LaunchBackground"))
                .statusBarHidden()
                // The first swipe from an edge only wakes the home indicator, so thumbs don't leave the game.
                .defersSystemGestures(on: .all)
                .onAppear { UIApplication.shared.isIdleTimerDisabled = true }
        }
    }
}
