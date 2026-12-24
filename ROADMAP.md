# RT TapDex roadmap

Digital business cards for Android, iPhone, Windows, macOS and Linux. Design and share your own cards, and keep the cards other people give you. This file is the master list of every version and feature. The online roadmap page is built from it (`node docs/roadmap-page/build.mjs`), so change this file first.

Marks: `[ ]` planned, `[~]` being built, `[x]` done, `[?]` proposed and not yet agreed. Android comes first and is the first live test. iPhone is planned and developed too, but can only be tested live once the owner has an Apple Developer account (expected January 2027). The phone app and the desktop app are built together and have the same features, handled for touch or for mouse and keyboard. Bugs come before new features. No dates are promised.

## v0.1 | Step zero: prove it
Status: being built
Goal: Measure the risky parts before building. Nothing is released.

- [~] Two real Android phones: one phone shares a link by NFC tap and the other opens it, with and without TapDex installed. Test app built and its tag logic passes an off-phone reader test; needs two phones (owner)
- [~] Same tap read by an iPhone (it should open the card web page). Same test app; needs an iPhone
- [~] Try the tap with the screen locked, the app closed and NFC off, and write down exactly what happens. The test app has the checklist and a log; needs phones
- [x] A floating card that flips in 3D, smooth on a laptop without a graphics card. 36 to 41 frames a second on software-only graphics in the VM (three.js). A phone check comes with the test app
- [~] Background remover with a licence-clean model: size, speed and quality on a phone and on a PC. U-2-Net small (Apache-2.0), 4.6 MB, about 0.2 s a photo on 8 CPU cores, no graphics card. Quality on real portraits and the phone still to check
- [~] Find a card's edges in a photo, straighten it and read the text, on 20 real cards. Works on 5 of 6 stand-in photos, all text read; it failed on low contrast (light card on light table), so the app needs drag-the-corners. Needs 20 real cards (owner)
- [~] One shared screen code base running as an Android app and as a desktop app. The same page runs in a Capacitor Android build (APK built) and in Electron; needs a run on a phone
- [x] Licence list for every library and font we would use, read before any is added (docs/step-zero-results.md)
- [~] Check what Google Play asks of a new app (closed test, data safety form, NFC and contacts rules). Android's own docs treat card emulation as general purpose; no Play rule against non-payment use was found, so it stays unconfirmed until the Play Console
- [x] Prove an update end to end: old version finds the new one, downloads and installs on restart. Proven on the public releases: the 0.7.0 Linux AppImage updated itself to 0.8.0 and kept its card

## v0.2 | Alpha: design a card and share it
Status: being built
Goal: Make a card, flip it, and send it to anyone.

- [x] The updater is in the very first desktop build testers install, because a build without it can never update itself (same Reader model, update card from recon-core)
- [x] Build a card from scratch: front and back, text, colours, shapes, lines and a QR code on the card, with undo
- [x] Card holds name, phone, email, social links, website and a portfolio link
- [x] Cards float as 3D objects in dark space with one light, and flip by finger or mouse
- [x] Several cards of your own, one marked as the main card
- [x] Share a QR code of the card
- [~] Share by text, email or any installed app: the app lists the share targets and you pick. Desktop has copy link and email; Android opens the share sheet (tried on a virtual phone, not a real one)
- [x] A web page of the floating card with a Save contact button, so a person without TapDex can keep it. Online at recontowers.com/tapdex/card/; the app uses it from 0.8.0
- [x] A plain contact file (vCard) plus the card link, sent together: the phone sends both at once, and the contact file carries the link
- [x] Looks from recon-theme, properly dressing the app's own screens (themes and looks picked in Preferences)
- [~] Android app and desktop app from the same build. Both are built from the same screens; the Android test APK passes on a virtual phone and still has to be tried on a real one

## v0.3 | Alpha: the card wallet
Status: being built
Goal: Keep other people's cards and find them again.

