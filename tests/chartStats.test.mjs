import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = readFileSync(new URL('../src/lib/chartStats.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const chartStats = { exports: {} };
new Function('exports', 'require', 'module', compiled)(chartStats.exports, require, chartStats);
const { getAxisTicks, getMean, getMedian, getMovingAverage, getSmoothPath } = chartStats.exports;

test('mean and median ignore periods without activity', () => {
  assert.equal(getMean([0, 10, 20, 60]), 30);
  assert.equal(getMedian([0, 60, 10, 20]), 20);
  assert.equal(getMedian([40, 10, 20, 30]), 25);
  assert.equal(getMean([0, 0]), null);
  assert.equal(getMedian([]), null);
});

test('moving average starts once its window is full', () => {
  assert.deepEqual(getMovingAverage([3, 6, 9, 12], 3), [null, null, 6, 9]);
  assert.deepEqual(getMovingAverage([5], 3), [null]);
});

test('axis ticks are round and cover the maximum', () => {
  assert.deepEqual(getAxisTicks(1314), [0, 500, 1000, 1500]);
  assert.deepEqual(getAxisTicks(20), [0, 5, 10, 15, 20]);
  assert.deepEqual(getAxisTicks(0), [0, 1]);
});

test('the moving average curve goes through its points without overshooting', () => {
  assert.equal(getSmoothPath([]), '');
  assert.equal(getSmoothPath([{ x: 0, y: 5 }, { x: 10, y: 8 }]), 'M0,5L10,8');
  const points = [50, 20, 20, 40].map((y, index) => ({ x: index * 10, y }));
  const path = getSmoothPath(points);
  const heights = path.match(/-?[\d.]+/g).map(Number).filter((_, index) => index % 2 === 1);
  assert.ok(Math.min(...heights) >= 20 && Math.max(...heights) <= 50, path);
});
