import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = readFileSync(
  new URL('../src/lib/screenshotImport.ts', import.meta.url),
  'utf8'
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
const screenshotImport = { exports: {} };
new Function('exports', 'require', 'module', compiled)(
  screenshotImport.exports,
  require,
  screenshotImport
);

const {
  findRedCardSegments,
  getPerOrderValue,
  getRoundedCardEdges,
} = screenshotImport.exports;

function createRedImage(width, height, cards) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (const { startY, endY } of cards) {
    for (let y = startY; y < endY; y += 1) {
      for (let x = 10; x < width - 10; x += 1) {
        const offset = (y * width + x) * 4;
        data[offset] = 230;
        data[offset + 1] = 60;
        data[offset + 2] = 65;
        data[offset + 3] = 255;
      }
    }
  }
  return data;
}

function setPixelRed(data, width, x, y, red) {
  const offset = (y * width + x) * 4;
  data[offset] = red ? 230 : 0;
  data[offset + 1] = red ? 60 : 0;
  data[offset + 2] = red ? 65 : 0;
  data[offset + 3] = red ? 255 : 0;
}

test('detects one, two, and three separate red cards', () => {
  const width = 100;
  for (const count of [1, 2, 3]) {
    const cards = Array.from({ length: count }, (_, index) => ({
      startY: 20 + index * 200,
      endY: 170 + index * 200,
    }));
    const segments = findRedCardSegments(
      createRedImage(width, 700, cards),
      width,
      700
    );

    assert.deepEqual(segments, cards);
  }
});

test('tells which rounded edge of a red card is cut off', () => {
  const width = 100;
  const startY = 20;
  const endY = 180;
  const data = createRedImage(width, 200, [{ startY, endY }]);
  for (const y of [startY, endY - 1]) {
    setPixelRed(data, width, 13, y, false);
    setPixelRed(data, width, 86, y, false);
  }

  assert.deepEqual(
    getRoundedCardEdges(data, width, startY, endY, 2, 98),
    { top: true, bottom: true }
  );
  setPixelRed(data, width, 13, startY, true);
  assert.deepEqual(
    getRoundedCardEdges(data, width, startY, endY, 2, 98),
    { top: false, bottom: true }
  );
  setPixelRed(data, width, 13, startY, false);
  setPixelRed(data, width, 86, endY - 1, true);
  assert.deepEqual(
    getRoundedCardEdges(data, width, startY, endY, 2, 98),
    { top: true, bottom: false }
  );
});

test('converts displayed totals to per-order real values by course type', () => {
  assert.equal(getPerOrderValue(8.37, 'Simple'), 8.37);
  assert.equal(getPerOrderValue(8.37, 'Double'), 4.185);
  assert.equal(getPerOrderValue(8.37, 'Triple'), 2.79);
  assert.equal(getPerOrderValue(5.6, 'Triple'), 1.86666667);
});
