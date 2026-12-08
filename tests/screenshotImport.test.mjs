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
  hasCompleteRedCardEdges,
  mergeScreenshotCourseCandidates,
  parseScreenshotCards,
  supplementScreenshotCourses,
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

test('rejects a red card when either rounded edge is cut off', () => {
  const width = 100;
  const startY = 20;
  const endY = 180;
  const data = createRedImage(width, 200, [{ startY, endY }]);
  for (const y of [startY, endY - 1]) {
    setPixelRed(data, width, 13, y, false);
    setPixelRed(data, width, 86, y, false);
  }

  assert.equal(
    hasCompleteRedCardEdges(data, width, startY, endY, 2, 98),
    true
  );
  setPixelRed(data, width, 13, startY, true);
  assert.equal(
    hasCompleteRedCardEdges(data, width, startY, endY, 2, 98),
    false
  );
  setPixelRed(data, width, 13, startY, false);
  setPixelRed(data, width, 86, endY - 1, true);
  assert.equal(
    hasCompleteRedCardEdges(data, width, startY, endY, 2, 98),
    false
  );
});

test('keeps street names, restaurant names, and the next address in separate fields', () => {
  const [course] = parseScreenshotCards(
    `1.85 km +3.29 €
#N10-775
10 Rue des Angles, 49100 Angers, France
Numéro 10
20 Rue Dupetit Thouars, 49000 Angers,
France
Livraison terminée à 20:57`,
    '28/08/2026'
  );

  assert.deepEqual(course, {
    code: 'N10-775',
    date: '28/08/2026',
    type: 'Simple',
    restaurant: 'Numéro 10',
    restaurantAddress: '10 Rue des Angles, 49100 Angers, France',
    deliveryAddress: '20 Rue Dupetit Thouars, 49000 Angers, France',
    distanceKm: 1.85,
    gain: 3.29,
    completedAt: '20:57',
  });
});

test('accepts OCR variants in order codes, street abbreviations, and distances', () => {
  const [course] = parseScreenshotCards(
    `#B&F-816
11 Ave. Pierre Mendès France, 49100 Angers
Basilic & Co
5B Rue Montesquieu, 49000 Angers, France
1:78 km +3.24 €`
  );

  assert.equal(course?.code, 'B&F-816');
  assert.equal(course?.restaurant, 'Basilic & Co');
  assert.equal(
    course?.restaurantAddress,
    '11 Ave. Pierre Mendès France, 49100 Angers'
  );
  assert.equal(
    course?.deliveryAddress,
    '5B Rue Montesquieu, 49000 Angers, France'
  );
  assert.equal(course?.distanceKm, 1.78);
});

test('recovers decimal distances when OCR drops the separator', () => {
  const [first] = parseScreenshotCards(
    '115 km +2.61 €\n#FKL-135'
  );
  const [second] = parseScreenshotCards(
    '329 km +9.17 €\n#FKL-133'
  );

  assert.equal(first?.distanceKm, 1.15);
  assert.equal(second?.distanceKm, 3.29);
});

test('fills missing metrics from an alternate OCR pass without replacing recognized values', () => {
  const [course] = parseScreenshotCards(
    '+9.17 €\n#PUN-908'
  );
  const [supplemented] = supplementScreenshotCourses(
    [course],
    '3:29 km +9.16 €\n#PUN-908'
  );

  assert.equal(supplemented?.distanceKm, 3.29);
  assert.equal(supplemented?.gain, 9.17);
});

test('prefers the higher-confidence duplicate while retaining the more complete fields', () => {
  const current = {
    code: 'FKL-133',
    date: '05/12/2026',
    type: 'Simple',
    restaurant: 'Crilbadal',
    restaurantAddress: '6 Av. Montaigne, 49100 Angers, France',
    deliveryAddress: '17 Rue Gustave Mareau, 49000 Angers, France',
    distanceKm: null,
    gain: 9.17,
    completedAt: '',
  };
  const incoming = {
    ...current,
    restaurant: 'Frikadel',
    restaurantAddress: '',
    type: 'Double',
    distanceKm: 3.29,
  };

  const merged = mergeScreenshotCourseCandidates(current, incoming, 82, 86);

  assert.equal(merged.restaurant, 'Frikadel');
  assert.equal(
    merged.restaurantAddress,
    '6 Av. Montaigne, 49100 Angers, France'
  );
  assert.equal(merged.type, 'Double');
  assert.equal(merged.distanceKm, 3.29);
});

test('extracts an address even when OCR puts the recipient before it', () => {
  const [course] = parseScreenshotCards(
    `#LOV-973
10 PI. Pierre Mendès France, 49100 Angers
Love E Basta
et Jeanne, 1 Rue des Docteurs M et J Canonne, 49100 Angers, France
Livraison terminée à 20:23`
  );

  assert.equal(course?.restaurant, 'Love E Basta');
  assert.equal(
    course?.deliveryAddress,
    '1 Rue des Docteurs M et J Canonne, 49100 Angers, France'
  );
});

