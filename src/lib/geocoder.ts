/**
 * Places delivery addresses with the Base Adresse Nationale shipped with the app
 * (see scripts/build-address-base.mjs). No address leaves the device, and a point can
 * only land on a known street around Angers.
 */

/** `numero`: the building itself. `estime`: between its neighbours. `rue`: middle of the street. */
export type AddressPrecision = 'numero' | 'estime' | 'rue';

export interface LocatedAddress {
  label: string;
  lat: number;
  lng: number;
  precision: AddressPrecision;
}

interface HouseNumber {
  number: number;
  suffix: string;
  lat: number;
  lng: number;
}

interface Street {
  name: string;
  commune: string;
  /** Words of the name without the type: "Rue du Dr Guichard" gives docteur, guichard. */
  words: string[];
  /** Whole name without spaces: "La Fayette" and "Lafayette" are the same. */
  joined: string;
  type: string;
  communeKeys: string[];
  postcodes: string[];
  numbers: HouseNumber[];
}

interface ParsedAddress {
  number: number | null;
  suffix: string;
  type: string;
  words: string[];
  joined: string;
  communeKey: string;
  postcode: string;
}

const ORIGIN = { lat: 4747000, lng: -55000 };

const STREET_TYPES: Record<string, string> = {
  all: 'allee', allee: 'allee', av: 'avenue', ave: 'avenue', avenue: 'avenue',
  bd: 'boulevard', bld: 'boulevard', blvd: 'boulevard', boulevard: 'boulevard',
  ch: 'chemin', che: 'chemin', chem: 'chemin', chemin: 'chemin', cite: 'cite',
  clos: 'clos', cour: 'cour', cours: 'cour', cr: 'cour', esp: 'esplanade',
  esplanade: 'esplanade', hameau: 'hameau', imp: 'impasse', impasse: 'impasse',
  mail: 'mail', mnt: 'montee', montee: 'montee', parvis: 'parvis', pass: 'passage',
  passage: 'passage', pl: 'place', pi: 'place', place: 'place', prom: 'promenade',
  promenade: 'promenade', quai: 'quai', qu: 'quai', res: 'residence',
  residence: 'residence', rle: 'ruelle', ruelle: 'ruelle', rond: 'rond', route: 'route',
  rte: 'route', rue: 'rue', sentier: 'sentier', sq: 'square', square: 'square',
  venelle: 'venelle', voie: 'voie',
};

const WORDS: Record<string, string> = {
  st: 'saint', ste: 'sainte', dr: 'docteur', drs: 'docteurs', gal: 'general',
  gen: 'general', mal: 'marechal', cdt: 'commandant', cne: 'capitaine', cap: 'capitaine',
  col: 'colonel', lt: 'lieutenant', pdt: 'president', pr: 'professeur', parv: 'parvis',
  int: 'interieur', interieures: 'interieur', fg: 'faubourg', nd: 'notre dame',
  un: '1', deux: '2', trois: '3', quatre: '4', cinq: '5',
};

const IGNORED = new Set(['de', 'du', 'des', 'd', 'la', 'le', 'les', 'l', 'et', 'a', 'au', 'aux', 'en']);
const SUFFIXES: Record<string, string> = { b: 'bis', t: 'ter', q: 'quater' };

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function parseStreet(name: string): { type: string; words: string[]; joined: string } {
  const words = normalize(name).split(' ').filter(Boolean);
  while (words.length > 1 && IGNORED.has(words[0])) words.shift();
  const type = words.length > 1 ? (STREET_TYPES[words[0]] ?? '') : '';
  const fullName = words.slice(type ? 1 : 0).flatMap((word) => (WORDS[word] ?? word).split(' '));
  return {
    type,
    words: fullName.filter((word) => !IGNORED.has(word)),
    joined: fullName.join(''),
  };
}

const NUMBER = /^(\d{1,4})\s*(bis|ter|quater|[a-z])?(?=[\s,])[\s,]*(?=\D)/i;

