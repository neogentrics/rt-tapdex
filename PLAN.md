# RT TapDex: plan (draft 1, 2026-12-18)

Planning only. No code, no repository until the owner says. Roadmap: `ROADMAP.md`. Questions for the owner: `docs/open-questions.md`. Hub note: `docs/hub-note.md`.

## What it is
A digital business card app with two jobs:
1. **Design and share your own cards.** Cards float as 3D objects in dark space and flip to show a back.
2. **Card wallet.** Keep cards other people give you (business cards, not bank cards), find them again, save them to contacts.

Android and desktop (Windows, macOS, Linux) are built together. iPhone is planned and developed too (owner, 2026-12-18) but cannot be tested live until he has an Apple Developer account, expected January 2027. Android is the first live test. Later the Mac App Store and Microsoft Store, tested the same way. Same features on both, handled for touch or for mouse and keyboard. Offered on Google Play and as downloads on the owner's website; iPhone and the other stores follow. Standalone app: it needs no other Recon Towers app.

**Supported Windows** (owner rule, 2026-12-22, from the first release): Windows 10 22H2 (build 19045) or later, no server editions. The installer checks this and says so; the check is the shared one coming from the RT Calculator planning session, taken by tag, not written here. The portable file has no installer, so how it is covered is settled when the shared check arrives.

**Every build installs without extra steps** (owner rule, 2026-12-22). Every app gets a native Fedora build: Linux ships an AppImage, a .deb and a Fedora .rpm. No build may need the person to install anything else by hand: the .deb and .rpm bring their own dependencies through the package manager, and the AppImage is built with the static runtime so it starts without libfuse2. Each is tried on a clean system, Fedora included, before release.

## Name
Working name **RT TapDex** (suite pattern "RT <what it is>"). Check done 2026-12-18, search only, not legal advice:
- No app or business card product called TapDex found.
- One USPTO application for TAPDEX (serial 88861477, filed April 2020, Class 42 software design) is listed as dead; owner Tapwow, LLC. Confirm status at the USPTO before the store listing.
- Rolodex marks belong to Berol Corporation. "Rolodex" and "TapDex" share only the "dex" ending; not close. A "ROLIDEX APP" application exists for a card-scanner app, so avoid any name or art that plays on "Rolodex".
- Owner's rule: if a real trademark or product conflict turns up, the name changes.
- Many "Tap..." digital-card apps exist (Tapni, TapSnap, Tapt, Cardtapp). TapDex is distinct enough but crowded; the Play Store name check happens at listing time.

## How it is built (proposal, proved at step zero)
- Desktop: Electron like the other suite apps. Phone: Capacitor (MIT) around the same screens, as chosen for the Reader phone companion plan. One shared renderer, two shells.
- iPhone: Capacitor also builds iOS, so the same screens go to iPhone. Build and signing need a Mac and the Apple Developer account ($99 a year; Reader plan verified this). Mac builds run on GitHub Actions or a tester's Mac. Rule from v0.2: nothing in the shared screens may assume Android. Not verified: whether the iPhone can send by tap. As far as I know it reads NFC tags but cannot act as one for sharing, so on iPhone sending is QR, link and share sheet, receiving a tap from Android works by reading it. iPhone's own NameDrop covers iPhone to iPhone. Check Apple's current rules at the v0.8 step.
- Android-only native part: a small Kotlin module for NFC sending (see below) and the share-target list. No Capacitor plugin does this today; we write it.
- Shared modules, never copies: recon-theme (looks), recon-core (update card, link-all-apps, metadata scrubber, sync folder code where it fits). A new TapDex-only piece that other apps could use (card file format, vCard writer) goes in recon-core only if a second app wants it.
- 3D: three.js (MIT), a card is a thin rounded box with front and back textures, one light, soft shadow. Falls back to a flat flip animation if the graphics are weak.
- Storage: one folder per user, each card a small JSON file plus its pictures. A card file is called `.rtcard` (a zip of that folder). Everything stays on the device.

