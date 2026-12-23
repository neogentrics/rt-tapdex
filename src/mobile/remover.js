// The background remover on the phone: the same model and the same runtime, inside the app.
import * as ort from 'onnxruntime-web/wasm';
import { SIZE, toInput, toMask } from '../shared/cutout.js';

let session = null;
async function start() {
  ort.env.wasm.numThreads = 1;
  ort.env.logLevel = 'error';
  ort.env.wasm.wasmPaths = { wasm: new URL('ort/ort-wasm-simd-threaded.wasm', document.baseURI).href, mjs: new URL('ort/ort-wasm-simd-threaded.mjs', document.baseURI).href };
  const model = await (await fetch(new URL('ort/u2netp.onnx', document.baseURI))).arrayBuffer();
  return ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] });
}

export async function mask(rgba) {
  const input = toInput(rgba);
  session = session ?? start();
  let s;
  try { s = await session; } catch { session = null; throw new Error('The background remover could not start.'); }
  const out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, SIZE, SIZE]) });
  return toMask(out[s.outputNames[0]].data);
}
