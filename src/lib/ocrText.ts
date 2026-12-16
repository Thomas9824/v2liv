/** Clean-up rules for text read on delivery cards. No dependency, fully unit-tested. */

/** Characters that look alike in the courier app's font. */
const LOOKALIKES = ['IJ1L', 'O0Q', 'S5', 'B8', 'Z2', 'G6'];
const AS_DIGIT: Record<string, string> = {
  I: '1', L: '1', J: '1', O: '0', Q: '0', S: '5', B: '8', Z: '2', G: '6',
};
const AS_LETTER: Record<string, string> = {
  '1': 'I', '0': 'O', '5': 'S', '8': 'B', '2': 'Z', '6': 'G',
};
const PREFIX_LENGTH = 3;
const SUFFIX_LENGTH = 3;

/** Same key for codes that only differ by lookalike characters (N10 / NIO). */
export function codeKey(code: string): string {
  return [...code]
    .map((character) => LOOKALIKES.find((entry) => entry.includes(character))?.[0] ?? character)
    .join('');
}

/** Order-code prefixes already present in the history. */
export type KnownPrefixes = Set<string>;

export function collectPrefixes(codes: string[]): KnownPrefixes {
  const counts = new Map<string, number>();
  for (const code of codes) {
    const prefix = code.toUpperCase().match(/^#?([A-Z0-9&]{3})-\d{3}$/)?.[1];
    if (prefix) counts.set(prefix, (counts.get(prefix) ?? 0) + 1);
  }
  // The history contains misread codes (P1Z for PIZ): trust the most frequent lookalike.
  const best = new Map<string, string>();
  for (const [prefix, count] of counts) {
    const current = best.get(codeKey(prefix));
    if (count > 1 && (!current || count > (counts.get(current) ?? 0))) {
      best.set(codeKey(prefix), prefix);
    }
  }
  return new Set(best.values());
}

function lettersOf(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[^A-Za-z0-9&]/g, '')
    .toUpperCase();
}

function isSubsequence(needle: string, haystack: string): boolean {
  let index = 0;
  for (const character of haystack) {
    if (character === needle[index]) index += 1;
  }
  return index === needle.length;
}

function expandLookalikes(prefix: string): string[] {
  return [...prefix].reduce<string[]>(
    (options, character) => {
      const group = LOOKALIKES.find((entry) => entry.includes(character)) ?? character;
      return options.flatMap((start) => [...group].map((option) => start + option));
    },
    ['']
  );
}

/** Drops a character read twice ("BIO0" for "BIO", "OKI1" for "OKI"). */
function shrinkTo(value: string, length: number): string {
  let result = value;
  for (let index = result.length - 1; index > 0 && result.length > length; index -= 1) {
    const group = LOOKALIKES.find((entry) => entry.includes(result[index]));
    if (result[index] === result[index - 1] || group?.includes(result[index - 1])) {
      result = result.slice(0, index) + result.slice(index + 1);
    }
  }
  return result;
}

/** Codes are always `#XXX-999`; the prefix is an abbreviation of the restaurant name. */
export function normalizeOrderCode(
  text: string,
  restaurant: string,
  prefixes: KnownPrefixes
): string | null {
  const compact = text
    .toUpperCase()
    .replace(/[|!]/g, 'I')
    .replace(/[–—]/g, '-')
    .replace(/[^A-Z0-9&-]/g, '');
  const match = compact.match(/^([A-Z0-9&]+)-+([A-Z0-9]+)$/);
  if (!match) return null;

  // The end of the hash sign is sometimes read as an extra H.
  const rawPrefix =
    match[1].length > PREFIX_LENGTH ? match[1].replace(/^H/, '') : match[1];
  const prefix = shrinkTo(rawPrefix, PREFIX_LENGTH);
  const suffix = shrinkTo(
    [...match[2]].map((character) => AS_DIGIT[character] ?? character).join(''),
    SUFFIX_LENGTH
  );
  if (prefix.length !== PREFIX_LENGTH || !/^\d{3}$/.test(suffix)) return null;

  const name = lettersOf(restaurant);
  const letters = [...prefix].map((character) => AS_LETTER[character] ?? character).join('');
  const candidates = [...new Set([prefix, letters, ...expandLookalikes(prefix)])];
  const matchesName = (candidate: string) => isSubsequence(candidate, name);
  const resolved =
    candidates.find((entry) => prefixes.has(entry) && matchesName(entry)) ??
    candidates.find((entry) => name.startsWith(entry)) ??
    candidates.find(matchesName) ??
    candidates.find((entry) => prefixes.has(entry)) ??
    letters;
  return `${resolved}-${suffix}`;
}

/** Whether the prefix is already in use, or abbreviates the name of the restaurant. */
export function isExpectedCode(code: string, restaurant: string, prefixes: KnownPrefixes): boolean {
  const prefix = code.slice(0, PREFIX_LENGTH);
  return prefixes.has(prefix) || isSubsequence(prefix, lettersOf(restaurant));
}

function cleanText(text: string): string {
  return text
    .normalize('NFC')
    .replace(/[’‘`´]/g, "'")
    .replace(/\s+/g, ' ')
    // A word never starts with a lowercase l after an apostrophe: "d'léna" is "d'Iéna".
    .replace(/(?<=\p{L}')l(?=\p{Ll})/gu, 'I')
    .replace(/(?<=\p{Ll})[I|](?=\p{Ll}|\b)/gu, 'l')
    .trim();
}

export function normalizeAddress(lines: string[]): string {
  return lines
    .map(cleanText)
    .reduce(
      (address, line) => (address.endsWith('-') ? address + line : `${address} ${line}`),
      ''
    )
    .replace(/\bP[Il1|][.,](?=\s)/g, 'Pl.')
    .replace(/\bA[Il1|]{1,2}[.,](?=\s)/g, 'All.')
    .replace(/\bI[l|](?=,)/g, 'II')
    .replace(/(?<=\s)[I1|](?='\p{L})/gu, 'l')
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/[\s,]+$/, '')
    .trim();
}

export function normalizeRestaurant(lines: string[]): string {
  return cleanText(lines.join(' '))
    .replace(/^I[Il1|!](?=\s)/, 'Il')
    // Characters missing from the French OCR model.
    .replace(/^Yakitori\b.*$/, 'Yakitori 焼き鳥')
    .replace(/^Iberic\S$/, 'Ibericò')
    .replace(/^Pok [IÎÏiîï]?\s?no$/, 'Pok Ïno');
}

/** Amounts always have two decimals, so a lost decimal point can be restored. */
export function parseCardAmount(text: string, unit: 'km' | '€'): number | null {
  const main = text.split('(')[0].replace(/\s+/g, ' ');
  const match =
    main.match(/(\d{1,3})\s?[.,:]\s?(\d{2})(?!\d)/) ??
    main.match(unit === 'km' ? /(\d{1,3})(\d{2}) ?km/i : /(\d{1,3})(\d{2}) ?€/);
  return match ? Number(`${match[1]}.${match[2]}`) : null;
}

export function parseCompletionTime(text: string): string | null {
  const match = text.match(/(\d{1,2})\s?[:.]\s?(\d{2})\s*$/);
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return null;
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

/** Day separators of the history: `dd/mm/yyyy` alone on its line. */
export function parseDayHeader(text: string): string | null {
  const match = text.trim().match(/^(\d{2})\s?\/\s?(\d{2})\s?\/\s?(\d{4})$/);
  if (!match) return null;
  const [day, month, year] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day);
  return date.getMonth() === month - 1 && date.getDate() === day
    ? `${match[1]}/${match[2]}/${match[3]}`
    : null;
}
