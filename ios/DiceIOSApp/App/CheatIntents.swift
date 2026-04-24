import AppIntents

struct ToggleCheatIntent: AppIntent {
    static var title: LocalizedStringResource = "Toggle Cheat"
    static var description = IntentDescription("Turns the dice cheat mode on or off.")
    static var openAppWhenRun = false

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        let enabled = CheatStateStore.toggle()
        let dialog = IntentDialog(enabled ? "Cheat On" : "Cheat Off")
        return .result(dialog: dialog)
    }
}

struct DiceAppShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: ToggleCheatIntent(),
            phrases: [
                "Toggle cheat in \(.applicationName)",
                "Toggle dice cheat in \(.applicationName)"
            ],
            shortTitle: "Toggle Cheat",
            systemImageName: "switch.2"
        )
    }
}
