# Nearby sync (switched off)

Sync between a person's own devices over the home network, from the shared module `recon-sync` (copied into `recon-sync/`
at the tag in `recon-sync.lock`; never edit the copies). The files beside this one are TapDex's part: its cards and wallet
as records, and where the module's screen goes.

**It is off, and no released build contains it.** It stays that way until someone other than its author has reviewed its
security, it has been tried between two real devices, and the owner has approved it.

- Computer: `src/nearby/` is not in the installer's file list, and `main.js` loads it only when the app is not packaged
  **and** `TAPDEX_NEARBY_SYNC=1` is set.
- Screens: built in only when `TAPDEX_NEARBY_SYNC=1` is set while running `npm run build:renderer`.
- Android: the plugin and its permission are under `android/app/src/debug/`, so a release APK has neither.
- iPhone: the module has no iPhone half yet.

To try it on two computers (made-up cards only):

    TAPDEX_NEARBY_SYNC=1 npm start          (PowerShell: $env:TAPDEX_NEARBY_SYNC='1'; npm start)

Then Preferences, Nearby sync, Add a device, on both.

Known limits of the module (v0.5.1): everything to be changed in one sync travels as one message of at most 64 MB, so a
first sync of a large wallet of photos would fail; and "Keep both" is offered for a card changed on both sides but leaves
it as it is. A card that is new from the other device is listed without its name.
