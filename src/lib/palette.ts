/** The colours themselves live in src/palettes.css. */
export const PALETTES = [
  { id: 'ciel', label: 'Ciel', group: 'De caractère' },
  { id: 'royal', label: 'Royal', group: 'De caractère' },
  { id: 'braise', label: 'Braise', group: 'De caractère' },
  { id: 'flamant', label: 'Flamant', group: 'De caractère' },
  { id: 'radar', label: 'Radar', group: 'De caractère' },
  { id: 'trame', label: 'Trame', group: 'De caractère' },
  { id: 'spectre', label: 'Spectre', group: 'De caractère' },
  { id: 'origine', label: 'Origine', group: 'Sobres' },
  { id: 'volt', label: 'Volt', group: 'Sobres' },
  { id: 'titane', label: 'Titane', group: 'Sobres' },
  { id: 'ambre', label: 'Ambre', group: 'Sobres' },
  { id: 'billet', label: 'Billet', group: 'Sobres' },
  { id: 'signal', label: 'Signal', group: 'Sobres' },
  { id: 'cobalt', label: 'Cobalt', group: 'Sobres' },
] as const;

export const CUSTOM_PALETTE_ID = 'custom';

export type PaletteId = (typeof PALETTES)[number]['id'] | typeof CUSTOM_PALETTE_ID;

export interface PaletteChoice {
  id: PaletteId;
  /** Last colour picked, kept when another palette is selected. */
  custom: string;
}

export interface CustomColors {
  accent: string;
  /** Text on the accent. */
  ink: string;
  /** Accent text on cards and muted areas. */
  text: string;
}

interface CustomSurfaces {
  card: string;
  muted: string;
}

const STORAGE_KEY = 'v2liv-palette';
const HEX = /^#[0-9a-f]{6}$/i;
const WHITE = '#ffffff';
const BLACK = '#0b0b0b';
const DEFAULT_CHOICE: PaletteChoice = { id: 'ciel', custom: '#5b2bff' };

function toChannels(hex: string): number[] {
  return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
}

