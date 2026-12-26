// Cleaning a card picture and putting two readings together.
const test = require("node:test");
const assert = require("node:assert/strict");
const { inkOnPaper, better } = require("../src/shared/clean");

const picture = (w, h, paint) => { const px = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) { const v = paint(x, y); px.set([v, v, v, 255], (y * w + x) * 4); } return px; };
const at = (px, w, x, y) => px[(y * w + x) * 4];

test("light writing on a dark card under uneven light comes out dark on white", () => {
  const w = 200, h = 120, letter = (x, y) => x > 60 && x < 68 && y > 40 && y < 80;
  const out = inkOnPaper(picture(w, h, (x, y) => (letter(x, y) ? 230 : 30 + Math.round(x / 4))), w, h);
  assert.ok(at(out, w, 64, 60) < 40, String(at(out, w, 64, 60)));
  assert.equal(at(out, w, 10, 10), 255);
  assert.equal(at(out, w, 190, 110), 255);
});

test("grain in the paper is not writing", () => {
  const w = 120, h = 80;
  const out = inkOnPaper(picture(w, h, (x, y) => (x > 30 && x < 36 && y > 20 && y < 60 ? 20 : 225 + ((x * 7 + y * 13) % 21) - 10)), w, h);
  assert.equal(at(out, w, 90, 40), 255);
  assert.ok(at(out, w, 33, 40) < 40);
});

test("the surer reading of a line is kept, and a sure line only one reading found is added", () => {
  const line = (text, confidence, y) => ({ text, confidence, x0: 0.1, x1: 0.6, y0: y, y1: y + 0.1 });
  const got = better([line("Ana Rey-s", 50, 0.1), line("Designer", 95, 0.3)], [line("Ana Reyes", 92, 0.1), line("Dcsigner", 40, 0.3), line("www.anareyes.com", 80, 0.5), line("~~", 20, 0.7)]);
  assert.deepEqual(got.map((l) => l.text), ["Ana Reyes", "Designer", "www.anareyes.com"]);
});
