import assert from 'node:assert/strict';
import test from 'node:test';
import { loadModule } from './loadModule.mjs';

const {
  codeKey,
  collectPrefixes,
  normalizeAddress,
  normalizeOrderCode,
  normalizeRestaurant,
  parseCardAmount,
  parseCompletionTime,
  parseDayHeader,
} = loadModule('ocrText');
const empty = collectPrefixes([]);

test('order codes are resolved with the restaurant name', () => {
  for (const [read, restaurant, expected] of [
    ['#S1G-989', 'Signorizza', 'SIG-989'],
    ['#BIO0-007', 'Bioburger', 'BIO-007'],
    ['#IAC-304', 'JAC Food', 'JAC-304'],
    ['#IW0O-758', 'Jwok', 'JWO-758'],
    ['#HNUA-243', 'Nuabol', 'NUA-243'],
    ['#B&F--918', 'Burgers & Friends', 'B&F-918'],
    ['#N10-775', 'Numéro 10', 'N10-775'],
    ['#N1T-295', 'Numéro 10 - La Trattoria', 'N1T-295'],
    ['#P49-115', 'Pho 49', 'P49-115'],
    ['#SOS-9I0', 'So Sushi', 'SOS-910'],
  ]) {
    assert.equal(normalizeOrderCode(read, restaurant, empty), expected);
  }
});

test('an unreadable code is never guessed', () => {
  assert.equal(normalizeOrderCode('#BIO-9', 'Bioburger', empty), null);
  assert.equal(normalizeOrderCode('Livraison', 'Bioburger', empty), null);
});

test('the history settles codes whose restaurant is hidden', () => {
  const prefixes = collectPrefixes([
    'N10-001', '#N10-002', 'PIZ-001', 'PIZ-002', 'PIZ-003', '#P1Z-969', '#P1Z-970',
  ]);
  assert.equal(normalizeOrderCode('#NIO-827', '', prefixes), 'N10-827');
  assert.equal(normalizeOrderCode('#P1Z-827', '', prefixes), 'PIZ-827');
  assert.equal(codeKey('P1Z-969'), codeKey('PIZ-969'));
});

test('restaurant names fix lookalikes only', () => {
  assert.equal(normalizeRestaurant(["Ernest'lnn"]), "Ernest'Inn");
  assert.equal(normalizeRestaurant(['II Fiore']), 'Il Fiore');
  assert.equal(normalizeRestaurant(['Yakitori KE E']), 'Yakitori 焼き鳥');
});

test('addresses keep every kind of street and fix lookalikes', () => {
  assert.equal(
    normalizeAddress(['10 PI. Pierre Mendès France, 49100', 'Angers, France']),
    '10 Pl. Pierre Mendès France, 49100 Angers, France'
  );
  assert.equal(
    normalizeAddress(['14 AI. du Haras, 49100 Angers, France']),
    '14 All. du Haras, 49100 Angers, France'
  );
  assert.equal(
    normalizeAddress(["900 Rue de I'Exemple, 49000 Angers,", 'France']),
    "900 Rue de l'Exemple, 49000 Angers, France"
  );
  assert.equal(normalizeAddress(["800 Rue d'léna, 49100 Angers, France"]), "800 Rue d'Iéna, 49100 Angers, France");
  assert.equal(normalizeAddress(['25 Rue A, 49124 Saint-', 'Barthélemy']), '25 Rue A, 49124 Saint-Barthélemy');
});

test('the total is read, not the bonus or the tip', () => {
  assert.equal(parseCardAmount('+12.23 € (dont bonus 1.50 €)', '€'), 12.23);
  assert.equal(parseCardAmount('(dont 1.78 € de pourboire)', '€'), null);
  assert.equal(parseCardAmount('+711 €', '€'), 7.11);
  assert.equal(parseCardAmount('0.98 km', 'km'), 0.98);
});

test('times and day separators are validated', () => {
  assert.equal(parseCompletionTime('Livraison terminée à 20:57'), '20:57');
  assert.equal(parseCompletionTime('Livraison terminée à 29:57'), null);
  assert.equal(parseDayHeader('05/12/2026'), '05/12/2026');
  assert.equal(parseDayHeader('31/02/2026'), null);
});
