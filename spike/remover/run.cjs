const ort = require("onnxruntime-node"); const cp = require("child_process"); const fs = require("fs");
const S = 320;
function raw(file) { return cp.execFileSync("convert", [file, "-resize", S + "x" + S + "!", "-depth", "8", "rgb:-"], { maxBuffer: 1e8 }); }
(async () => {
  const t0 = Date.now(); const sess = await ort.InferenceSession.create("u2netp.onnx"); const load = Date.now() - t0;
  const buf = raw(process.argv[2]); const mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
  const data = new Float32Array(3 * S * S); let mx = 0; for (let i = 0; i < buf.length; i++) mx = Math.max(mx, buf[i]);
  for (let i = 0; i < S * S; i++) for (let c = 0; c < 3; c++) data[c * S * S + i] = (buf[i * 3 + c] / mx - mean[c]) / std[c];
  const input = new ort.Tensor("float32", data, [1, 3, S, S]); const name = sess.inputNames[0];
  const times = []; let out;
  for (let k = 0; k < 11; k++) { const a = Date.now(); out = await sess.run({ [name]: input }); times.push(Date.now() - a); }
  const m = out[sess.outputNames[0]].data; let lo = 1e9, hi = -1e9; for (const v of m) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const pix = Buffer.alloc(S * S); let fg = 0; for (let i = 0; i < S * S; i++) { const v = (m[i] - lo) / (hi - lo || 1); pix[i] = Math.round(v * 255); if (v > 0.5) fg++; }
  fs.writeFileSync(process.argv[3], pix);
  console.log(JSON.stringify({ modelLoadMs: load, firstRunMs: times[0], medianRunMs: times.slice(1).sort((a, b) => a - b)[5], foregroundShare: +(fg / (S * S)).toFixed(3) }));
})();
