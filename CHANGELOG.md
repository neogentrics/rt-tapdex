# Changelog

What changed in each version of RT TapDex.

## [0.11.1] - 2026-12-28

### In short
- Scanned cards are read much better in unusual lettering, including script, and on dark or unevenly lit cards.
- A detail that was hard to read is marked, with its line of the card shown beside it.

### Added
- A "Hard to read" mark under a name, job title, company, phone, email or website the reader was not sure of. It goes away when you type in the box.

### Fixed
- Script and unusual fonts, light writing on a dark card, and grainy or shadowed photos are read more accurately. A scan takes a little longer.
- A broken web address is no longer taken for the name.

## [0.11.0] - 2026-12-26

### In short
- Wallet cards can hold social media links. Scanning a paper card finds them.
- Scanned web addresses are read more reliably, and a QR code printed on the card is used to get the details right.

### Added
- Social links on wallet cards: add, change, remove and open them. Type your name on the site or paste an address, and see what will be saved.
- More sites to pick from: Threads, Bluesky, Pinterest, Snapchat, WhatsApp, Telegram, Discord, Twitch and Patreon.
- A scan puts social addresses and labelled names (such as "IG: name") in the list of links. A name with no site ("@name") is asked about.
- A QR code on a scanned card is read, and what it holds is used over the printed text.
- Social links are saved to contacts and contact files, and search finds them.

### Fixed
- A web address with a space, a comma for a dot or a broken "https://" is put right, instead of landing in the Company field.
- More web address endings are recognised, and the part after the site keeps its capital letters.
- A wallet card says when a web address will not be saved.

### Changed
- Preferences and Help open at the size the other Recon Towers apps use.
- Shared theme v0.14.1 and shared parts v0.11.2.

## [0.10.0] - 2026-12-24

### In short
- The new Recon Towers themes: 14 colour families, each with a light and a dark version, and Light, Dark or Auto (follow your device) as a choice of its own.
- The looks are drawn again: brushed steel, neon tubes, an old monitor, tin foil and more, now over the whole window.
- The Theme button is the same as in the other Recon Towers apps.
- A "Support us on Patreon" button in Preferences, under About.

### Added
- Light, Dark or Auto. Your choice of colours is kept when the light changes.
- "Support us on Patreon" (not on iPhone).

### Changed
- Shared theme v0.12.1. Nine old theme names were replaced by the family closest to them; the app says so once (for example, Dusk is now Plum).
- The Theme button opens the suite's shared colour and look picker; the Preferences button is the suite's shared one.

## [0.9.2] - 2026-12-24

### In short
- On a big window the QR code is bigger and easier to scan, and the looks for a new card sit across the screen.
- On a phone, "Open card file" is no longer pushed off the side of the screen.
- Headings and hints can be read again in the Sepia, Blue and Red themes.
- New text and QR codes on a card now land where there is room, not on top of your name or job title.

### Changed
- The Share screen's QR code grows with the window, and the screen is centred.
- "New card" uses the width of a wide window.

### Fixed
- In the Sepia, Blue and Red themes, words that sat straight on the background ("Send this card", "New card", the wallet's hints) were dark on dark.
- On a narrow (phone) screen, "Open card file…" was cut off at the right edge.
- **+ Text** in the designer put the new words on top of the job title.

## [0.9.1] - 2026-12-24

### In short
- The tick boxes in Preferences and in the card designer now sit beside their words.

### Fixed
- In Preferences, the company lookup tick box floated on a line of its own, away from the words it belongs to. The Bold box in the card designer did the same.

## [0.9.0] - 2026-12-23

### In short
- **Company lookup, if you want it.** Turn it on in Preferences and a wallet card can show what Wikidata knows about its company, such as the official website. It asks first and sends only the company’s name.

### Fixed
- On an Android phone with no file screen, setting up sync could do nothing at all. It now says why.

## [0.8.0] - 2026-12-23

### In short
- **Card links work.** The QR code and the link now open your card on a web page, so people without TapDex can see it and save your contact.
- **What’s new.** After an update the app shows what changed. It is in Help and Preferences too.

### Changed
- The QR code, Copy, Email and Tap to share use the card link now that the card web page is online. Before, they carried your contact details as text.
- Android can open card links straight in the app.

### Fixed
- Pressing Esc after changing the motion setting now asks before throwing the change away.

## [0.7.0] - 2026-12-23

The first release. Everything from the two test builds, plus the app icon.

### In short
- **Your cards.** Design them, show them in 3D, share by QR code, message or file.
- **Your wallet.** Keep other people's cards: scan, photograph, open a file or type them in.
- **Call and write.** Call, text, email or open a website straight from a card.

### Also new in this version
- The app has its own icon and start-up picture.
- Preferences and Help use the window.
- The Android app, signed, as an `.apk` download.
- The Windows installer turns away unsupported Windows before writing anything.

### Added
- Wallet: add a card by scanning its QR code (camera or screenshot), from a pasted contact, or from a contact file (.vcf).
- Wallet: Call, Text, Email and Website buttons on a card.
- Open a card file or contact file with TapDex from your files or a message; it offers to add it to the wallet.
- Make a copy of one of your cards.
- A Theme button, a Help Center with topics, and About with "Check for updates" in Preferences.
- Text size on Android too.
- Closing the window waits until everything typed is saved; forms ask before throwing typing away.

### Fixed
- New card showed no looks once a card existed, so no second card could be made.
- The selected tab's words could not be seen under some themes and looks.
- QR codes and messages no longer point at a card web page that is not online; they carry the contact details.
- Names with accents now read back correctly from QR codes.
- Preferences closes on a click outside; forms and the designer use the whole window.
- Opening a card file from the file manager did nothing.

## 0.7.0-beta.1 (test build, not released)

Card design and sharing, wallet, photo to card, background remover, tap to share, sync through one file in Drive or Dropbox,
Windows, Linux, macOS and Android.
