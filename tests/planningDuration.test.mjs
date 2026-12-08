import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = readFileSync(
  new URL('../src/lib/planningDuration.ts', import.meta.url),
  'utf8'
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
const planningDuration = { exports: {} };
new Function('exports', 'require', 'module', compiled)(
  planningDuration.exports,
  require,
  planningDuration
);

const { getPlanningDuration, getPlanningDurationParts } =
  planningDuration.exports;

test('converts selected hours and five-minute increments to decimal hours', () => {
  assert.deepEqual(getPlanningDuration('2', '5'), {
    minutes: 125,
    decimalHours: 125 / 60,
  });
  assert.deepEqual(getPlanningDuration('5', '30'), {
    minutes: 330,
    decimalHours: 5.5,
  });
});

test('rejects zero, invalid minute increments, and durations over 12 hours', () => {
  assert.equal(getPlanningDuration('0', '0'), null);
  assert.equal(getPlanningDuration('2', '7'), null);
  assert.equal(getPlanningDuration('12', '5'), null);
  assert.equal(getPlanningDuration('13', '0'), null);
  assert.deepEqual(getPlanningDuration('12', '0'), {
    minutes: 720,
    decimalHours: 12,
  });
});

test('converts stored decimal hours back to selectable five-minute parts', () => {
  assert.deepEqual(getPlanningDurationParts(5.5), {
    hours: '5',
    minutes: '30',
  });
  assert.deepEqual(getPlanningDurationParts(7.9166666667), {
    hours: '7',
    minutes: '55',
  });
});
