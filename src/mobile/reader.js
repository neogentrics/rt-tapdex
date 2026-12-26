// Reading the text on a card, on the phone itself: the same Tesseract as on a computer, with every file inside the app.
import { createWorker } from 'tesseract.js';

let worker = null;
export async function readLines(picture) {
  if (!/^data:image\/(jpeg|png);base64,/.test(String(picture ?? '')) || picture.length > 8_000_000) throw new Error('That is not a picture of a card.');
  const at = (file) => new URL(file, document.baseURI).href;
  worker = worker ?? createWorker('eng', 1, { workerPath: at('ocr/worker.min.js'), corePath: at('ocr'), langPath: at('ocr'), workerBlobURL: false, cacheMethod: 'none', gzip: false, errorHandler: () => {} });
  let w;
  try { w = await worker; } catch { worker = null; throw new Error('The text reader could not start. Type the details in instead.'); }
  const { data } = await w.recognize(picture, {}, { blocks: true });
  return (data.blocks ?? []).flatMap((b) => b.paragraphs).flatMap((p) => p.lines).map((l) => ({ text: l.text.trim(), height: l.bbox.y1 - l.bbox.y0, confidence: l.confidence, x0: l.bbox.x0, y0: l.bbox.y0, x1: l.bbox.x1, y1: l.bbox.y1 })).filter((l) => l.text);
}
