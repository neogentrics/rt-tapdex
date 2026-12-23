# Note for the hub: what RT TapDex planning needs (2026-12-18)

Plan and roadmap are written: `E:\Github Projects\rt-tapdex-plan\` (a plain folder, not a repo). Nothing built, no repo, no VM brief sent.

Needs, only when the owner says go:
1. **Repo.** Private `neogentrics/rt-tapdex` with the standard CONTRIBUTING, CODE_OF_CONDUCT and SECURITY files. I do not create it.
2. **VM brief for step zero (v0.1).** I write it when he says go. It needs real phones for NFC, which devbox cannot do: the owner and a tester test. Devbox already has the Android SDK; no emulator.
3. **recon-core.** Link-all-apps, update card, metadata scrubber (for imported photos): which of these exist at which tag? I will take the latest tags, not copy.
4. **recon-theme.** Latest tag at build time; the app's own screens must be dressed (the "start screen stays flat" pattern). Tell me the current tag.
5. **Website.** Where the card web page lives (path on the owner's site, who deploys) and the Play/download links. Pointer to the library 3D book-cover code to reuse the look, if it is reusable.
6. **Play Console.** Account owner decision (open question 3); start the closed-test clock early.
7. **Link-all-apps.** TapDex must write its `installed/<id>.json` like the other apps.
8. **Roadmap page.** I publish a private artifact; the hub or owner can link it from the suite page.

Not asking for: a server, or any shared storage of cards.
9. **Updates.** Open question 8: where installers and update files are published (public releases-only repo or website folder), because the code repo is private. Also: the recon-core tag that has `update-notice/`, and the Reader's `core-sync` script to copy the pattern.
