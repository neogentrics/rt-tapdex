'use strict';
// The background remover on a computer: ONNX Runtime (MIT) running the model shipped with the app. Nothing is sent anywhere.
const fs = require('node:fs');
const path = require('node:path');
const { SIZE, toInput, toMask } = require('../shared/cutout');

function createRemover(modelPath = path.join(__dirname, '..', '..', 'assets', 'u2netp.onnx')) {
  let session = null;
  async function start() {
    const ort = require('onnxruntime-web');
    ort.env.wasm.numThreads = 1;
    ort.env.logLevel = 'error';
    return { ort, s: await ort.InferenceSession.create(fs.readFileSync(modelPath), { executionProviders: ['wasm'] }) };
  }
  return {
    /** rgba: the picture squeezed to 320 x 320. Returns a 320 x 320 mask. */
    async mask(rgba) {
      const input = toInput(rgba);
      session = session ?? start();
      let ready;
      try { ready = await session; } catch (cause) { session = null; throw new Error('The background remover could not start.', { cause }); }
      const out = await ready.s.run({ [ready.s.inputNames[0]]: new ready.ort.Tensor('float32', input, [1, 3, SIZE, SIZE]) });
      return toMask(out[ready.s.outputNames[0]].data);
    },
  };
}

module.exports = { createRemover };
