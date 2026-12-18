// Copies the OCR reader (Tesseract) and its French model into public/ocr, so that the app
// serves them itself instead of loading code from a CDN. Runs before `dev` and `build`.
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const root = (name) => dirname(require.resolve(`${name}/package.json`));
const target = join(dirname(new URL(import.meta.url).pathname), '..', 'public', 'ocr');

const files = [
  [join(root('tesseract.js'), 'dist', 'worker.min.js'), 'worker.min.js'],
  // The app reads with the LSTM engine only: the other cores are never asked for.
  [join(root('tesseract.js-core'), 'tesseract-core-simd-lstm.wasm.js'), 'tesseract-core-simd-lstm.wasm.js'],
  [join(root('tesseract.js-core'), 'tesseract-core-lstm.wasm.js'), 'tesseract-core-lstm.wasm.js'],
  [join(root('@tesseract.js-data/fra'), '4.0.0_best_int', 'fra.traineddata.gz'), 'fra.traineddata.gz'],
];

mkdirSync(target, { recursive: true });
for (const [from, name] of files) copyFileSync(from, join(target, name));
console.log(`OCR : ${files.length} fichiers copiés dans public/ocr`);
