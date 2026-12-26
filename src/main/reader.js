'use strict';
// Reads the text on a straightened card picture, on this computer: Tesseract (Apache-2.0) with its English data shipped in the app.
// Nothing is sent anywhere. Started the first time it is needed.
const path = require('node:path');

function createReader() {
  let worker = null;
  async function start() {
    const { createWorker } = require('tesseract.js');
    const langPath = path.join(path.dirname(require.resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int');
    return createWorker('eng', 1, { langPath, cacheMethod: 'none', gzip: true, errorHandler: () => {} });
  }
  return {
    /** picture: a JPEG or PNG data URL. Returns [{ text, height }] in reading order. */
    async lines(picture) {
      const m = /^data:image\/(?:jpeg|png);base64,([A-Za-z0-9+/]+=*)$/.exec(String(picture ?? ''));
      if (!m || picture.length > 8_000_000) throw new Error('That is not a picture of a card.');
      worker = worker ?? start();
      let w;
      try { w = await worker; } catch (e) { worker = null; throw new Error('The text reader could not start. Type the details in instead.'); }
      const { data } = await w.recognize(Buffer.from(m[1], 'base64'), {}, { blocks: true });
      return (data.blocks ?? []).flatMap((b) => b.paragraphs).flatMap((p) => p.lines).map((l) => ({ text: l.text.trim(), height: l.bbox.y1 - l.bbox.y0, confidence: l.confidence, x0: l.bbox.x0, y0: l.bbox.y0, x1: l.bbox.x1, y1: l.bbox.y1 })).filter((l) => l.text);
    },
    async stop() { if (worker) { try { (await worker).terminate(); } catch { /* gone */ } worker = null; } },
  };
}

module.exports = { createReader };
