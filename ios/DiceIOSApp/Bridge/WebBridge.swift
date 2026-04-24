import Foundation
import WebKit

final class WebBridge: NSObject {
    private let getVolume: () -> Double
    private let getCheatEnabled: () -> Bool
    private let onLog: (String) -> Void

    init(
        getVolume: @escaping () -> Double,
        getCheatEnabled: @escaping () -> Bool,
        onLog: @escaping (String) -> Void
    ) {
        self.getVolume = getVolume
        self.getCheatEnabled = getCheatEnabled
        self.onLog = onLog
    }

    func makeUserContentController() -> WKUserContentController {
        let controller = WKUserContentController()
        controller.add(self, name: "diceLog")
        let script = WKUserScript(
            source: """
            window.__diceVolume = window.__diceVolume ?? 0.5;
            window.__diceCheatEnabled = window.__diceCheatEnabled ?? true;
            window.__diceNativeShake = true;
            window.__diceLog = function(kind, message) {
              try {
                window.webkit.messageHandlers.diceLog.postMessage({
                  kind: kind,
                  message: String(message)
                });
              } catch (_) {}
            };
            window.addEventListener('error', function(event) {
              window.__diceLog('error', event.message || 'Unknown window error');
            });
            window.addEventListener('unhandledrejection', function(event) {
              var reason = event.reason && event.reason.message ? event.reason.message : String(event.reason);
              window.__diceLog('promise', reason || 'Unhandled promise rejection');
            });
            const originalConsoleError = console.error.bind(console);
            console.error = function() {
              const text = Array.from(arguments).map(function(entry) {
                try { return typeof entry === 'string' ? entry : JSON.stringify(entry); }
                catch (_) { return String(entry); }
              }).join(' ');
              window.__diceLog('console.error', text);
              originalConsoleError.apply(console, arguments);
            };
            window.DiceVolumeBridge = {
              getVolume: function() {
                return Promise.resolve(window.__diceVolume);
              }
            };
            window.DiceCheatBridge = {
              getEnabled: function() {
                return Promise.resolve(window.__diceCheatEnabled);
              }
            };
            """,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        controller.addUserScript(script)
        return controller
    }

    func attach(to webView: WKWebView) {
        pushVolumeChange(into: webView, volume: getVolume())
        pushCheatChange(into: webView, enabled: getCheatEnabled())
    }

    func pushVolumeChange(into webView: WKWebView?, volume: Double) {
        guard let webView else { return }
        let clamped = max(0, min(1, volume))
        let script = """
        window.__diceVolume = \(clamped);
        window.dispatchEvent(new CustomEvent('dice-volume-change', {
          detail: { volume: \(clamped) }
        }));
        """
        webView.evaluateJavaScript(script)
    }

    func pushShake(into webView: WKWebView?) {
        guard let webView else { return }
        let script = """
        window.dispatchEvent(new CustomEvent('dice-shake'));
        """
        webView.evaluateJavaScript(script)
    }

    func pushCheatChange(into webView: WKWebView?, enabled: Bool) {
        guard let webView else { return }
        let nextValue = enabled ? "true" : "false"
        let script = """
        window.__diceCheatEnabled = \(nextValue);
        window.dispatchEvent(new CustomEvent('dice-cheat-change', {
          detail: { enabled: \(nextValue) }
        }));
        """
        webView.evaluateJavaScript(script)
    }
}

extension WebBridge: WKScriptMessageHandler {
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "diceLog" else { return }
        guard let body = message.body as? [String: Any] else { return }
        let kind = body["kind"] as? String ?? "log"
        let text = body["message"] as? String ?? "Unknown message"
        onLog("[\(kind)] \(text)")
    }
}
