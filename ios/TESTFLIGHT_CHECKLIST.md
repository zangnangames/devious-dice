# TestFlight Checklist

## App Store Connect

- App name: `DiceIOSApp`
- Bundle ID: `com.zangnangames.diceios`
- SKU: `diceiosapp-001`
- Primary language: `Korean` or `English`

Create the app record in App Store Connect before the first upload.

## Xcode Signing

- Open `/Users/yuhwanjun/git/zangnan/dice/ios/DiceIOSApp.xcodeproj`
- Select the `DiceIOSApp` target
- Under `Signing & Capabilities`:
  - choose your Apple Developer team
  - keep signing as `Automatic`
  - confirm the bundle identifier matches the App Store Connect app record

## Versioning

- Marketing version: `1.0.0`
- Build number: `1`

For every new TestFlight upload:

1. increment `CURRENT_PROJECT_VERSION`
2. rebuild the web bundle
3. archive again

## Pre-Archive

Run:

```bash
npm run build:ios:web
npm run build:ios:project
```

Confirm:

- the app launches on device
- app icon is visible in Xcode
- `ios/DiceIOSApp/WebBundle/index.html` is current

## Archive

In Xcode:

1. Select `Any iOS Device (arm64)`
2. Product -> Archive
3. Wait for Organizer to open

Or from terminal:

```bash
npm run archive:ios
```

## Upload

In Organizer:

1. `Distribute App`
2. `App Store Connect`
3. `Upload`
4. keep automatic signing defaults unless you need a custom profile

Or from terminal after a successful archive:

```bash
npm run export:ios:appstore
```

## After Upload

- Wait for processing in App Store Connect
- Add internal testers first
- Add external testers only after Beta App Review setup if needed

## Known Project Notes

- The app icon is currently a placeholder generated from the dice theme
- The app is a `WKWebView` wrapper around the local web bundle
- Hardware volume controls drive the cheat-volume behavior in iOS builds
