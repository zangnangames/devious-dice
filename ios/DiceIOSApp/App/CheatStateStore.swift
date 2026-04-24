import Foundation

enum CheatStateStore {
    private static let key = "dice.cheat.enabled"
    static let notification = Notification.Name("DiceCheatStateDidChange")

    static func currentValue() -> Bool {
        if UserDefaults.standard.object(forKey: key) == nil {
            return true
        }

        return UserDefaults.standard.bool(forKey: key)
    }

    @discardableResult
    static func set(_ enabled: Bool) -> Bool {
        UserDefaults.standard.set(enabled, forKey: key)
        NotificationCenter.default.post(name: notification, object: nil, userInfo: ["enabled": enabled])
        return enabled
    }

    @discardableResult
    static func toggle() -> Bool {
        set(!currentValue())
    }
}
