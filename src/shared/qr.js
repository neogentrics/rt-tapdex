'use strict';
// A QR code from text. Always at least error-correction level M, so a card photographed at an angle still scans. Throws 'too-long' when the
// text doesn't fit the biggest code, so the window can say so instead of drawing something nobody can scan.
const qrcode = require('qrcode-generator');
qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];   // names with accents must read back as they were typed

/** Returns the grid: { size, dark(row, col) -> boolean }. */
function qrMatrix(text, level = 'M') {
  const qr = qrcode(0, level);
  try { qr.addData(String(text), 'Byte'); qr.make(); } catch { throw new Error('too-long'); }
  const size = qr.getModuleCount();
  return { size, dark: (r, c) => qr.isDark(r, c) };
}

/** An SVG string of the code, with the quiet border the scanners need. */
function qrSvg(text, { dark = '#000000', light = '#ffffff', border = 4, level = 'M' } = {}) {
  const m = qrMatrix(text, level); const n = m.size + border * 2; let d = '';
  for (let r = 0; r < m.size; r++) for (let c = 0; c < m.size; c++) if (m.dark(r, c)) d += `M${c + border},${r + border}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="${n}" height="${n}" fill="${light}"/><path d="${d}" fill="${dark}"/></svg>`;
}

module.exports = { qrMatrix, qrSvg };
