// Pictures put on your own card. Every picture is redrawn before it is kept, which drops the hidden details a camera adds
// (where it was taken, when, on what phone).
import { SIZE } from '../shared/cutout.js';
import { MAX } from '../shared/card.js';

const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

export function chooseFile({ camera = false } = {}) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*'; input.hidden = true;
    if (camera) input.setAttribute('capture', 'environment');
    input.addEventListener('change', () => { const f = input.files?.[0]; input.remove(); resolve(f ?? null); });
    input.addEventListener('cancel', () => { input.remove(); resolve(null); });
    document.body.append(input); input.click();
  });
}

// Unpacked by hand: the window may not "fetch" anything, not even its own pictures.
function fromDataUrl(url) {
  const [head, body] = url.split(',');
  const bytes = Uint8Array.from(atob(body), (ch) => ch.charCodeAt(0));
  return new Blob([bytes], { type: head.slice(5).split(';')[0] });
}

/** A picture file or data URL as a canvas no bigger than `max` on its long side, turned the right way up. */
export async function loadPicture(source, max = 900) {
  const blob = typeof source === 'string' ? fromDataUrl(source) : source;
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' }).catch(() => { throw new Error('That file is not a picture that can be opened.'); });
  const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const c = canvasOf(Math.max(1, Math.round(bitmap.width * k)), Math.max(1, Math.round(bitmap.height * k)));
  c.getContext('2d').drawImage(bitmap, 0, 0, c.width, c.height); bitmap.close();
  return c;
}

/** The picture as a data URL small enough to live in a card: see-through parts are kept as PNG, anything else becomes JPEG. */
export function toDataUrl(canvas) {
  const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  let clear = false; for (let i = 3; i < pixels.length; i += 4) if (pixels[i] < 250) { clear = true; break; }
  let c = canvas;
  for (let tries = 0; tries < 6; tries++) {
    const url = clear ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.88);
    if (url.length <= MAX.picture) return url;
    const smaller = canvasOf(Math.round(c.width * 0.75), Math.round(c.height * 0.75));
    smaller.getContext('2d').drawImage(c, 0, 0, smaller.width, smaller.height); c = smaller;
  }
  throw new Error('That picture is too detailed to fit on a card.');
}

/** The same picture with its background made see-through. */
export async function removeBackground(canvas) {
  const small = canvasOf(SIZE, SIZE); const sg = small.getContext('2d', { willReadFrequently: true });
  sg.fillStyle = '#fff'; sg.fillRect(0, 0, SIZE, SIZE); sg.drawImage(canvas, 0, 0, SIZE, SIZE);
  const rgba = new Uint8Array(sg.getImageData(0, 0, SIZE, SIZE).data);
  const r = await window.tapdex.cutout.mask(rgba);
  if (!r.ok) throw new Error(r.error);
  const maskData = sg.createImageData(SIZE, SIZE);
  for (let i = 0; i < SIZE * SIZE; i++) maskData.data[i * 4 + 3] = r.value[i];
  sg.putImageData(maskData, 0, 0);
  const out = canvasOf(canvas.width, canvas.height); const g = out.getContext('2d');
  g.drawImage(canvas, 0, 0);
  g.globalCompositeOperation = 'destination-in';           // keep the picture only where the mask says so
  g.imageSmoothingQuality = 'high';
  g.drawImage(small, 0, 0, canvas.width, canvas.height);
  return out;
}