## Designer
- Build from scratch: layers of text, shapes, images, colour, alignment grid. Front and back.
- Scan or photograph an existing card: find edges, straighten (OpenCV.js, Apache-2.0), read the text (Tesseract, Apache-2.0, runs on the device), place the text as editable layers, keep the picture as a background if the owner wants.
- Background remover, built in: an ONNX model run with ONNX Runtime Web (MIT) on the device. Models must be Apache/MIT (for example U2-Net, MODNet, BiRefNet). Avoid BRIA RMBG: its licence is non-commercial, so it goes to the owner only if he wants it. Step zero measures size and quality. RT Photos hand-off is offered only when RT Photos is installed (detected the way other suite apps are); otherwise show a "get RT Photos" suggestion.
- Finishes: metallic, crystal, glass, matte, done as shaders and layered textures. Crystal follows recon-theme's Crystal look so the card and the app match.
- Imported photos: offer to strip location and camera details (shared metadata scrubber, only because people share these cards).
- Card fields: name, phone, email, social links, website, portfolio link, short video, QR code.
- Profile page: a themed page like Linktree, built from the same card, with the QR code.

## Sharing
Rule for every way: nothing is sent until the person chooses it, and the screen says what will be shared.

**QR code** (always available, every platform). Encodes a link. The link carries the card text compressed in the part after `#`, which a web server never receives, so the web page can show the card with no stored data. Pictures are too big for a QR code or a tap, so the page shows text and a themed card; full pictures travel only if the sender chooses to attach them (see open question 2).

**NFC tap (Android).** Facts from the search: Android Beam (the old phone-to-phone push) is deprecated and gone, so we cannot use it. Google's docs support host-based card emulation (HCE, since Android 4.4) and reader mode. Approach, to be proved at step zero on two real phones:
1. The sending phone runs an HCE service that acts as an NFC Forum "type 4 tag" holding an NDEF message: a URL record (the card link) and, if it fits, a vCard record.
2. The receiving phone needs nothing special. Android reads it as an ordinary tag when the screen is on; an iPhone reads the URL in the background. The link opens TapDex if installed (verified Android App Link) or the web page if not.
3. "With the user's permission": the service answers only while the person is on the Tap to share screen with a card chosen, and stops when they leave. If NFC is off, we explain and open the system NFC setting; we cannot switch it on ourselves.
4. The manifest asks only for the normal NFC permission and marks NFC as not required, so phones without NFC can still install. Contact saving uses the system "add contact" screen, which needs no contacts permission at all, easier for Google Play.
5. Not yet verified, to be read from Google's current docs and Play policy before building: whether Play wants a declaration for HCE use outside payments, behaviour with locked screens, Samsung and Pixel differences. A second tap to send back is a later idea.

**Share sheet.** List the apps and contacts Android or the desktop system offers; the person picks. Message always includes both: the web page link (floating card, Save contact button, download link for TapDex) and a vCard file with the link in its note field.

**Web card page.** Static page on the owner's website: the floating 3D card, flip, Save contact (vCard made in the browser), download buttons for Play and the website. No sign-in, no cookies, no analytics, no database.

