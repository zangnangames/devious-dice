import Foundation
import Observation
import WebKit

@Observable
final class WebViewModel {
    @ObservationIgnored
    var webView: WKWebView?
    var statusText: String? = "Loading web bundle"
    var currentVolume: Float = 0.5
    var cheatEnabled: Bool = CheatStateStore.currentValue()
    @ObservationIgnored
    private var cheatObserver: NSObjectProtocol?

    @ObservationIgnored
    private lazy var bridge = WebBridge(
        getVolume: { [weak self] in
            Double(self?.currentVolume ?? 0.5)
        },
        getCheatEnabled: { [weak self] in
            self?.cheatEnabled ?? true
        },
        onLog: { [weak self] message in
            guard let self else { return }
            statusText = message
        }
    )
    @ObservationIgnored
    private lazy var volumeBridge = VolumeBridge(
        onVolumeChange: { [weak self] value, _ in
            guard let self else { return }
            currentVolume = value
            let effectiveCheat = cheatEnabled && value > 0.0001
            statusText = effectiveCheat
                ? "Cheat volume \(Int(value * 100))%"
                : "Cheat OFF"
            bridge.pushVolumeChange(into: webView, volume: Double(value))
            if value <= 0.0001 {
                cheatEnabled = CheatStateStore.set(false)
            }
            bridge.pushCheatChange(into: webView, enabled: cheatEnabled && value > 0.0001)
        }
    )
    @ObservationIgnored
    private lazy var motionBridge = MotionBridge(
        onShake: { [weak self] in
            guard let self else { return }
            bridge.pushShake(into: webView)
        }
    )

    func configure(_ webView: WKWebView) {
        self.webView = webView
        volumeBridge.attach(to: webView)
        bridge.attach(to: webView)
        volumeBridge.start()
        motionBridge.start()
        if cheatObserver == nil {
            cheatObserver = NotificationCenter.default.addObserver(
                forName: CheatStateStore.notification,
                object: nil,
                queue: .main
            ) { [weak self] notification in
                guard let self else { return }
                let enabled = notification.userInfo?["enabled"] as? Bool ?? CheatStateStore.currentValue()
                cheatEnabled = enabled
                bridge.pushCheatChange(into: webView, enabled: enabled && currentVolume > 0.0001)
                statusText = enabled && currentVolume > 0.0001 ? "Cheat On" : "Cheat Off"
            }
        }
    }

    func handleLoadFinished() {
        statusText = "Web app ready"
        bridge.pushVolumeChange(into: webView, volume: Double(currentVolume))
        bridge.pushCheatChange(into: webView, enabled: cheatEnabled && currentVolume > 0.0001)
    }

    func handleLoadFailed(_ error: Error) {
        statusText = error.localizedDescription
    }

    func reload() {
        webView?.reload()
    }

    func makeConfiguration() -> WKWebViewConfiguration {
        let configuration = WKWebViewConfiguration()
        configuration.userContentController = bridge.makeUserContentController()
        configuration.preferences.isElementFullscreenEnabled = true
        configuration.setURLSchemeHandler(DiceURLSchemeHandler(), forURLScheme: "dice")
        return configuration
    }
}
