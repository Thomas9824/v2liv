import type { DeliveryRun } from '../types/database';
import type { Geocoder } from './geocoder';

export type TipOrder = 'count' | 'amount';

export interface TipAddress {
  address: string;
  /** Runs with a tip that stopped here. */
  count: number;
  /** Among them, runs with several addresses: the courier app does not say which one tipped. */
  shared: number;
  /** A shared tip is split between the orders of the run. */
  amount: number;
}

/** Tips per place, two spellings of an address being the same one. */
export function buildTipAddresses(runs: DeliveryRun[], locate: Geocoder): TipAddress[] {
  const addresses = new Map<string, TipAddress>();
  for (const run of runs) {
    if (!(run.tip > 0)) continue;
    const shares = new Map<string, number>();
    for (const order of run.orders) {
      const written = order['Adresse livraison']?.trim() ?? '';
      const address = (written && locate(written)?.label) || written;
      shares.set(address, (shares.get(address) ?? 0) + Number(order['Pourboire (€)'] ?? 0));
    }
    for (const [address, amount] of shares) {
      if (!address) continue;
      const entry = addresses.get(address) ?? { address, count: 0, shared: 0, amount: 0 };
      entry.count += 1;
      if (shares.size > 1) entry.shared += 1;
      entry.amount += amount;
      addresses.set(address, entry);
    }
  }
  return [...addresses.values()].map((entry) => ({
    ...entry,
    amount: Math.round(entry.amount * 100) / 100,
  }));
}

/** At an equal number of tips, the ones known to come from the address rank first. */
export function rankTipAddresses(addresses: TipAddress[], order: TipOrder): TipAddress[] {
  const byCount = (a: TipAddress, b: TipAddress) => b.count - a.count || a.shared - b.shared;
  const byAmount = (a: TipAddress, b: TipAddress) => b.amount - a.amount;
  return [...addresses].sort((a, b) =>
    order === 'count' ? byCount(a, b) || byAmount(a, b) : byAmount(a, b) || byCount(a, b)
  );
}