## Wallet
- Camera or picture, then "is there a back to this card?", then front and back stored together.
- Text read on the device into fields the person can fix; the read-out is a first draft, never trusted.
- Gallery of flippable cards. Save to contacts through the system screen, photo from the card if there is a face, else the company logo.
- Optional company lookup: off by default, sends only the company name, source with a clean licence (Wikidata is CC0; Wikipedia text is CC BY-SA, which is not on the owner's list, so ask).
- Find again: search box over people, companies, tags and notes (v0.3 for names and companies, v0.7 for the rest), groups, tags, notes such as where you met.

## Sync, in stages
1. v0.6 Google Drive or Dropbox, the user's own account. Uses the app's own hidden folder or a folder the user picks, so the app asks for the narrowest permission. Cards are encrypted before upload. Clashes are shown to the person, never silently overwritten.
2. v1.2 same network.
3. v1.3 the owner's own server, after his move.
Cloud sign-in needs a registered app with each provider (Google needs a verification review for Drive access). That is a task, not a blocker: use the narrow "app data" folder scope first.

## Privacy
Other people's contact details stay on the user's device or the user's own cloud. No TapDex server stores cards. No analytics or crash reporter unless the owner asks. The web card page keeps nothing. Play's data safety form is filled honestly: data is on the device only.

## Looks and house rules
- Brand look: dusk or night, one light source. No occult, alchemy or eye symbols (so no all-seeing or "dex" eye art, no alchemical marks in card templates).
- recon-theme (owner confirmed 2026-12-18: used in TapDex like every other app; v0.5.0 at the time, take the latest tag at build time). It dresses the app's own screens and is the base for the card finishes (metallic, crystal, glass) and for card and profile themes; the look files must dress the app's own screens (the start screen must not stay flat: the open issue pattern), checked by looking at it in every theme.
- **Auto-update, exactly like RT Markdown Reader** (owner rule 2026-12-19, day-one 1.0 item). Desktop: the Reader's own pattern, electron-updater checking on start and every 6 hours, background download, verified by the installer's signature files, install on restart (quit first so unsaved work is asked about). Windows installed app and Linux AppImage replace themselves; the Windows portable file, Mac (unsigned), Linux .deb and Fedora .rpm get the same card with "Open the download page". Android: Google Play updates the Play build; the website file only gets the card and a download link, because an Android app cannot replace itself outside Play. iPhone: the App Store. The card is the shared one from recon-core (bottom centre, Restart to update, Later, dot on Help), taken at a tag, never edited. Don't set `autoUpdater.channel` (see recon-core docs). The updater goes in the first alpha build so no test install is stranded. Open point: the Reader reads its public GitHub releases, TapDex's repo is private (open question 8).
- Standard update card, shared "link all apps" first-launch question, metadata features where relevant (imported photos), menus the same as other suite apps (File, Edit, View, Help, Preferences).
- Bugs first. Back up code to a private GitHub repo once one exists, with the standard CONTRIBUTING, CODE_OF_CONDUCT and SECURITY files.

## Licences
Fine with notices: MIT, BSD, Apache, ISC, zlib, MPL, LGPL, CC0, CC BY. To the owner: GPL, AGPL, non-commercial, no licence, patent-encumbered codecs, fonts and art with their own terms.
Candidates (read each licence file before adding): three.js MIT; ONNX Runtime Web MIT; OpenCV.js Apache-2.0; Tesseract Apache-2.0; qrcode-generator MIT; a QR reader such as jsQR Apache-2.0; Capacitor MIT. Fonts: system fonts by default; a short list of OFL fonts only if the owner agrees (open question 5). No HEVC or other patent-encumbered video codecs: the short video plays whatever the system plays and is stored as given.

## Testing
Devbox can build the Android app (Android SDK is installed there) and run the desktop app on its screen, but it cannot test NFC taps between phones. Real phones are needed: the owner's phone, a second Android phone, and a tester's Mac for desktop. iPhone, Mac App Store and Microsoft Store tests wait for the Apple account and a store account. Step zero ends with the owner and a tester doing taps and writing down what happened. Each build: automated tests for card file reading, vCard output (against real contact apps), search, and sync clashes.

## Risks, in order
1. NFC works differently on different phones. Mitigation: QR and share sheet always work; step zero measures.
2. Background remover quality with licence-clean models. Mitigation: tell the owner the numbers; offer manual touch-up.
3. Google Play: a new personal developer account needs a closed test with 12 testers for 14 days before release; Android developer verification arrives worldwide in 2027. Start the 14-day clock during the alpha.
4. OCR on stylised cards. Mitigation: fields are always editable and never saved unseen.
5. iPhone and store rules cannot be tested until the accounts exist. Mitigation: keep shared screens platform-neutral and read each store's rules early.
6. Drive and Dropbox sign-in setup and review time.

## Order of work
Step zero, then v0.2 and v0.3 together as alpha (design, share, wallet), v0.4 NFC, v0.5 photo-to-card and finishes, v0.6 sync, v0.7 organise, v0.8 iPhone (once the Apple account exists), v1.0 Android, desktop and website, v1.4 more stores. The shared screens stay iPhone-ready throughout. Each stage is one brief to a devbox build session; the planning session keeps the roadmap page current and reports on "check on the VM".