function parseAddress(address: string): ParsedAddress | null {
  const parts = address
    .split(/[,\n]/)
    .map((part) => part.trim())
    .filter((part) => part && !/^franc(e|ia)$/.test(normalize(part)));
  if (parts.length === 0) return null;

  // The town follows the postcode, or is the last part.
  let postcode = '';
  let communeKey = '';
  const last = parts[parts.length - 1];
  const town = last.match(/(?:^|\s)(\d{5})\s+(\D+)$/);
  if (town) {
    postcode = town[1];
    communeKey = normalize(town[2]);
    parts[parts.length - 1] = last.slice(0, town.index).trim();
  } else if (parts.length > 1) {
    communeKey = normalize(last);
    parts.pop();
  }
  const candidates = parts.filter(Boolean);
  if (candidates.length === 0) return null;

  // A building or company name may come before the street: "Résidence X, 1 Rue Y".
  const described = candidates.map((part, index) => {
    // "12, Rue Y" is split by its own comma.
    const text = /^\d{1,4}\s*(bis|ter|quater|[a-z])?$/i.test(candidates[index - 1] ?? '')
      ? `${candidates[index - 1]} ${part}`
      : part;
    const number = text.match(NUMBER);
    const street = parseStreet(number ? text.slice(number[0].length) : text);
    return { number, street, score: (number ? 1 : 0) + (street.type ? 2 : 0) };
  });
  const best = described.reduce((a, b) => (b.score > a.score ? b : a));
  if (best.street.words.length === 0) return null;
  const suffix = best.number?.[2]?.toLowerCase() ?? '';
  return {
    number: best.number ? Number(best.number[1]) : null,
    suffix: SUFFIXES[suffix] ?? suffix,
    type: best.street.type,
    words: best.street.words,
    joined: best.street.joined,
    communeKey,
    postcode,
  };
}

function parseBase(text: string): Street[] {
  const streets: Street[] = [];
  let commune = '';
  let communeKeys: string[] = [];
  let postcodes: string[] = [];
  for (const line of text.split('\n')) {
    if (line.startsWith('#')) {
      const [name, former, codes] = line.slice(1).split('|');
      commune = name;
      communeKeys = [name, former].filter(Boolean).map(normalize);
      postcodes = codes.split(' ');
      continue;
    }
    const [name, list] = line.split('|');
    if (!list) continue;
    let { lat, lng } = ORIGIN;
    const numbers = list.split(';').map((entry) => {
      const [label, latStep, lngStep] = entry.split(',');
      lat += parseInt(latStep, 36);
      lng += parseInt(lngStep, 36);
      const number = parseInt(label, 10);
      const suffix = label.slice(String(number).length);
      return { number, suffix: SUFFIXES[suffix] ?? suffix, lat: lat / 1e5, lng: lng / 1e5 };
    });
    streets.push({ name, commune, communeKeys, postcodes, numbers, ...parseStreet(name) });
  }
  return streets;
}

/** Edits between two words, a swap counting for one. Stops being useful past 2. */
function getDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const rows = [Array.from({ length: b.length + 1 }, (_, index) => index)];
  for (let i = 1; i <= a.length; i += 1) {
    rows.push([i]);
    for (let j = 1; j <= b.length; j += 1) {
      let cost = Math.min(
        rows[i - 1][j] + 1,
        rows[i][j - 1] + 1,
        rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        cost = Math.min(cost, rows[i - 2][j - 2] + 1);
      }
      rows[i].push(cost);
    }
  }
  return rows[a.length][b.length];
}

/** 0 when the words differ, 1 when they are the same. */
function compareWords(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length === 1 || b.length === 1) return a[0] === b[0] ? 0.8 : 0;
  const shortest = Math.min(a.length, b.length);
  if (shortest < 4 || /\d/.test(a + b)) return 0;
  const distance = getDistance(a, b);
  return distance <= (shortest >= 8 ? 2 : 1) ? 1 - distance * 0.1 : 0;
}