- [~] Photograph a card with the camera, or open a picture of one. Built; opening a picture is tested, a real camera is not yet
- [x] Ask "is there a back to this card?" and photograph it if so; otherwise keep it as is
- [x] Front and back kept together, shown as a card you can flip
- [x] Details read off the card (name, number, email) and stored as data you can fix. Tested on stand-in cards; 20 real cards still to try (owner)
- [x] Gallery view of all cards
- [x] Search box that finds people and companies
- [~] Offer to save to the phone's contacts, with the person's photo from the card, else the company logo. Opens the new-contact screen on a virtual phone; not tried on a real one
- [x] Cards stay on your own device

## v0.4 | Beta: NFC tap
Status: being built
Goal: Phone to phone sharing with a tap.

- [~] Tap to share on Android, only after you ask for it and only while NFC is on. Built; needs two real phones
- [~] If NFC is off, explain and take you to the NFC setting. Built; needs a real phone
- [~] Receive a tap: a card opens in TapDex, or on the web page if TapDex is not installed. The app side passes on a virtual phone; needs real phones and the card web page
- [x] Offer to put a received card in the wallet
- [x] QR code always offered as the fallback
- [x] Plain explanation of what is shared before any tap

## v0.5 | Beta: photo to card, background remover, finishes
Status: being built
Goal: Turn a real card into a good-looking digital one.

- [~] Scan or photograph your own card and turn it into an editable digital card. Built; not yet tried with a real card
- [x] Import images
- [x] Built-in background remover, works with no other app installed. Works on desktop and a virtual phone; quality on real portraits still to judge
- [ ] Hand a picture to RT Photos for more work, only if RT Photos is installed; otherwise suggest it, never require it
- [x] Finishes: metallic, crystal, matte, glass, built on recon-theme
- [x] Ready-made themes
- [x] Remove hidden details (place, camera) from imported pictures. Every picture is redrawn when it is added, which drops them

## v0.6 | Beta: sync between phone and desktop
Status: being built
Goal: Your cards on every device, held by nobody but you.

- [~] Sync through Google Drive or Dropbox, your own account, no TapDex server. One locked file in your Drive or Dropbox folder; tested between two copies of the app, not yet with a real Drive or Dropbox
- [x] Sign in to the cloud once; you choose which folder is used. No sign-in is needed: you pick where the file lives
- [x] Both phone and desktop edit; clashes are shown, never silently overwritten
- [x] Turn sync off and keep everything on the device
- [x] Encrypt cards before they leave the device

## v0.7 | Beta: find cards again, and a profile page
Status: being built
Goal: Organise the wallet and show yourself well.

- [x] Groups you create
- [x] Tags
- [x] Notes on each card, such as where you met
- [x] Search across names, companies, tags and notes
- [x] A themed profile page like Linktree, with your QR code. The card web page does this, online at recontowers.com/tapdex/card/
- [x] Short video on a card. As a link to your video
- [x] Portfolio on a card. As a link

## v0.8 | Beta: iPhone
Status: being built
Goal: The same app on iPhone, written so it is ready to test the day the Apple account exists.

