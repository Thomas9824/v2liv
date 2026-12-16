import type { Livraison } from '../types/database';
import { codeKey } from './ocrText';
import type { PartialOrder } from './screenshotAssembly';

export interface FoundTime {
  id: number;
  code: string;
  date: string;
  time: string;
}

/** The first imports kept the `#` shown before the code. */
const storedKey = (code: string | null) => codeKey((code ?? '').replace('#', '').trim());

const isSameAmount = (left: number | null, right: number | null | undefined) =>
  left !== null && right != null && Math.abs(left - right) < 0.005;

/** Stored run a cut card belongs to. Codes are reused: the amounts or the day must agree too. */
function findStored(order: PartialOrder, livraisons: Livraison[]): Livraison | null {
  const matches = livraisons.filter((livraison) => {
    if (storedKey(livraison['Code Course']) !== codeKey(order.code)) return false;
    if (order.date && livraison.Date !== order.date) return false;
    // The bottom half of a card shows no amount: its day is then required.
    if (order.gain === null || order.distanceKm === null) return order.date !== '';
    return (
      isSameAmount(order.gain, livraison['Gain affiché (€)']) &&
      isSameAmount(order.distanceKm, livraison['Distance affichée (km)'])
    );
  });
  return matches.length === 1 ? matches[0] : null;
}

/** Times that cut cards still give for runs already stored without one. */
export function findMissingTimes(
  orders: PartialOrder[],
  livraisons: Livraison[]
): { times: FoundTime[]; knownCodes: Set<string> } {
  const times = new Map<number, FoundTime>();
  const knownCodes = new Set<string>();
  for (const order of orders) {
    const stored = findStored(order, livraisons);
    if (!stored) continue;
    knownCodes.add(codeKey(order.code));
    if (!('Heure livraison' in stored) || stored['Heure livraison']) continue;
    // The courier app sometimes changes a time afterwards: the earliest one is kept.
    const found = times.get(stored.id);
    if (found && found.time <= order.completedAt) continue;
    times.set(stored.id, {
      id: stored.id,
      code: stored['Code Course'] ?? order.code,
      date: stored.Date,
      time: order.completedAt,
    });
  }
  return { times: [...times.values()], knownCodes };
}
