import Foundation
import WebKit

extension DiceWebContainerView {
    final class Coordinator: NSObject, WKNavigationDelegate {
        private let viewModel: WebViewModel

        init(viewModel: WebViewModel) {
            self.viewModel = viewModel
        }

        func loadInitialPage(into webView: WKWebView) {
            guard let url = URL(string: "dice:///index.html") else {
                viewModel.statusText = "Invalid scheme URL"
                return
            }
            webView.load(URLRequest(url: url))
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            viewModel.handleLoadFinished()
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            viewModel.handleLoadFailed(error)
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            viewModel.handleLoadFailed(error)
        }
    }
}
