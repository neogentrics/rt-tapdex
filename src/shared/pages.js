'use strict';
// The words of the keyboard and privacy screens (the Help Center's topics are the files in help/). The website's privacy page is made from the same text, so the two can't drift.
const KEYS = [
  ['New card', 'Ctrl+N'], ['Open card file', 'Ctrl+O'], ['Export card file', 'Ctrl+E'], ['Preferences', 'Ctrl+,'],
  ['Details, Design, Show, Share', 'Ctrl+1 to Ctrl+4'], ['Wallet', 'Ctrl+5'], ['How to use', 'F1'],
  ['Zoom in, out, normal', 'Ctrl +, Ctrl -, Ctrl 0'], ['Full screen', 'F11'],
  ['Flip the card (Show)', 'Space or Enter'], ['Move the chosen thing (Design)', 'Arrow keys; with Shift for bigger steps'],
  ['Delete the chosen thing (Design)', 'Delete'], ['Undo, redo (Design)', 'Ctrl+Z, Ctrl+Y'], ['Stop choosing (Design)', 'Escape'],
  ['Pick and move a corner (straightening a photo)', '1 to 4, then arrow keys'],
];
const PRIVACY = [
  ['In short', 'RT TapDex has no server, no account, no adverts and no tracking. Your cards, and the cards you collect, stay on your device unless you share them or turn on sync.'],
  ['What stays on your device', 'Your cards, your wallet, pictures and notes. Reading a photographed card and removing a background both happen on your device; no picture is sent anywhere. On Android the app is left out of the phone’s automatic backup.'],
  ['When you share', 'A link or QR code carries the card’s details inside it, after the # sign. The website that opens a card link does not receive that part, and keeps nothing about the card. Anyone who has the link or the file can read the details in it. Email, messages and share sheets send it through whatever app you choose, under that app’s rules.'],
  ['Sync, if you turn it on', 'One file locked with your passphrase goes to the place you choose, such as your own Google Drive or Dropbox; that service stores a file it cannot read. Turning sync off keeps everything on the device and leaves the file where it is; delete it there if you want it gone.'],
  ['Company lookup, if you turn it on', 'When you press Look up this company and agree, TapDex sends that company’s name, and nothing else about the card, to Wikidata. Wikidata sees the request the way any website does, including your internet address. It is off until you turn it on in Preferences.'],
  ['Updates', 'The app asks GitHub whether there is a newer version. GitHub sees the request the way any website does, including your internet address. Nothing about you or your cards is sent.'],
  ['Camera, contacts and NFC', 'The camera is used only when you ask to take a picture. Save to contacts opens your contacts screen with the details filled in; TapDex does not read your contacts. NFC offers your card only while the Tap to share screen is open and the phone is unlocked.'],
  ['Other people’s details', 'A card you collect holds someone else’s contact details. Keep them only as long as you need them; Delete in the wallet removes them from the device, and from your other devices at the next sync.'],
  ['Questions', 'Contact Recon Towers through recontowers.com.'],
];
module.exports = { KEYS, PRIVACY };
