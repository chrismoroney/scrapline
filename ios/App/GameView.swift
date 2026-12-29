import SwiftUI
import WebKit

/// Runs the game, which is inside the app as Game.html. `npm run ios` rebuilds that file from `src`.
struct GameView: UIViewRepresentable {
    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(GameFile(), forURLScheme: GameFile.scheme)
        config.mediaTypesRequiringUserActionForPlayback = []
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = context.coordinator
        web.isOpaque = false
        web.backgroundColor = .clear
        web.scrollView.isScrollEnabled = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        #if DEBUG
        web.isInspectable = true
        #endif
        web.load(URLRequest(url: GameFile.address, cachePolicy: .reloadIgnoringLocalCacheData))
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate {
        /// iOS can reclaim the game's memory in the background. Start it again instead of showing a blank screen.
        func webViewWebContentProcessDidTerminate(_ web: WKWebView) {
            web.load(URLRequest(url: GameFile.address))
        }
    }
}

/// Serves Game.html from a fixed address, so the saved settings and best score stay with it.
private final class GameFile: NSObject, WKURLSchemeHandler {
    static let scheme = "scrapline"
    static let address = URL(string: "scrapline://game/")!

    func webView(_ web: WKWebView, start task: WKURLSchemeTask) {
        guard task.request.url?.path() == "/",
              let file = Bundle.main.url(forResource: "Game", withExtension: "html"),
              let data = try? Data(contentsOf: file) else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        task.didReceive(URLResponse(url: Self.address, mimeType: "text/html", expectedContentLength: data.count, textEncodingName: "utf-8"))
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ web: WKWebView, stop task: WKURLSchemeTask) {}
}
