import SwiftUI

struct RootView: View {
    @State var webViewModel: WebViewModel

    var body: some View {
        DiceWebContainerView(viewModel: webViewModel)
            .ignoresSafeArea()
        .background(Color.black)
    }
}

#Preview {
    RootView(webViewModel: WebViewModel())
}
