const cp = require("child_process"), fs = require("fs");
const { createWorker } = require("tesseract.js");
function decode(file) { const dim = cp.execFileSync("identify", ["-format", "%w %h", file]).toString().split(" ").map(Number); const buf = cp.execFileSync("convert", [file, "-depth", "8", "rgba:-"], { maxBuffer: 1e9 }); return { w: dim[0], h: dim[1], buf }; }
function order(pts) { const s = pts.map(p => p.x + p.y), d = pts.map(p => p.x - p.y); return [pts[s.indexOf(Math.min(...s))], pts[d.indexOf(Math.max(...d))], pts[s.indexOf(Math.max(...s))], pts[d.indexOf(Math.min(...d))]]; }
(async () => {
  let cv = require("@techstark/opencv-js"); if (cv instanceof Promise) cv = await cv; else if (!cv.Mat) await new Promise(r => { cv.onRuntimeInitialized = r; });
  const worker = await createWorker("eng"); const rows = [];
  for (let i = 0; i < 6; i++) {
    const f = `photo${i}.jpg`; const { w, h, buf } = decode(f); const t0 = Date.now();
    const src = cv.matFromArray(h, w, cv.CV_8UC4, new Uint8Array(buf)); const gray = new cv.Mat(); cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY); cv.GaussianBlur(gray, gray, new cv.Size(5, 5), 0);
    const edges = new cv.Mat(); cv.Canny(gray, edges, 40, 120); cv.dilate(edges, edges, cv.Mat.ones(3, 3, cv.CV_8U));
    const cs = new cv.MatVector(), hi = new cv.Mat(); cv.findContours(edges, cs, hi, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
    let best = null, bestA = 0;
    for (let k = 0; k < cs.size(); k++) { const c = cs.get(k), a = cv.contourArea(c); const ap = new cv.Mat(); cv.approxPolyDP(c, ap, 0.02 * cv.arcLength(c, true), true); if (ap.rows === 4 && cv.isContourConvex(ap) && a > bestA && a > w * h * 0.1) { bestA = a; best = ap; } }
    if (!best) { rows.push({ card: i, found: false }); continue; }
    const q = order([0, 1, 2, 3].map(j => ({ x: best.data32S[j * 2], y: best.data32S[j * 2 + 1] })));
    const W = 1050, H = 600; const from = cv.matFromArray(4, 1, cv.CV_32FC2, q.flatMap(p => [p.x, p.y])), to = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, W, 0, W, H, 0, H]);
    const M = cv.getPerspectiveTransform(from, to), out = new cv.Mat(); cv.warpPerspective(src, out, M, new cv.Size(W, H));
    const ms = Date.now() - t0; fs.writeFileSync(`flat${i}.rgba`, Buffer.from(out.data)); cp.execFileSync("convert", ["-size", `${W}x${H}`, "-depth", "8", `rgba:flat${i}.rgba`, `flat${i}.png`]); fs.unlinkSync(`flat${i}.rgba`);
    const { data } = await worker.recognize(`flat${i}.png`); const truth = fs.readFileSync(`truth${i}.txt`, "utf8").trim().split("|");
    const norm = s => s.toLowerCase().replace(/\s+/g, " "); const got = norm(data.text); const hit = truth.map(t => got.includes(norm(t)));
    rows.push({ card: i, found: true, edgeMs: ms, fieldsRead: hit.filter(Boolean).length + "/4", missed: truth.filter((t, k) => !hit[k]) });
    [src, gray, edges, hi, from, to, M, out].forEach(m => m.delete());
  }
  await worker.terminate(); console.log(JSON.stringify(rows, null, 1));
})();
