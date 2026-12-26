// Reads a straightened card picture, on this device: once as it is, and, when any line was doubtful, once more cleaned up.
import { inkOnPaper, better } from '../shared/clean.js';

const jpeg = (canvas) => canvas.toDataURL('image/jpeg', 0.92);

/** The card bigger (small writing reads badly) and as black ink on white paper. */
export function cleaned(card, long = 2000) {
  const k = Math.min(2.5, Math.max(long < 2000 ? 0.1 : 1, long / Math.max(card.width, card.height)));
  const c = document.createElement('canvas'); c.width = Math.round(card.width * k); c.height = Math.round(card.height * k);
  const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(card, 0, 0, c.width, c.height);
  const picture = g.getImageData(0, 0, c.width, c.height);
  picture.data.set(inkOnPaper(picture.data, c.width, c.height));
  g.putImageData(picture, 0, 0);
  return c;
}

/** One line cut out of the card, 60 pixels tall, with white round it. */
export function strip(card, line) {
  const pad = (line.y1 - line.y0) * 0.15;
  const x = Math.max(0, line.x0 - pad) * card.width, y = Math.max(0, line.y0 - pad) * card.height;
  const w = Math.min(card.width - x, (line.x1 - line.x0 + 2 * pad) * card.width), h = Math.min(card.height - y, (line.y1 - line.y0 + 2 * pad) * card.height);
  const k = 60 / Math.max(1, h);
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)) + 40; c.height = 100;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(card, x, y, w, h, 20, 20, c.width - 40, 60);
  return c;
}

const placed = (lines, c) => lines.map((l) => ({ ...l, x0: l.x0 / c.width, x1: l.x1 / c.width, y0: l.y0 / c.height, y1: l.y1 / c.height, height: l.height / c.height }));

/** read(dataUrl) is the device's reader. Returns [{ text, height, confidence }] in reading order; height is a share of the card's. */
export async function readCardPicture(card, read) {
  const first = placed(await read(jpeg(card)), card);
  if (first.length >= 3 && first.every((l) => l.confidence >= 88)) return first;
  const clear = cleaned(card);
  let lines = better(first, placed(await read(jpeg(clear)), clear));
  // Still doubtful: a rough photo often reads better small, where its grain is averaged away.
  if (lines.some((l) => l.confidence < 70) || lines.length < 4) { const small = cleaned(card, 1000); lines = better(lines, placed(await read(jpeg(small)), small)); }
  // A line still doubtful is read once more by itself, at the size the reader likes best (big lettering trips it up too).
  for (const [i, line] of lines.entries()) {
    if (line.confidence >= 70) continue;
    const again = placed(await read(jpeg(strip(clear, line))), { width: 1, height: 1 });
    const best = again.sort((a, b) => b.confidence - a.confidence)[0];
    if (best && best.confidence > line.confidence + 3 && best.text.length >= line.text.length * 0.7) lines[i] = { ...line, text: best.text, confidence: best.confidence };
  }
  return lines.filter((l) => l.confidence >= 30);             // specks and patterns read as letters
}
