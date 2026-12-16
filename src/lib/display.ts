/** How dates and addresses are written in the lists: the part that tells rows apart comes first. */

const DAY_MS = 24 * 60 * 60 * 1000;

const daysFromToday = (date: Date, now: Date) =>
  Math.round(
    (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) -
      Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) /
      DAY_MS
  );

/** "Hier", "Demain", or the weekday: goes beside a date that is already shown. */
export function formatDayName(date: Date, now = new Date()): string {
  switch (daysFromToday(date, now)) {
    case 0:
      return 'Aujourd’hui';
    case -1:
      return 'Hier';
    case 1:
      return 'Demain';
    default: {
      const name = date.toLocaleDateString('fr-FR', { weekday: 'long' });
      return name.charAt(0).toUpperCase() + name.slice(1);
    }
  }
}

/** "Mardi 15 décembre", with the year once it is no longer the current one. */
export function formatLongDay(date: Date, now = new Date()): string {
  const text = date.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The street, then the town: "8 Rue Volney, 49100 Angers". */
export function splitAddress(address: string | null): { street: string; town: string } {
  const text = address?.trim() ?? '';
  const comma = text.lastIndexOf(',');
  if (comma <= 0) return { street: text, town: '' };
  return { street: text.slice(0, comma).trim(), town: text.slice(comma + 1).trim() };
}
