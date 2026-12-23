'use strict';
// Finding a card in a photo and straightening it. Plain arithmetic on pixels, the same on every system, no libraries.

/** Solves the 3x3 matrix that maps the unit points `from` onto `to` (four [x, y] pairs each). */
function homography(from, to) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i], [u, v] = to[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  for (let c = 0; c < 8; c++) {
    let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-12) return null;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let r = 0; r < 8; r++) { if (r === c) continue; const f = A[r][c] / A[c][c]; for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; }
  }
  return [...b.map((v, i) => v / A[i][i]), 1];
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** The size the straightened card should come out, from its corners (top-left, top-right, bottom-right, bottom-left). */
function outputSize([tl, tr, br, bl], maxWidth = 1400) {
  let w = Math.max(dist(tl, tr), dist(bl, br)), h = Math.max(dist(tl, bl), dist(tr, br));
  const k = Math.min(1, maxWidth / Math.max(w, h));
  return [Math.max(2, Math.round(w * k)), Math.max(2, Math.round(h * k))];
}

/** src: RGBA pixels of width sw and height sh. Returns RGBA of the card inside `corners`, straightened. */
function warp(src, sw, sh, corners, width, height) {
  const H = homography([[0, 0], [width - 1, 0], [width - 1, height - 1], [0, height - 1]], corners);
  if (!H) throw new Error('Those corners do not make a card.');
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const d = H[6] * x + H[7] * y + 1;
    const u = Math.min(sw - 1.001, Math.max(0, (H[0] * x + H[1] * y + H[2]) / d)), v = Math.min(sh - 1.001, Math.max(0, (H[3] * x + H[4] * y + H[5]) / d));
    const u0 = u | 0, v0 = v | 0, fu = u - u0, fv = v - v0, i = (v0 * sw + u0) * 4, o = (y * width + x) * 4;
    for (let c = 0; c < 3; c++) out[o + c] = (src[i + c] * (1 - fu) + src[i + 4 + c] * fu) * (1 - fv) + (src[i + sw * 4 + c] * (1 - fu) + src[i + sw * 4 + 4 + c] * fu) * fv;
    out[o + 3] = 255;
  }
  return out;
}

/**
 * Looks for the four straight edges of a card. Works best on a small picture (about 400 wide). Returns corners
 * (top-left, top-right, bottom-right, bottom-left) or null when it isn't sure; the person then drags them.
 */
