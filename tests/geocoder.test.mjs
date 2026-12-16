import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { loadModule } from './loadModule.mjs';

const base = readFileSync(new URL('../src/assets/adresses-angers.txt', import.meta.url), 'utf8');
const locate = loadModule('geocoder').createGeocoder(base);
const { buildDeliveryMapPoints } = loadModule('analytics');

const expectLabel = (address, label, precision = 'numero') => {
  const place = locate(address);
  assert.equal(place?.label, label, address);
  assert.equal(place.precision, precision, address);
};

test('the usual abbreviations lead to the street', () => {
  expectLabel('13 Pl. du Ralliement, 49100 Angers, France', '13 Place du Ralliement, Angers');
  expectLabel('5 Rue des 3 Moulins, 49000 Angers, France', '5 Rue des Trois Moulins, Angers');
  expectLabel('6 Rle de la Barre, 49000 Angers, France', '6 Ruelle de la Barre, Angers');
  expectLabel('11 Cr des Cordeliers, 49100 Angers, France', '11 Cour des Cordeliers, Angers');
  expectLabel('21B Av. Winston Churchill, 49100 Angers, France', '21 bis Avenue Winston Churchill, Angers');
  expectLabel('13, Place du Ralliement, 49100 Angers', '13 Place du Ralliement, Angers');
});

test('a misspelled or incomplete name still matches', () => {
  expectLabel('2 Rue Menelick, Angers, France', '2 Rue Ménélik, Angers');
  expectLabel('Résidence Test, 31 Rue Thiers, Angers, Francia', '31 Rue Thiers, Angers');
});

test('a wrong postcode does not move the point', () => {
  assert.deepEqual(locate('31 Rue Thiers, 49000 Angers'), locate('31 Rue Thiers, 49100 Angers'));
});

test('the town of the address decides between two streets of the same name', () => {
  assert.match(locate('15 Rue Paul Éluard, 49240 Avrillé').label, /Avrillé$/);
  assert.match(locate('25 Rue Paul Éluard, 49100 Angers').label, /Angers$/);
});

test('a missing number is announced as approximate', () => {
  assert.equal(locate('Pl. Sainte-Croix, 49100 Angers, France').precision, 'rue');
  assert.equal(locate('9999 Rue Thiers, 49100 Angers').precision, 'rue');
});

test('no point rather than a wrong one', () => {
  for (const address of [
    '',
    'Angers',
    '49100 Angers',
    '12 Rue Imaginaire Inconnue, 49100 Angers',
    '10 Rue de Rivoli, 75001 Paris, France',
    'All. de la Maine, 49100 Angers, France',
  ]) {
    assert.equal(locate(address), null, address);
  }
});

test('every point of the base is around Angers', () => {
  const places = base
    .split('\n')
    .filter((line) => !line.startsWith('#'))
    .filter((_, index) => index % 40 === 0)
    .map((line) => locate(`${parseInt(line.split('|')[1], 10)} ${line.split('|')[0]}`))
    .filter(Boolean);
  assert.ok(places.length > 50);
  for (const { lat, lng, label } of places) {
    assert.ok(lat > 47.2 && lat < 47.75 && lng > -0.95 && lng < -0.15, label);
  }
});

test('two spellings of an address share one point, unknown ones are listed', () => {
  const order = (id, address) => ({
    id,
    Date: '01/12/2026',
    Type: 'Simple',
    Restaurant: `R${id}`,
    'Gain réel (€)': 4,
    'Distance réelle (km)': 1,
    'Adresse livraison': address,
  });
  const { points, unknown } = buildDeliveryMapPoints(
    [
      order(1, '13 Pl. du Ralliement, 49100 Angers, France'),
      order(2, '13 Place du Ralliement, Angers'),
      order(3, '10 Rue de Rivoli, 75001 Paris'),
    ],
    locate
  );
  assert.equal(points.length, 1);
  assert.equal(points[0].count, 2);
  assert.equal(points[0].totalGain, 8);
  assert.deepEqual(unknown, [{ address: '10 Rue de Rivoli, 75001 Paris', count: 1 }]);
});
