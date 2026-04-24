import Foundation
import WebKit

final class DiceURLSchemeHandler: NSObject, WKURLSchemeHandler {
    private let webBundleURL: URL

    override init() {
        let resourceURL = Bundle.main.resourceURL ?? URL(fileURLWithPath: Bundle.main.bundlePath)
        webBundleURL = resourceURL.appendingPathComponent("WebBundle")
        super.init()
    }

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let requestURL = urlSchemeTask.request.url else {
            urlSchemeTask.didFailWithError(URLError(.badURL))
            return
        }

        let rawPath = requestURL.path
        let relativePath = rawPath.isEmpty || rawPath == "/" ? "index.html" : String(rawPath.dropFirst())
        let fileURL = webBundleURL.appendingPathComponent(relativePath).standardized

        guard fileURL.path.hasPrefix(webBundleURL.path) else {
            urlSchemeTask.didFailWithError(URLError(.noPermissionsToReadFile))
            return
        }

        guard let data = try? Data(contentsOf: fileURL) else {
            urlSchemeTask.didFailWithError(URLError(.fileDoesNotExist))
            return
        }

        let mime = Self.mimeType(for: fileURL.pathExtension)
        let response = URLResponse(
            url: requestURL,
            mimeType: mime,
            expectedContentLength: data.count,
            textEncodingName: "utf-8"
        )
        urlSchemeTask.didReceive(response)
        urlSchemeTask.didReceive(data)
        urlSchemeTask.didFinish()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {}

    private static func mimeType(for ext: String) -> String {
        switch ext.lowercased() {
        case "html":        return "text/html"
        case "js", "mjs":  return "text/javascript"
        case "css":         return "text/css"
        case "wasm":        return "application/wasm"
        case "json":        return "application/json"
        case "png":         return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "svg":         return "image/svg+xml"
        default:            return "application/octet-stream"
        }
    }
}
