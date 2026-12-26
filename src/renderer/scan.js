// Reads a straightened card picture, on this device: once as it is, and, when any line was doubtful, once more cleaned up.
import { inkOnPaper, better } from '../shared/clean.js';

const jpeg = (canvas) => canvas.toDataURL('image/jpeg', 0.92);

/** The card bigger (small writing reads badly) and as black ink on white paper. */
function cleaned(card) {
  const k = Math.min(2.5, Math.max(1, 2000 / Math.max(card.width, card.height)));
  const c = document.createElement('canvas'); c.width = Math.round(card.width * k); c.height = Math.round(card.height * k);
  const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(card, 0, 0, c.width, c.height);
  const picture = g.getImageData(0, 0, c.width, c.height);
  picture.data.set(inkOnPaper(picture.data, c.width, c.height));
  g.putImageData(picture, 0, 0);
  return c;
}

const placed = (lines, c) => lines.map((l) => ({ ...l, x0: l.x0 / c.width, x1: l.x1 / c.width, y0: l.y0 / c.height, y1: l.y1 / c.height, height: l.height / c.height }));

/** read(dataUrl) is the device's reader. Returns [{ text, height, confidence }] in reading order; height is a share of the card's. */
export async function readCardPicture(card, read) {
  const first = placed(await read(jpeg(card)), card);
  if (first.length >= 3 && first.every((l) => l.confidence >= 88)) return first;
  const clear = cleaned(card);
  return better(first, placed(await read(jpeg(clear)), clear));
}
