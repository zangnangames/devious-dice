import SwiftUI

struct DiceWebContainerView: UIViewRepresentable {
    let viewModel: WebViewModel

    func makeUIView(context: Context) -> DiceWebView {
        let webView = DiceWebView(frame: .zero, configuration: viewModel.makeConfiguration())
        webView.navigationDelegate = context.coordinator
        webView.scrollView.bounces = false
        webView.isOpaque = false
        webView.backgroundColor = .black
        viewModel.configure(webView)
        context.coordinator.loadInitialPage(into: webView)
        return webView
    }

    func updateUIView(_ uiView: DiceWebView, context: Context) {}

    func makeCoordinator() -> Coordinator {
        Coordinator(viewModel: viewModel)
    }
}
