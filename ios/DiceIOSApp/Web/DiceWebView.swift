import WebKit

final class DiceWebView: WKWebView {
    override func didMoveToWindow() {
        super.didMoveToWindow()
        scrollView.pinchGestureRecognizer?.isEnabled = false
        scrollView.bouncesZoom = false
        scrollView.maximumZoomScale = 1
        scrollView.minimumZoomScale = 1
    }
}
