# RT TapDex

Digital business cards: design and share your own, and keep the ones other people give you. Android, Windows, macOS and Linux from
one set of screens; iPhone later.

Status: 0.7.0, the first release, for Windows, macOS, Linux and Android: [download](https://github.com/neogentrics/rt-tapdex-releases/releases/latest).
No server and no account: cards stay on your device. On Android, open the `.apk` from the download and allow your browser to install it.

- Design a card front and back, show it floating in 3D, and share it by QR code, message, contact file or card file.
- On Android, share by tapping phones (NFC).
- Collect cards from a photo, a QR code, a link, a file or by typing; search them, call and email from them.
- Optional sync between your devices through one locked file in your own Google Drive or Dropbox.

See the [roadmap](ROADMAP.md), [changelog](CHANGELOG.md) and [help](help/00-home.md).

## Build

Needs Node 24. For Android also a JDK 21 and the Android SDK.

```
npm ci
npm test
npm start              # the desktop app
npm run android:apk    # a test APK in android/app/build/outputs/apk/debug
```
