# Step zero results (2026-12-22)

Everything here was measured on the devbox VM (8 CPU cores, no graphics card, no phone). What needs a real phone is marked.

## Done and measured
| Check | Result |
|---|---|
| 3D flip, no graphics card | three.js, one light, rounded card with a front, back and gold edge. 36 to 41 frames a second at 900x600 on software-only graphics (SwiftShader) in Electron. Smooth enough for a weak laptop; phone not yet measured. Script: `spike/flip/` |
| Background remover speed | U-2-Net small (`u2netp`, Apache-2.0, 4.6 MB) through onnxruntime. About 0.2 s a photo at 320x320 on CPU, 0.3 to 0.4 s to load. On a made-up portrait it marked 26.3% of the picture as the person; the true share was 26.5%. Real portraits not tried. Script: `spike/remover/` |
| Card edges and text | OpenCV.js finds the card, straightens it, Tesseract.js reads it. 5 of 6 stand-in photos found and all 4 fields read on each (name, company, email, phone). The 6th failed: light card on a light table. The app must offer drag-the-corners. Stand-ins are drawn, not photographed, so this proves the pipeline, not the success rate. Script: `spike/edges/` |
| Tag logic for NFC sending | An off-phone reader (select tag, read capability file, read the message in 59-byte pieces) gets back exactly the link, and the link plus a 405-byte contact card. Sharing off is refused. All 12 checks pass. This proves the logic, not that phones accept it. Test: `spike/shell/test/` |
| One code base | The same `www/index.html` builds into an Android app (Capacitor, debug APK 4.7 MB, includes the NFC service and the permission set the plan asked for: normal NFC permission, NFC and card emulation both marked not required) and loads in desktop Electron. |

## Needs real phones (the test app is ready)
`step-zero/tapdex-nfc-spike-debug.apk` is a test build (debug-signed, not for anyone else). It shows the phone's NFC and card emulation state, shares a link or a link plus contact card, only answers while its screen is open, and keeps a log. The page lists the seven things to try: other Android screen on, off, locked; iPhone on and locked; link plus contact card; NFC off; app in the background; case and tap position.

## Not found / open
- Google Play: Android's docs describe host card emulation as general purpose. No Play rule against non-payment use was found by search. Unconfirmed until the Play Console.
- Not verified: whether iPhones open an NDEF link from an Android-emulated tag, and what locked screens do. That is exactly what the phones are for.
- Update proof and where installers are published: not started (open question 8).

## Licence list (read from each package's licence field; read the licence files again before shipping)
| Piece | Version | Licence |
|---|---|---|
| three.js | 0.188.0 | MIT |
| Electron | 45.8.2 | MIT |
| onnxruntime-node (web build for the app) | 1.31.1 | MIT |
| @techstark/opencv-js (OpenCV 5) | 5.0.0 | Apache-2.0 |
| tesseract.js | 7.0.0 | Apache-2.0 |
| Tesseract English data (`@tesseract.js-data/eng`) | fetched at run time in the test | Apache-2.0 per its package; must be bundled, not fetched, in the app |
| Capacitor core, CLI, Android | 9.2.0 | MIT |
| U-2-Net small model (`u2netp.onnx`, from the rembg release) | sha256 309c8469...f4ddd8 | Apache-2.0 (U-2-Net repository licence) |

Fonts: none added; system fonts only, as planned. No GPL, AGPL, non-commercial or unlicensed piece is in use. BRIA RMBG and Wikipedia text stay excluded.