type Named = Pick<Street, 'words' | 'joined'>;

/** Share of the words two street names have in common; the last one, the surname, must match. */
function compareNames(wantedName: Named, knownName: Named): number {
  const { words: wanted } = wantedName;
  const { words: known } = knownName;
  if (wantedName.joined === knownName.joined || wanted.join('') === known.join('')) return 1;
  if (compareWords(wanted[wanted.length - 1], known[known.length - 1]) === 0) return 0;
  const left = [...known];
  let total = 0;
  for (const word of wanted) {
    let bestIndex = -1;
    let best = 0;
    left.forEach((other, index) => {
      const score = compareWords(word, other);
      if (score > best) [best, bestIndex] = [score, index];
    });
    if (bestIndex >= 0) left.splice(bestIndex, 1);
    total += best;
  }
  return (2 * total) / (wanted.length + known.length);
}

function getSpread(points: { lat: number; lng: number }[]): number {
  const lats = points.map((point) => point.lat);
  const lngs = points.map((point) => point.lng);
  return Math.hypot(
    (Math.max(...lats) - Math.min(...lats)) * 111_200,
    (Math.max(...lngs) - Math.min(...lngs)) * 75_200
  );
}

function findNumber(
  street: Street,
  number: number | null,
  suffix: string
): Pick<LocatedAddress, 'lat' | 'lng' | 'precision'> {
  if (number !== null) {
    const same = street.numbers.filter((item) => item.number === number);
    const exact =
      same.find((item) => item.suffix === suffix) ??
      same.find((item) => item.suffix === '') ??
      same[0];
    if (exact) return { lat: exact.lat, lng: exact.lng, precision: 'numero' };

    // Same side of the street, between the two closest known numbers.
    const side = street.numbers.filter((item) => item.number > 0 && item.number % 2 === number % 2);
    const before = side.filter((item) => item.number < number).sort((a, b) => b.number - a.number)[0];
    const after = side.filter((item) => item.number > number).sort((a, b) => a.number - b.number)[0];
    if (before && after && getSpread([before, after]) <= 250) {
      const share = (number - before.number) / (after.number - before.number);
      return {
        lat: before.lat + (after.lat - before.lat) * share,
        lng: before.lng + (after.lng - before.lng) * share,
        precision: 'estime',
      };
    }
    const nearest = before ?? after;
    if (nearest && !(before && after) && Math.abs(nearest.number - number) <= 6) {
      return { lat: nearest.lat, lng: nearest.lng, precision: 'estime' };
    }
  }
  const lat = street.numbers.reduce((sum, item) => sum + item.lat, 0) / street.numbers.length;
  const lng = street.numbers.reduce((sum, item) => sum + item.lng, 0) / street.numbers.length;
  const middle = street.numbers.reduce((a, b) =>
    Math.hypot(a.lat - lat, a.lng - lng) <= Math.hypot(b.lat - lat, b.lng - lng) ? a : b
  );
  return { lat: middle.lat, lng: middle.lng, precision: 'rue' };
}

const MIN_SCORE = 0.66;
/** Without the exact number to confirm the street, the name has to be closer. */
const MIN_SCORE_WITHOUT_NUMBER = 0.75;
const MIN_LEAD = 0.05;

export type Geocoder = (address: string) => LocatedAddress | null;

