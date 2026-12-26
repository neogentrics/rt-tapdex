'use strict';
// Making a card picture easier to read, and putting two readings of it together. Plain numbers in, plain numbers out.

/** The average of the square of side 2r+1 round each point (by running sums, so the size of the square costs nothing). */
function blur(grey, w, h, r) {
  const sum = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y += 1) { let row = 0; for (let x = 0; x < w; x += 1) { row += grey[y * w + x]; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row; } }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x += 1) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      out[y * w + x] = (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
    }
  }
  return out;
}

/**
 * rgba pixels as black ink on white paper: grey, the shade of the paper taken out (shadows, gradients), light writing on a dark card
 * turned dark on light, and the contrast spread over the whole range. Returns new rgba pixels of the same size.
 */
function inkOnPaper(rgba, w, h) {
  const grey = new Float32Array(w * h);
  for (let i = 0; i < w * h; i += 1) grey[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
  const paper = blur(grey, w, h, Math.max(8, Math.round(Math.min(w, h) / 12)));
  // Writing stands out from its surroundings far more than the paper beside it does: whichever side holds the big differences is
  // the writing, so light writing on a dark card is told from dark on light.
  let lighter = 0, darker = 0;
  for (let i = 0; i < w * h; i += 1) { const d = grey[i] - paper[i]; if (d > 30) lighter += d * d; else if (d < -30) darker += d * d; }
  const turn = lighter > darker ? -1 : 1;
  const flat = new Float32Array(w * h);
  const count = new Uint32Array(511);
  for (let i = 0; i < w * h; i += 1) { flat[i] = Math.max(-255, Math.min(0, (grey[i] - paper[i]) * turn)); count[Math.round(flat[i]) + 255] += 1; }
  let seen = 0, low = -255;
  while (low < -30 && seen + count[low + 255] < w * h * 0.01) { seen += count[low + 255]; low += 1; }
  const out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i += 1) {
    const d = flat[i] > -24 ? 0 : flat[i];                                 // faint grain and texture of the paper is paper
    const v = 255 + (d / -Math.min(low, -30)) * 255;
    out[i * 4] = v; out[i * 4 + 1] = v; out[i * 4 + 2] = v; out[i * 4 + 3] = 255;
  }
  return out;
}

const share = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0)) / Math.max(1e-9, Math.min(a1 - a0, b1 - b0));
const same = (a, b) => share(a.y0, a.y1, b.y0, b.y1) > 0.5 && share(a.x0, a.x1, b.x0, b.x1) > 0.3;

/**
 * Two readings of one card. Each line has its place as fractions of the picture ({ x0, y0, x1, y1 }) and how sure the reader was
 * (0 to 100). Where both read the same line, the surer reading is kept; a line only the second found is added if it is fairly sure.
 */
function better(first, second) {
  const out = first.map((a) => {
    const match = second.filter((b) => same(a, b)).sort((x, y) => y.confidence - x.confidence)[0];
    return match && match.confidence > a.confidence + 3 ? match : a;
  });
  for (const b of second) if (b.confidence >= 55 && !first.some((a) => same(a, b)) && !out.some((a) => same(a, b))) out.push(b);
  return out.filter((l, i) => out.indexOf(l) === i).sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
}

module.exports = { inkOnPaper, better };