- [~] Keep the shared screens free of Android-only assumptions from v0.2 on
- [~] iPhone app from the same screens. The project and its native parts are written (rt-tapdex#20); a build machine builds it for a simulator. A real iPhone needs the Apple Developer account
- [ ] Share by QR code, share sheet and link; receive a card from an Android tap by reading it
- [ ] Camera scan, wallet, search and save to contacts on iPhone
- [ ] Sync through Google Drive or Dropbox on iPhone too
- [ ] Test on real iPhones, then TestFlight with other testers

## v1.0 | First release
Status: being built
Goal: Something to put on the store and the website.

- [ ] Google Play release, after the required closed test
- [x] Downloads from the website for Windows, macOS, Linux (AppImage, .deb and a Fedora .rpm) and an Android file. 0.9.0 published 2026-12-23; unsigned on Windows and Mac
- [~] Supported Windows is 10 22H2 (build 19045) or later, no server editions; the installer checks it with the shared check (owner rule, 2026-12-22; needed before the first desktop release). Added from recon-core v0.8.0; the portable file turns an older Windows away, the installer has not been run
- [x] Nothing to install by hand (owner rule, 2026-12-22): a native Fedora build, and an AppImage that starts without libfuse2; tried on clean systems, Fedora included. AppImage and .rpm both open on a clean Fedora 45 virtual machine
- [~] Auto-update exactly like RT Markdown Reader (owner rule, 2026-12-19): checks on start and every 6 hours, downloads in the background, and installs on restart. Linux AppImage proven from 0.7.0 to 0.8.0; the Windows installed app not yet tried
- [x] The standard Recon update card at the bottom, with Later, taken from recon-core by tag (never copied); Mac, Linux .deb and Fedora .rpm get "Open the download page"
- [~] Android: the Play build updates through Google Play; the website file shows the same card with "Open the download page" (an Android app cannot replace itself without Play)
- [~] Updates tested the Reader's way: restart test, e2e test of the card, and a real old-to-new upgrade on each system before 1.0. Done on Linux (AppImage) and Android (virtual phone); Windows and Mac still to do
- [ ] Closing never loses work (owner rule, 2026-12-23): closing the window or app saves everything open; never-saved work asks where, and nothing closes until it is saved or you go back. A failed save keeps the app open and says why. Goes into the next build, using the shared part when recon-core has it
- [ ] Forms and dialogs (owner rule, 2026-12-23): when something was typed or changed, both Esc and Cancel ask before throwing it away (keep editing, or throw away); unchanged forms just close. Next build
- [ ] The shared "link all apps" question on first start
- [x] Help, keyboard shortcuts, screen-reader labels, large-text support
- [x] Privacy page that says plainly what leaves the device, which is nothing unless you share it. In the app and at recontowers.com/tapdex/privacy/
- [x] Third-party notices for every library, font and picture
- [ ] Test with the owner's phone, a tester's Mac and a second Android phone

## v1.1 | Company lookup
Status: planned
Goal: Know more about the company on a card, when you ask.

- [x] Optional "look up this company", off until you turn it on. In 0.9.0 on computers and Android
- [x] Sends only the company name, shows what it sends first. In 0.9.0
- [x] Source with a licence we can use, shown with its credit. Wikidata (public domain, CC0). In 0.9.0

## v1.2 | Sync on your own network
Status: planned
Goal: Sync with no cloud account at all. Built on the shared recon-sync part.

- [ ] Phone and desktop sync by themselves when connected by cable or Bluetooth
- [ ] Phone and desktop find each other on the same Wi-Fi and swap cards
- [ ] Shows a pairing code on both screens before anything moves

## v1.3 | Sync with your own server
Status: planned
Goal: For the owner's server once it is moved and set up.

- [ ] Sync with a server you run yourself
- [ ] No TapDex-run server ever holds anyone's cards

## v1.4 | More stores
Status: planned
Goal: Offer TapDex where Mac and Windows people look for apps.

- [ ] Apple App Store for iPhone
- [ ] Mac App Store, tested on real Macs
- [ ] Microsoft Store, tested the same way
- [ ] Each store's own rules read and met before submitting

## Later ideas

- [?] Swap cards both ways with one double tap
- [?] Event mode: collect cards at a conference, tag them all at once
- [?] Export the wallet to CSV or a contacts file
- [?] Cards that show a different face to different people
- [?] Team cards that share one look
- [?] Print-ready card file for a print shop
- [?] Wallet widget on the phone home screen

## Not planned

- A TapDex server that stores people's cards or contacts
- Adverts, trackers or selling any data
- Any library or font under GPL, AGPL, a non-commercial licence, no licence, or a patent-encumbered codec, unless the owner decides otherwise
- Bank cards or payments: TapDex is business cards only
- Occult, alchemy or eye symbols in the app's own art

## How a card travels

| Way | Phone to phone | Receiver has TapDex | Receiver has no TapDex |
|---|---|---|---|
| NFC tap (Android) | Yes, v0.4 | Opens in the app | Opens the card web page |
| QR code | Yes, v0.2 | Opens in the app | Opens the card web page |
| Text, email, any app | Yes, v0.2 | Opens in the app | Web page link and a contact file |
| Contact file (vCard) | Yes, v0.2 | Imports it | Saves straight to contacts |

## Changes to this roadmap

- 2026-12-18 First draft from the owner's voice call. Nothing built, no repository yet.
- 2026-12-18 Owner confirmed recon-theme is used for the app's screens and as the base for finishes and card themes.
- 2026-12-18 Owner's answers: all picks accepted. Changes: iPhone is now planned and developed (v0.8, v1.4), tested live once the Apple account exists; the name changes if a real trademark or product conflict turns up.
- 2026-12-19 Owner rule from the hub: every app auto-updates exactly like RT Markdown Reader. Added as a day-one 1.0 item (and the updater goes into the first alpha build). Android updates through Google Play; the website file shows the update card with a download link.
- 2026-12-22 Owner said go. Private repo neogentrics/rt-tapdex created; step zero started on the devbox. Results so far in docs/step-zero-results.md.
- 2026-12-22 Desktop alpha built on the devbox (v0.2.0-alpha.1): card designer, 3D card, share by QR, link, contact file and card file, the shared-card web page, updater and update card from recon-core, looks from recon-theme. 29 unit tests and two window tests pass. Android shell not started; owner tests Android after the desktop version works.
- 2026-12-22 Owner answered open question 8: installers and update files go in a public releases-only repo, neogentrics/rt-tapdex-releases (created, README only). The private code repo stays private.
- 2026-12-22 Android shell built from the same screens (Capacitor): phone storage, share sheet, card file import, narrow layout, update card for the website APK. Debug APK built; not yet run on a phone or emulator.
- 2026-12-22 Owner rule from the hub: a native Fedora build (.rpm) and no build that needs anything installed by hand (AppImage without libfuse2). Build settings changed; no Linux package built or tried yet.
- 2026-12-22 First Windows files built (installer and portable, unsigned; the portable one opens on Windows). Android APK run on a virtual phone (Android 15): cards are saved and survive a restart, the share sheet opens, Back works. No real phone yet.
- 2026-12-22 Owner rule from the hub: new packaging rules apply from the first desktop release. Supported Windows is 10 22H2 or later, no server editions, checked by the installer. Waiting for the shared installer check; the test builds made so far do not have it.
- 2026-12-22 0.7.0-beta.1: wallet, NFC tap, pictures and background remover, sync, profile page, help, privacy and licences built. Tested in window tests, on a virtual Android phone and on a clean Fedora machine; not on real phones or a real Mac by a person. Nothing published. "Link all" waits: TapDex does not yet speak App Link and the other apps do not yet list it.
- 2026-12-23 Owner rule from the hub: closing a tab or the app auto-saves; never-saved work asks where. Added as a 1.0 item for the next build.
- 2026-12-23 Owner ruling from the hub: Esc and Cancel ask before throwing away typed changes. Added as a 1.0 item for the next build.
- 2026-12-23 Owner rulings from the hub: make the app usable on PC and Android alike before any sync work (the only difference allowed is NFC). Later sync (Wi-Fi, and automatic over Bluetooth or cable) comes from the shared recon-sync part, not TapDex's own code. Drive or Dropbox file sync stays.
- 2026-12-23 0.7.0-beta.2: a second card can be made again, selected tab readable, Theme button, forms ask before losing typing, closing saves, QR codes carry the contact, wallet scans QR codes and opens contact files, call and email from a card, copy a card, help pages. In a pull request (neogentrics/rt-tapdex#10), not released. Tried on a build machine and a virtual Android phone only.
- 2026-12-23 Owner asked for an official installable release. 0.7.0 is prepared for Windows, macOS and Linux. It is not 1.0: the v1.0 list is not finished, and the Android app waits for its release signing key.
- 2026-12-23 Owner: publish desktop and Android. The Android release signing key was made (kept outside the repository) and 0.7.0 includes the signed app.
- 2026-12-23 Card web page and privacy page put on the website; 0.8.0 (being built) turns card links on, adds the "What's new" window, and asks before dropping a changed motion choice.
- 2026-12-23 0.8.0 released: card links, the "What's new" window, and a settings fix. Upgrades from 0.7.0 tried on Linux (AppImage) and a virtual Android phone. Not tried on a real phone.
- 2026-12-23 0.9.0 released: optional company lookup, and Android now says when it has no file screen for sync. iPhone app started (rt-tapdex#20). Not tried on a real phone.
