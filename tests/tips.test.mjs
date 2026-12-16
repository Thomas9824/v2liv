import assert from 'node:assert/strict';
import test from 'node:test';
import { loadModule } from './loadModule.mjs';

const { buildTipAddresses, rankTipAddresses } = loadModule('tips');

const PLACES = { '1 rue A': '1 Rue A', '1 r. A': '1 Rue A', '2 rue B': '2 Rue B' };
const locate = (address) => (PLACES[address] ? { label: PLACES[address] } : null);
const run = (...orders) => ({
  tip: orders.reduce((sum, [, tip]) => sum + tip, 0),
  orders: orders.map(([address, tip]) => ({ 'Adresse livraison': address, 'Pourboire (€)': tip })),
});

test('each run counts one tip per address, whatever the spelling', () => {
  const result = buildTipAddresses(
    [
      run(['1 rue A', 1.78]),
      run(['1 r. A', 0.78]),
      run(['1 rue A', 0.89], ['1 r. A', 0.89]),
      run(['1 rue A', 0]),
    ],
    locate
  );
  assert.deepEqual(result, [{ address: '1 Rue A', count: 3, shared: 0, amount: 4.34 }]);
});

test('a tip of a grouped run is shared between its addresses', () => {
  const result = buildTipAddresses([run(['1 rue A', 2.39], ['inconnue', 2.39])], locate);
  assert.deepEqual(result, [
    { address: '1 Rue A', count: 1, shared: 1, amount: 2.39 },
    { address: 'inconnue', count: 1, shared: 1, amount: 2.39 },
  ]);
});

test('addresses rank by number of tips or by amount', () => {
  const list = [
    { address: 'a', count: 2, shared: 2, amount: 9 },
    { address: 'b', count: 2, shared: 0, amount: 2 },
    { address: 'c', count: 1, shared: 0, amount: 10 },
  ];
  const names = (order) => rankTipAddresses(list, order).map(({ address }) => address).join('');
  assert.equal(names('count'), 'bac');
  assert.equal(names('amount'), 'cab');
});