function findCorners(rgba, w, h) {
  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) gray[i] = 0.3 * rgba[i * 4] + 0.59 * rgba[i * 4 + 1] + 0.11 * rgba[i * 4 + 2];
  const blur = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += gray[(y + j) * w + x + i]; blur[y * w + x] = s / 9; }
  const mag = new Float32Array(w * h), ang = new Float32Array(w * h);
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const p = y * w + x;
    const gx = blur[p - w + 1] + 2 * blur[p + 1] + blur[p + w + 1] - blur[p - w - 1] - 2 * blur[p - 1] - blur[p + w - 1];
    const gy = blur[p + w - 1] + 2 * blur[p + w] + blur[p + w + 1] - blur[p - w - 1] - 2 * blur[p - w] - blur[p - w + 1];
    mag[p] = Math.hypot(gx, gy); ang[p] = Math.atan2(gy, gx);
  }
  const sorted = Array.from(mag).sort((a, b) => a - b);
  const threshold = Math.max(24, sorted[Math.floor(sorted.length * 0.9)]);
  // Hough: each edge pixel votes for lines close to its own direction.
  const THETAS = 180, diag = Math.ceil(Math.hypot(w, h)), R = diag * 2 + 1;
  const acc = new Uint32Array(THETAS * R);
  const cos = Array.from({ length: THETAS }, (_, t) => Math.cos((t * Math.PI) / THETAS)), sin = Array.from({ length: THETAS }, (_, t) => Math.sin((t * Math.PI) / THETAS));
  const edge = new Uint8Array(w * h);
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const p = y * w + x; if (mag[p] < threshold) continue;
    edge[p] = 1;
    let t0 = Math.round((ang[p] / Math.PI) * THETAS); t0 = ((t0 % THETAS) + THETAS) % THETAS;
    for (let k = -4; k <= 4; k++) { const t = (t0 + k + THETAS) % THETAS; acc[t * R + Math.round(x * cos[t] + y * sin[t]) + diag] += 1; }
  }
  const peaks = [];
  const minVotes = Math.min(w, h) * 0.18;
  const all = []; for (let i = 0; i < acc.length; i++) if (acc[i] >= minVotes) all.push(i);
  all.sort((a, b) => acc[b] - acc[a]);
  for (const i of all) {
    const t = (i / R) | 0, r = (i % R) - diag;
    const near = peaks.some((q) => { let dt = Math.abs(q.t - t), rr = r; if (dt > THETAS / 2) { dt = THETAS - dt; rr = -r; } return dt < 10 && Math.abs(q.r - rr) < Math.min(w, h) * 0.015; });
    if (!near) peaks.push({ t, r, v: acc[i] });
    if (peaks.length >= 22) break;
  }
  const cross = (a, b) => { const det = cos[a.t] * sin[b.t] - sin[a.t] * cos[b.t]; if (Math.abs(det) < 0.35) return null; return [(a.r * sin[b.t] - b.r * sin[a.t]) / det, (cos[a.t] * b.r - cos[b.t] * a.r) / det]; };
  const support = (a, b) => {                                // how much of a side really has an edge under it
    const n = Math.max(20, Math.round(dist(a, b) / 2)); let hit = 0;
    for (let i = 1; i < n; i++) {
      const x = Math.round(a[0] + ((b[0] - a[0]) * i) / n), y = Math.round(a[1] + ((b[1] - a[1]) * i) / n);
      let found = false; for (let j = -1; j <= 1 && !found; j++) for (let k = -1; k <= 1 && !found; k++) { const xx = x + k, yy = y + j; if (xx >= 0 && yy >= 0 && xx < w && yy < h && edge[yy * w + xx]) found = true; }
      if (found) hit++;
    }
    return hit / (n - 1);
  };
  let best = null;
  for (let a = 0; a < peaks.length; a++) for (let b = a + 1; b < peaks.length; b++) for (let c = 0; c < peaks.length; c++) for (let d = c + 1; d < peaks.length; d++) {
    if (c === a || c === b || d === a || d === b) continue;
    // a and b are one pair of opposite sides, c and d the other
    const q = [cross(peaks[a], peaks[c]), cross(peaks[a], peaks[d]), cross(peaks[b], peaks[d]), cross(peaks[b], peaks[c])];
    if (q.some((p) => !p || p[0] < -4 || p[1] < -4 || p[0] > w + 4 || p[1] > h + 4)) continue;
    let area = 0, sign = 0, convex = true;
    for (let i = 0; i < 4; i++) {
      const p = q[i], n = q[(i + 1) % 4], m = q[(i + 2) % 4];
      area += p[0] * n[1] - n[0] * p[1];
      const z = Math.sign((n[0] - p[0]) * (m[1] - n[1]) - (n[1] - p[1]) * (m[0] - n[0]));
      if (!z || (sign && z !== sign)) convex = false; sign = z;
    }
    area = Math.abs(area) / 2;
    if (!convex || area < w * h * 0.12) continue;
    const s = [support(q[0], q[1]), support(q[1], q[2]), support(q[2], q[3]), support(q[3], q[0])];
    if (Math.min(...s) < 0.5) continue;
    const sides = q.map((p, i) => dist(p, q[(i + 1) % 4]));
    const ratio = Math.max(sides[0] + sides[2], sides[1] + sides[3]) / Math.min(sides[0] + sides[2], sides[1] + sides[3]);
    if (ratio > 2.6) continue;
    const score = (s[0] + s[1] + s[2] + s[3]) ** 8 * area;
    if (!best || score > best.score) best = { q, score };
  }
  return best ? order(best.q.map(([x, y]) => [Math.min(w - 1, Math.max(0, x)), Math.min(h - 1, Math.max(0, y))])) : null;
}

/** Top-left, top-right, bottom-right, bottom-left, with the long edge across. */
function order(points) {
  const cx = points.reduce((s, p) => s + p[0], 0) / 4, cy = points.reduce((s, p) => s + p[1], 0) / 4;
  const ring = [...points].sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
  let start = 0; for (let i = 1; i < 4; i++) if (ring[i][0] + ring[i][1] < ring[start][0] + ring[start][1]) start = i;
  return [0, 1, 2, 3].map((i) => ring[(start + i) % 4]);
}

module.exports = { homography, warp, findCorners, outputSize, order };
