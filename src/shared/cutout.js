'use strict';
// Cutting the background off a picture: what goes into the small model (U-2-Net "p", Apache-2.0) and what comes out of it.
// The picture is squeezed to SIZE x SIZE for the model; the mask it gives back is stretched over the full picture by the caller.
const SIZE = 320;
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];

/** rgba: SIZE*SIZE*4 bytes. Returns the model's input, [1, 3, SIZE, SIZE]. */
function toInput(rgba) {
  if (!rgba || rgba.length !== SIZE * SIZE * 4) throw new Error('That picture could not be read.');
  let max = 1; for (let i = 0; i < rgba.length; i += 4) max = Math.max(max, rgba[i], rgba[i + 1], rgba[i + 2]);
  const out = new Float32Array(3 * SIZE * SIZE);
  for (let i = 0; i < SIZE * SIZE; i++) for (let c = 0; c < 3; c++) out[c * SIZE * SIZE + i] = (rgba[i * 4 + c] / max - MEAN[c]) / STD[c];
  return out;
}

/** The model's answer as a mask, one byte per pixel: 0 background, 255 keep. */
function toMask(values) {
  let lo = Infinity, hi = -Infinity; for (const v of values) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const span = hi - lo || 1;
  const mask = new Uint8Array(values.length);
  for (let i = 0; i < values.length; i++) mask[i] = Math.round(((values[i] - lo) / span) * 255);
  return mask;
}

module.exports = { SIZE, toInput, toMask };
