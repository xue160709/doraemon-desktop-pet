https://github.com/user-attachments/assets/5ecaa1c1-579d-4eec-b2f2-d123de816bc2

[简体中文](README.md) · **English** · [日本語](README.ja.md) · [한국어](README.ko.md)

# Doraemon Desktop Pet

**100% free.** All 32 actions, 32 expressions and four sizes are included. No in-app purchases or subscriptions. This unofficial fan project has no affiliation with or endorsement from the rights holders. The original code is available under the [MIT License](LICENSE), without warranty. The license does not grant rights to third-party characters, models or trademarks.

![Doraemon and the action panel](preview.png)

[Actions](previews/动作总览.png) · [Expressions](previews/表情总览.png) · [Transparent window](previews/透明窗口.png) · [XL size](previews/超大设置.png)

## Download and install

Choose one installer from [Releases](https://github.com/xue160709/doraemon-desktop-pet/releases/latest) and get `SHA256SUMS.txt`. Quit the pet before upgrading. On a Mac, check **Apple menu → [About This Mac](https://support.apple.com/en-us/116943)**.

| Device | Look for | Format |
| --- | --- | --- |
| Mac · Apple silicon (M series, arm64) | `macos-apple-silicon` | PKG or DMG |
| Mac · Intel processor (x86_64) | `macos-intel` | PKG or DMG |
| Windows x64 | `windows-x64-setup.exe` | EXE |

### macOS 13 or later

The app is ad hoc signed, without a Developer ID signature or Apple notarization. The PKG and DMG are unsigned. macOS may block installation or the first launch.

1. In Terminal, type `shasum -a 256`, add a space, drag the downloaded file into Terminal and press Return. Compare the result with the matching filename in `SHA256SUMS.txt`.
2. If it matches, double-click the **PKG** and follow the installer, or open the **DMG**, drag **哆啦 A 梦.app** into **Applications** and eject the disk image. Use only one format. Launch the app from Applications.
3. If macOS cannot verify the developer or check the app for malware, dismiss the alert. Only if you trust the source and verified the file, open **System Settings → Privacy & Security**, scroll to **Security**, select **Open Anyway** next to this app, then confirm **Open**. Authenticate if prompted.
4. If that option is missing, try opening the app once more and check again. Managed Macs may require an administrator. If the checksum differs or macOS reports damage or malware, stop. Delete the file and verify the source. Keep system protections enabled. See [Apple Support](https://support.apple.com/en-us/102445).

### Windows x64

Download `windows-x64-setup.exe`. Run `Get-FileHash -Algorithm SHA256 .\Doraemon-1.0.0-windows-x64-setup.exe` in PowerShell from the download folder, adjusting the version as needed. Compare the hash with the EXE entry. The installer is unsigned. Only run a verified download you trust, then follow the installer prompts.

## Play and customize

Right-click Doraemon or use the hover button to open the panel. Select the gear → **Language** to choose English, 简体中文, 日本語, 한국어 or the system default. Unsupported system languages fall back to English. Select **GitHub source** next to the disclaimer to open this repository in your default browser.

| Gesture | Response |
| --- | --- |
| Move the pointer | Doraemon looks toward it while idle |
| Tap the head, nose or belly | Wink, sneeze or laugh |
| Tap the bell, hands or feet | Ring, dance, wave or kick |
| Double-click or drag | Jump or change position |
| Choose Sleep, then tap | Rest and wake up |

Play, pause, skip or stop an action. **Play all** runs all 32 in order. Select a face to pin it, then click again or choose **Auto face** to reset. The tray menu can show, hide, reposition or quit the app.

Choose S, M, L or XL. XL defaults to twice L. Adjust it from 1.5× to 3× as screen space permits. Size, language and interaction preferences stay on your device. You can toggle idle actions, gaze, sound and effects independently.

## Build and test

Use Node.js 24, Rust stable and the platform build tools. On Mac install Xcode Command Line Tools. On Windows use Visual Studio C++ Build Tools, Rust MSVC and WebView2.

```sh
npm ci
npm test
npm start
```

- macOS — `npm run bundle` creates `哆啦 A 梦.app`.
- Windows — `npm run tauri -- build --bundles nsis` writes to `src-tauri/target/release/bundle/nsis/`.
- Browser tests — `npx playwright-core install chromium`, then `npm run test:ui` and `node test/languages.mjs`. On macOS run `npm run test:native` for the native windows.
- GitHub Actions — run **Desktop release** on main. Select **publish** to release two PKGs, two DMGs, the Windows EXE and checksums after independent Apple silicon, Intel and Windows installation tests. Keep signing material and credentials out of Git.