export function createGeocoder(base: string): Geocoder {
  const bySurname = new Map<string, Street[]>();
  const byJoinedName = new Map<string, Street[]>();
  const towns = new Set<string>();
  const postcodes = new Set<string>();
  const add = (index: Map<string, Street[]>, key: string, street: Street) => {
    const streets = index.get(key);
    if (streets) streets.push(street);
    else index.set(key, [street]);
  };
  for (const street of parseBase(base)) {
    if (street.words.length === 0) continue;
    add(bySurname, street.words[street.words.length - 1], street);
    add(byJoinedName, street.joined, street);
    street.communeKeys.forEach((key) => towns.add(key));
    street.postcodes.forEach((postcode) => postcodes.add(postcode));
  }
  const cache = new Map<string, LocatedAddress | null>();

  const rank = (wanted: ParsedAddress, streets: Iterable<Street>) => {
    const ranked: { street: Street; score: number }[] = [];
    for (const street of streets) {
      const name = compareNames(wanted, street);
      const hasNumber = street.numbers.some((item) => item.number === wanted.number);
      if (name < (hasNumber ? MIN_SCORE : MIN_SCORE_WITHOUT_NUMBER)) continue;
      // "Allée de la Maine" is not "Rue du Maine": another type needs the same full name.
      const sameType = wanted.type === street.type;
      if (!sameType && !hasNumber && wanted.joined !== street.joined) continue;

      let score = name;
      if (!sameType) score -= 0.15;
      if (wanted.number !== null && !hasNumber) score -= 0.12;
      if (wanted.communeKey && !street.communeKeys.includes(wanted.communeKey)) {
        // Courier apps sometimes give the neighbouring town: only accept the very same street.
        if (name < 1 || !sameType) continue;
        score -= 0.3;
      } else if (!wanted.communeKey && !street.postcodes.includes(wanted.postcode)) {
        score -= 0.1;
      }
      ranked.push({ street, score });
    }
    return ranked.sort((a, b) => b.score - a.score);
  };

  const locate = (address: string): LocatedAddress | null => {
    const wanted = parseAddress(address);
    if (!wanted) return null;
    // Another part of France: a street of the same name here would be a wrong point.
    const isLocal = postcodes.has(wanted.postcode) || towns.has(wanted.communeKey);
    if (!isLocal && (wanted.postcode || wanted.communeKey)) return null;

    const surname = wanted.words[wanted.words.length - 1];
    let ranked = rank(
      wanted,
      new Set([...(byJoinedName.get(wanted.joined) ?? []), ...(bySurname.get(surname) ?? [])])
    );
    // Only look for misspelled names when the exact one leads nowhere.
    if (!ranked[0] || ranked[0].score < 0.85) {
      const close = [...bySurname].filter(([word]) => compareWords(surname, word) > 0);
      ranked = rank(
        wanted,
        new Set([...(byJoinedName.get(wanted.joined) ?? []), ...close.flatMap(([, list]) => list)])
      );
    }
    const best = ranked[0];
    if (!best || best.score < MIN_SCORE - 0.1) return null;

    const place = findNumber(best.street, wanted.number, wanted.suffix);
    // Two streets fit as well: no point rather than a wrong one, unless they are side by side.
    for (const other of ranked.slice(1)) {
      if (best.score - other.score >= MIN_LEAD) break;
      if (getSpread([place, findNumber(other.street, wanted.number, wanted.suffix)]) > 150) return null;
    }

    const number =
      wanted.number === null ? '' : `${wanted.number}${wanted.suffix ? ` ${wanted.suffix}` : ''} `;
    return { ...place, label: `${number}${best.street.name}, ${best.street.commune}` };
  };

  return (address) => {
    const key = address.trim();
    if (!cache.has(key)) cache.set(key, locate(key));
    return cache.get(key)!;
  };
}

let loading: Promise<Geocoder> | null = null;

/** Downloads the address base once, on first use. */
export function loadGeocoder(url: string): Promise<Geocoder> {
  loading ??= fetch(url)
    .then(async (response) => {
      const text = response.ok ? await response.text() : '';
      // A host may answer a missing file with the page of the app.
      if (!text.startsWith('#')) throw new Error('Adresses indisponibles');
      return createGeocoder(text);
    })
    .catch((error) => {
      loading = null;
      throw error;
    });
  return loading;
}
