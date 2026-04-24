# iOS Wrapper

This folder contains a SwiftUI `WKWebView` wrapper app for the dice web runtime.

## Layout

- `project.yml`: XcodeGen project definition
- `DiceIOSApp/`: Swift sources and app resources

## Generate the Xcode project

1. Install and open full Xcode.
2. Install XcodeGen.
3. Run:

```bash
cd ios
xcodegen generate
open DiceIOSApp.xcodeproj
```

## Web bundle workflow

The app expects the web build output under:

```text
ios/DiceIOSApp/WebBundle/
```

Copy the current web build into that folder before running:

```bash
npm run build
rsync -a --delete dist/ ios/DiceIOSApp/WebBundle/
```

## Bridge contract

The web app already supports:

- `window.DiceVolumeBridge.getVolume()`
- `window.dispatchEvent(new CustomEvent("dice-volume-change", { detail: { volume } }))`
- `window.dispatchEvent(new CustomEvent("dice-shake"))`

The iOS wrapper injects all of these. Volume uses `AVAudioSession.outputVolume`, and shake uses `CoreMotion`.

## Archive and TestFlight

Before archiving:

1. Build the web bundle:

```bash
npm run build:ios:web
```

2. Regenerate the Xcode project after `project.yml` changes:

```bash
npm run build:ios:project
```

3. Open Xcode and set:
   - your Apple Developer team
   - a unique bundle identifier if needed
   - signing to `Automatic`

4. In Xcode, confirm:
   - `Assets.xcassets/AppIcon.appiconset` is present
   - version is `1.0.0`
   - build number is `1`

Archive from Xcode:

1. Select `Any iOS Device (arm64)`.
2. Product -> Archive.
3. In Organizer, choose `Distribute App`.
4. Select `App Store Connect` -> `Upload`.

Optional command-line archive flow:

```bash
cd ios
xcodegen generate
xcodebuild \
  -project DiceIOSApp.xcodeproj \
  -scheme DiceIOSApp \
  -configuration Release \
  -archivePath build/DiceIOSApp.xcarchive \
  archive

xcodebuild \
  -exportArchive \
  -archivePath build/DiceIOSApp.xcarchive \
  -exportOptionsPlist ExportOptions-AppStore.plist \
  -exportPath build/export
```

Notes:

- TestFlight upload still requires valid signing and an App Store Connect app record.
- The current app icon set is a placeholder and can be replaced later.
- For each new upload, bump `CURRENT_PROJECT_VERSION` and rebuild.