function getLuminance(hex: string): number {
  const [r, g, b] = toChannels(hex).map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getContrast(a: string, b: string): number {
  const [light, dark] = [getLuminance(a), getLuminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** Same hue and saturation at another lightness: mixing with white would turn it pastel. */
function withLightness(hex: string, lightness: number): string {
  const [r, g, b] = toChannels(hex).map((channel) => channel / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const middle = (max + min) / 2;
  const range = max - min;
  const saturation = range === 0 ? 0 : range / (1 - Math.abs(2 * middle - 1));
  let hue = 0;
  if (range > 0) {
    if (max === r) hue = ((g - b) / range + 6) % 6;
    else if (max === g) hue = (b - r) / range + 2;
    else hue = (r - g) / range + 4;
  }
  const amount = saturation * Math.min(lightness, 1 - lightness);
  const channel = (offset: number) => {
    const position = (offset + hue * 2) % 12;
    const value = lightness - amount * Math.max(-1, Math.min(position - 3, 9 - position, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

/** Moves the lightness step by step, only as far as the background requires. */
function ensureContrast(hex: string, background: string, contrast: number): string {
  if (getContrast(hex, background) >= contrast) return hex;
  const channels = toChannels(hex);
  const start = (Math.max(...channels) + Math.min(...channels)) / 510;
  const direction = getLuminance(background) > 0.2 ? -0.01 : 0.01;
  for (let lightness = start; lightness > 0 && lightness < 1; lightness += direction) {
    const color = withLightness(hex, lightness);
    if (getContrast(color, background) >= contrast) return color;
  }
  return direction < 0 ? BLACK : WHITE;
}

/** Any colour stays readable: the accent keeps its hue and adapts to the card behind it. */
export function buildCustomColors(hex: string, { card, muted }: CustomSurfaces): CustomColors {
  const accent = ensureContrast(hex.toLowerCase(), card, 1.8);
  return {
    accent,
    ink: getContrast(WHITE, accent) >= getContrast(BLACK, accent) ? WHITE : BLACK,
    text: ensureContrast(accent, muted, 4.6),
  };
}

/** Surfaces of the custom palette in src/palettes.css. */
export const CUSTOM_SURFACES: Record<'light' | 'dark', CustomSurfaces> = {
  light: { card: '#ffffff', muted: '#e9e9e9' },
  dark: { card: '#202020', muted: '#2d2d2d' },
};

export function getCustomVariables(hex: string): Record<string, string> {
  const variables: Record<string, string> = {};
  for (const [mode, surfaces] of Object.entries(CUSTOM_SURFACES)) {
    for (const [name, color] of Object.entries(buildCustomColors(hex, surfaces))) {
      variables[`--custom-${mode}-${name}`] = color;
    }
  }
  return variables;
}

/** Reads a stored choice; anything unexpected falls back to the default one. */
export function parsePaletteChoice(stored: string | null): PaletteChoice {
  try {
    const value = JSON.parse(stored ?? '{}') as Partial<PaletteChoice> | null;
    const custom =
      typeof value?.custom === 'string' && HEX.test(value.custom)
        ? value.custom
        : DEFAULT_CHOICE.custom;
    const known =
      value?.id === CUSTOM_PALETTE_ID || PALETTES.some((palette) => palette.id === value?.id);
    return { id: known ? (value!.id as PaletteId) : DEFAULT_CHOICE.id, custom };
  } catch {
    return DEFAULT_CHOICE;
  }
}

export function loadPaletteChoice(): PaletteChoice {
  try {
    return parsePaletteChoice(localStorage.getItem(STORAGE_KEY));
  } catch {
    return DEFAULT_CHOICE;
  }
}

/** Applies the mode and the palette, then matches the tab icon and the browser bar. */
export function applyAppearance(dark: boolean, choice: PaletteChoice) {
  const root = document.documentElement;
  const variables = getCustomVariables(choice.custom);
  root.dataset.theme = dark ? 'dark' : 'light';
  root.dataset.palette = choice.id;
  for (const [name, color] of Object.entries(variables)) root.style.setProperty(name, color);

  try {
    // index.html reads the variables back before the first paint.
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...choice, variables }));
  } catch {
    // Stockage indisponible : la préférence reste valable pour la session.
  }

  const styles = getComputedStyle(root);
  const read = (name: string) => styles.getPropertyValue(name).trim();
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', read('--surface'));
  const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (icon) {
    const accent = read('--accent');
    const colors = ['--logo-from', '--logo-middle', '--logo-to'].map((name) => read(name) || accent);
    const svg = getLogoSvg(colors, read('--accent-ink'));
    icon.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }
}

/** A V that is also a navigation arrow, folded in the middle and pointing at the destination. */
export const LOGO_SHAPE =
  'M4.6 5.9c0-.7.7-1.2 1.4-.9L12 8l6-3c.7-.3 1.4.2 1.4.9 0 .2 0 .4-.1.6l-6.3 12.6c-.4.8-1.6.8-2 0L4.7 6.5c-.1-.2-.1-.4-.1-.6z';
export const LOGO_FOLD = 'M12 8v11.7c.4 0 .8-.2 1-.6l6.3-12.6c.1-.2.1-.4.1-.6 0-.7-.7-1.2-1.4-.9z';

function getLogoSvg([from, middle, to]: string[], ink: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><linearGradient id="g" x2="1" y2="1"><stop stop-color="${from}"/><stop offset=".48" stop-color="${middle}"/><stop offset="1" stop-color="${to}"/></linearGradient><rect width="24" height="24" rx="7" fill="url(#g)"/><path d="${LOGO_SHAPE}" fill="${ink}"/><path d="${LOGO_FOLD}" fill="${middle}" fill-opacity=".34"/></svg>`;
}
