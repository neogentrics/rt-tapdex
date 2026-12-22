# Prompt for Gemini (Antigravity): the app icon for RT TapDex

Paste everything below the line. Docs only: no code, no build.

---

You are drawing the **app icon** for a new app, RT TapDex. **Do not change any app code, do not create or push to any repository.** Put all your work in one new folder: `E:\Github Projects\icon-proposals\rt-tapdex`. I will look at it and choose before anything is used.

## The app

RT TapDex is a digital business card app for Android, iPhone, Windows, macOS and Linux. You design your own cards, which float as 3D objects and flip to show a back, and you keep a wallet of cards other people give you. You share a card by tapping two phones together (NFC), by QR code, or by sending a link. It is one of the Recon Towers apps (RT Markdown Reader, RT Press, Recon Photos and others).

## What the icon must say, with no text

1. **A business card**: a small landscape rectangle, about 7 to 4 (a real card is 3.5 by 2 inches).
2. **Tap to share**: a hint of a short wireless wave or a touch, leaving the card.

No letters, no words, no "TapDex" written on it. A person should guess "business card that shares by tap" in a second.

## Match the existing icons

Look at `E:\Github Projects\ReconPhotos\build\icon.svg` and `E:\Github Projects\ReconCalculator\build\icon.svg`, and the options sheet in `E:\Github Projects\ReconPhotos\docs\brand\icon-options\`. They share one style, and TapDex must sit beside them:

- `viewBox="0 0 512 512"`, a rounded square `x=16 y=16 width=480 height=480 rx=112`.
- Dusk or night. Background is a deep navy and purple gradient (about `#3b2d78` to `#1d1840` to `#0b1230`).
- **One light source.** One warm gold glow (about `#ffe08a` to `#f59e0b`) lights the subject. Everything else stays in shadow.
- Subject in gold and soft white, dark navy inside, a soft drop shadow under it.
- Simple, bold shapes. No tiny detail.

## Hard rules

- **No eyes, no pentagrams, no occult or alchemy symbols.** That includes a circle with a dot inside, concentric circles with a centre dot, an all-seeing look, triangles with a circle, and moon-and-star marks. For the tap wave, use two or three open arcs (curved lines that do not close into a circle), not rings around a dot.
- No people, no faces, no hands.
- Do not copy any other product's icon, including the NFC logo, Apple's NameDrop, Rolodex or any business-card app. Draw your own.
- No text of any kind.
- Do not use anything that looks like a bank or payment card: no chip, no magnetic stripe, no card number lines. This is a business card.
- SVG only, plain shapes and gradients. No embedded raster images, no external fonts.

## It must read small

Test every option at 48 px, 32 px and 16 px. At 16 px the card shape and the wave must still be clear. If a detail disappears at 32 px, remove it. Keep the main shape inside the middle 80 percent of the square, because Android crops icons to circles and rounded shapes.

Also give me an **Android adaptive icon pair** for the best option: a foreground file with the card and wave on a transparent background, kept inside the middle 66 percent of the canvas, and a separate background file with only the dusk gradient. The foreground alone must still read when Android masks it to a circle.

## Give me four options

Draw four different ideas, `a` to `d`, each one SVG:

- **a**: one card standing slightly tilted in gold light, with two open arcs leaving its upper corner.
- **b**: two cards, one in front of the other and offset, the front one catching the light, with a small arc between them to show passing.
- **c**: one card flipping, drawn edge-on at an angle so you can see both a front and a back face, with one arc beside it.
- **d**: a card with a rounded corner lifted like a tag, and a short wave coming off the lifted corner. Your own idea instead of d is welcome if it is clearer.

Save them as `rt-tapdex-icon-a.svg` to `rt-tapdex-icon-d.svg`.

## What to show me

`E:\Github Projects\icon-proposals\rt-tapdex\sheet.html`, opened by double-click, no internet needed:

- all four options side by side at 256, 128, 48, 32 and 16 px;
- each beside the Recon Photos and Recon Calculator icons so I can see they belong together;
- each on a light background and on a dark background;
- each shown inside a circle crop and a rounded-square crop, as Android will show it.

Say which option you prefer and why in two sentences. If an option could be read two ways, say so.

## After I choose (not now)

I will tell you the store's required size and format. Expect something like a 512 by 512 PNG for Google Play, plus the desktop and iPhone sizes made from the same SVG. Do not make those until I say.
