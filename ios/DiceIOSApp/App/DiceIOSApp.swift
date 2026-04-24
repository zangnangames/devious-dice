import SwiftUI

@main
struct DiceIOSApp: App {
    @State private var webViewModel = WebViewModel()

    var body: some Scene {
        WindowGroup {
            RootView(webViewModel: webViewModel)
        }
    }
}