test('keeps a city on its own OCR line out of the restaurant name', () => {
  const [course] = parseScreenshotCards(
    `#TOK-175
29 Boulevard du Maréchal Foch, 49100,
Angers
Tokyo
27 Rue Louis Leroy, Angers, France`
  );

  assert.equal(course?.restaurant, 'Tokyo');
  assert.equal(
    course?.restaurantAddress,
    '29 Boulevard du Maréchal Foch, 49100, Angers'
  );
});

test('keeps wrapped city and country lines in complete addresses', () => {
  const [love] = parseScreenshotCards(
    `#LOV-820
10 PI. Pierre Mendès France, 49100 Angers,
France
Love E Basta
4 Rue Edouard et Renée Coeffard, 49100
Angers, France
Pauline Couaillier
+33688222256
Livraison terminée à 20:02`
  );
  const [bioburger] = parseScreenshotCards(
    `#BIO-051
21 Bd du Maréchal Foch, 49100 Angers,
France
Bioburger
4 Rue Louisa Cointreau, 49124 Saint-
Barthélemy-d'Anjou, France
Ysée Bouvet
Livraison terminée à 18:05`
  );

  assert.equal(
    love?.restaurantAddress,
    '10 PI. Pierre Mendès France, 49100 Angers, France'
  );
  assert.equal(
    love?.deliveryAddress,
    '4 Rue Edouard et Renée Coeffard, 49100 Angers, France'
  );
  assert.equal(
    bioburger?.deliveryAddress,
    "4 Rue Louisa Cointreau, 49124 Saint-Barthélemy-d'Anjou, France"
  );
});

test('extracts and shares card totals across simple, double, and triple orders', () => {
  const codes = ['MAD-300', 'BAC-720', 'NAC-415'];
  for (const count of [1, 2, 3]) {
    const orders = codes
      .slice(0, count)
      .map(
        (code, index) => `#${code}
${10 + index} Rue Saint-Laud, 49100 Angers, France
Restaurant ${index + 1}
${20 + index} Rue des Angles, 49100 Angers, France
Livraison terminée à 19:17`
      )
      .join('\n');

    const courses = parseScreenshotCards(`3.89 km +4.73 €\n${orders}`);

    assert.equal(courses.length, count);
    assert.deepEqual(
      courses.map((course) => course.code),
      codes.slice(0, count)
    );
    assert.ok(
      courses.every(
        (course) =>
          course.type === ['Simple', 'Double', 'Triple'][count - 1]
      )
    );
    assert.ok(
      courses.every((course) => course.distanceKm === 3.89 && course.gain === 4.73)
    );
    assert.ok(
      courses.every(
        (course) => course.restaurantAddress && course.deliveryAddress
      )
    );
  }
});

test('converts displayed totals to per-order real values by course type', () => {
  assert.equal(getPerOrderValue(8.37, 'Simple'), 8.37);
  assert.equal(getPerOrderValue(8.37, 'Double'), 4.185);
  assert.equal(getPerOrderValue(8.37, 'Triple'), 2.79);
  assert.equal(getPerOrderValue(5.6, 'Triple'), 1.86666667);
});

test('assigns address pairs when a grouped card lists all codes before its orders', () => {
  const courses = parseScreenshotCards(
    `3.89 km +4.73 €
#MAD-300
#BAC-720
#NAC-415
10 Rue Saint-Laud, 49100 Angers, France
Restaurant 1
20 Rue des Angles, 49100 Angers, France
11 Rue Saint-Laud, 49100 Angers, France
Restaurant 2
21 Rue des Angles, 49100 Angers, France
12 Rue Saint-Laud, 49100 Angers, France
Restaurant 3
22 Rue des Angles, 49100 Angers, France`
  );

  assert.deepEqual(
    courses.map((course) => [
      course.code,
      course.restaurantAddress,
      course.restaurant,
      course.deliveryAddress,
      course.type,
    ]),
    [
      [
        'MAD-300',
        '10 Rue Saint-Laud, 49100 Angers, France',
        'Restaurant 1',
        '20 Rue des Angles, 49100 Angers, France',
        'Triple',
      ],
      [
        'BAC-720',
        '11 Rue Saint-Laud, 49100 Angers, France',
        'Restaurant 2',
        '21 Rue des Angles, 49100 Angers, France',
        'Triple',
      ],
      [
        'NAC-415',
        '12 Rue Saint-Laud, 49100 Angers, France',
        'Restaurant 3',
        '22 Rue des Angles, 49100 Angers, France',
        'Triple',
      ],
    ]
  );
});

test('uses the selected batch date instead of the date recognized inside a screenshot', () => {
  const [course] = parseScreenshotCards(
    `10/06/2026
#MAD-300
10 Rue Saint-Laud, 49100 Angers, France
Restaurant 1
20 Rue des Angles, 49100 Angers, France`,
    '11/06/2026'
  );

  assert.equal(course?.date, '11/06/2026');
});
