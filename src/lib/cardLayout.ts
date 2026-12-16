/**
 * Geometry of a delivery card. Every screenshot shares the same layout, so each
 * piece of text is identified by its position instead of by its wording.
 * Coordinates are expressed for a 1179 px wide screenshot and scaled.
 */
const REFERENCE_WIDTH = 1179;
const TEXT_LEFT = 150;
const TEXT_RIGHT = 1112;
const LABEL_LEFT = 90;
const ICON_GAP: [number, number] = [138, 150];
const DISTANCE_ZONE: [number, number] = [185, 480];
const GAIN_ZONE: [number, number] = [480, TEXT_RIGHT];
const LINE_PITCH = 54;
/** Lines of a paragraph are 54 px apart, paragraphs 72 px. */
const BLOCK_PITCH = 64;
const MIN_LINE_HEIGHT = 18;
const PIN_ZONE: [number, number] = [92, 137];
const MIN_PIN_HEIGHT = 25;
const PIN_TOLERANCE = 18;
/** Pins fade when the card is pressed, they are never less blue than this. */
const MIN_PIN_BLUE = 40;
const BUTTON_RUN = 90;
const BUTTON_MARGIN = 22;
const INK = 110;
const FAINT_LINE_GAP = 7;
const FAINT_LINE_MAX_Y = 280;
const FAINT_LINE_MARGIN = 60;
/** Sum of two channels: far below what the eye sees, above the noise of a flat card. */
const FAINT_LINE_CONTRAST = 6;

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Text intensity: 0 = card background, 255 = white text. */
export interface InkMap {
  data: Uint8Array;
  width: number;
  height: number;
}

interface CardLine extends Box {
  /** Starts at the card margin (order code, completion time) instead of after an icon. */
  label: boolean;
}

export type PinKind = 'restaurant' | 'delivery';

export interface Pin {
  kind: PinKind;
  centerY: number;
}

export interface OrderLayout {
  code: Box;
  restaurantAddress: Box[];
  restaurant: Box[];
  deliveryAddress: Box[];
  completedAt: Box | null;
}

export interface CardLayout {
  /** False when the top of the card is scrolled out of the screenshot or covered. */
  hasHeader: boolean;
  distance: Box[];
  gain: Box[];
  orders: OrderLayout[];
}

/** Keeps white text only: the red shades and the teal/blue pins have a dark channel. */
export function buildInkMap(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): InkMap {
  const data = new Uint8Array(width * height);
  for (let index = 0; index < data.length; index += 1) {
    const offset = index * 4;
    const lightness = Math.min(rgba[offset], rgba[offset + 1], rgba[offset + 2]);
    data[index] = Math.max(0, Math.min(255, ((lightness - 75) * 255) / 163));
  }
  return { data, width, height };
}

export function findRows(ink: InkMap, x0: number, x1: number, y0: number, y1: number) {
  const rows: Array<[number, number]> = [];
  let start = -1;
  for (let y = y0; y <= y1; y += 1) {
    let filled = false;
    if (y < y1) {
      for (let x = x0; x < x1 && !filled; x += 1) {
        filled = ink.data[y * ink.width + x] > INK;
      }
    }
    if (filled && start === -1) start = y;
    if (!filled && start !== -1) {
      rows.push([start, y]);
      start = -1;
    }
  }
  return rows;
}

function hasInk(ink: InkMap, x0: number, x1: number, y0: number, y1: number) {
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      if (ink.data[y * ink.width + x] > INK) return true;
    }
  }
  return false;
}

export function findColumns(ink: InkMap, x0: number, x1: number, y0: number, y1: number) {
  let left = -1;
  let right = -1;
  for (let x = x0; x < x1; x += 1) {
    if (!hasInk(ink, x, x + 1, y0, y1)) continue;
    if (left === -1) left = x;
    right = x + 1;
  }
  return left === -1 ? null : ([left, right] as const);
}

/** Merges accents and dots back into their line, and splits lines that touch. */
function normalizeRows(rows: Array<[number, number]>, scale: number) {
  const merged: Array<[number, number]> = [];
  for (const [start, end] of rows) {
    const previous = merged.at(-1);
    const small =
      end - start < MIN_LINE_HEIGHT * scale ||
      (previous && previous[1] - previous[0] < MIN_LINE_HEIGHT * scale);
    if (previous && small && end - previous[0] <= LINE_PITCH * scale) {
      previous[1] = end;
    } else {
      merged.push([start, end]);
    }
  }
  return merged.flatMap(([start, end]) => {
    if (end - start < MIN_LINE_HEIGHT * scale) return [];
    const count = Math.max(1, Math.round((end - start) / (LINE_PITCH * scale)));
    const height = (end - start) / count;
    return Array.from({ length: count }, (_, index): [number, number] => [
      Math.round(start + index * height),
      Math.round(start + (index + 1) * height),
    ]);
  });
}

/** The round warning button floats over the text area: no glyph has runs that long. */
function eraseButtons(ink: InkMap, scale: number) {
  const minRun = BUTTON_RUN * scale;
  const margin = Math.round(BUTTON_MARGIN * scale);
  const buttons: Box[] = [];
  for (let y = 0; y < ink.height; y += 1) {
    let start = -1;
    for (let x = Math.round(TEXT_LEFT * scale); x <= ink.width; x += 1) {
      const solid = x < ink.width && ink.data[y * ink.width + x] > 200;
      if (solid && start === -1) start = x;
      if (solid || start === -1) continue;
      if (x - start >= minRun) {
        const last = buttons.at(-1);
        // The warning sign interrupts the runs in the middle of the button.
        if (last && y - last.y1 < minRun) {
          last.x0 = Math.min(last.x0, start);
          last.x1 = Math.max(last.x1, x);
          last.y1 = y;
        } else {
          buttons.push({ x0: start, x1: x, y0: y, y1: y });
        }
      }
      start = -1;
    }
  }
  for (const { x0, x1, y0, y1 } of buttons) {
    for (let y = Math.max(0, y0 - margin); y < Math.min(ink.height, y1 + margin); y += 1) {
      ink.data.fill(0, y * ink.width + x0 - margin, y * ink.width + Math.min(ink.width, x1 + margin));
    }
  }
}

function findSeparator(ink: InkMap, scale: number): number | null {
  const x0 = Math.round(120 * scale);
  const x1 = Math.round(1060 * scale);
  for (let y = Math.round(60 * scale); y < ink.height; y += 1) {
    let filled = 0;
    for (let x = x0; x < x1; x += 4) {
      if (ink.data[y * ink.width + x] > 25) filled += 4;
    }
    if (filled > (x1 - x0) * 0.9) return y;
  }
  return null;
}

/**
 * The line fades into the card on a shrunken screenshot. It stays the only row that is lighter
 * than what surrounds it over the whole width of the card.
 */
function findFaintSeparator(
  rgba: Uint8ClampedArray,
  ink: InkMap,
  scale: number,
  isCutBelow: boolean
): number | null {
  const x0 = Math.round(120 * scale);
  const x1 = Math.round(1060 * scale);
  const gap = Math.round(FAINT_LINE_GAP * scale);
  const lightness = (x: number, y: number) => {
    const offset = (y * ink.width + x) * 4;
    return rgba[offset + 1] + rgba[offset + 2];
  };
  let best: { y: number; contrast: number } | null = null;
  // The header ends near the top: lower down, the shadow under the card looks like a line too.
  const last = Math.min(FAINT_LINE_MAX_Y, ink.height / scale - (isCutBelow ? FAINT_LINE_GAP + 1 : FAINT_LINE_MARGIN)) * scale;
  for (let y = Math.round(60 * scale); y < last; y += 1) {
    let lighter = 0;
    let count = 0;
    let contrast = 0;
    for (let x = x0; x < x1; x += 4) {
      const difference = lightness(x, y) - Math.max(lightness(x, y - gap), lightness(x, y + gap));
      count += 1;
      contrast += difference;
      if (difference > FAINT_LINE_CONTRAST) lighter += 1;
    }
    if (lighter > count * 0.9) {
      if (!best || contrast > best.contrast) best = { y, contrast };
    } else if (best) {
      break;
    }
  }
  return best?.y ?? null;
}

/** The teal pin marks the restaurant address, the blue one the delivery address. */
function findPins(rgba: Uint8ClampedArray, ink: InkMap, scale: number): Pin[] {
  const x0 = Math.round(PIN_ZONE[0] * scale);
  const x1 = Math.round(PIN_ZONE[1] * scale);
  const pins: Pin[] = [];
  let start = -1;
  let teal = 0;
  let blue = 0;
  for (let y = 0; y <= ink.height; y += 1) {
    let colored = 0;
    for (let x = x0; y < ink.height && x < x1; x += 1) {
      const offset = (y * ink.width + x) * 4;
      const red = rgba[offset];
      if (rgba[offset + 2] - red < MIN_PIN_BLUE) continue;
      colored += 1;
      if (rgba[offset + 1] >= rgba[offset + 2]) teal += 1;
      else blue += 1;
    }
    if (colored > 0 && start === -1) start = y;
    if (colored === 0 && start !== -1) {
      if (y - start >= MIN_PIN_HEIGHT * scale) {
        pins.push({
          kind: teal > blue ? 'restaurant' : 'delivery',
          centerY: (start + y) / 2,
        });
      }
      start = -1;
      teal = 0;
      blue = 0;
    }
  }
  return pins;
}

const centerOf = (box: Box) => (box.y0 + box.y1) / 2;

/** Pins are vertically centred on their address: find the lines they cover. */
function findAddressLines(
  lines: CardLine[],
  pin: Pin | undefined,
  scale: number,
  from = 0
) {
  if (!pin) return null;
  let best: { start: number; end: number; error: number } | null = null;
  const startsBlock = (index: number) =>
    index === 0 ||
    centerOf(lines[index]) - centerOf(lines[index - 1]) >= BLOCK_PITCH * scale;
  for (let start = from; start < lines.length; start += 1) {
    if (!startsBlock(start)) continue;
    for (let end = start + 1; end <= lines.length; end += 1) {
      if (end > start + 1 && startsBlock(end - 1)) break;
      const center = (centerOf(lines[start]) + centerOf(lines[end - 1])) / 2;
      const error = Math.abs(center - pin.centerY);
      if (error < PIN_TOLERANCE * scale && (!best || error < best.error)) {
        best = { start, end, error };
      }
    }
  }
  return best;
}

function groupOrders(lines: CardLine[], pins: Pin[], scale: number): OrderLayout[] {
  const orders: OrderLayout[] = [];
  let code: CardLine | null = null;
  let body: CardLine[] = [];

  const flush = (completedAt: CardLine | null) => {
    if (code) {
      const from = code.y0;
      const to = completedAt?.y0 ?? Infinity;
      const own = pins.filter(({ centerY }) => centerY > from && centerY < to);
      const pickup = findAddressLines(
        body,
        own.find(({ kind }) => kind === 'restaurant'),
        scale
      );
      const dropoff = findAddressLines(
        body,
        own.find(({ kind }) => kind === 'delivery'),
        scale,
        pickup?.end
      );
      orders.push({
        code,
        restaurantAddress: pickup ? body.slice(pickup.start, pickup.end) : [],
        restaurant: pickup ? body.slice(pickup.end, dropoff?.start) : [],
        deliveryAddress: dropoff ? body.slice(dropoff.start, dropoff.end) : [],
        completedAt,
      });
    }
    code = null;
    body = [];
  };

  for (const line of lines) {
    if (!line.label) {
      body.push(line);
    } else if (code === null || body.length === 0) {
      flush(null);
      code = line;
    } else {
      flush(line);
    }
  }
  flush(null);
  return orders;
}

export function analyzeCardLayout(
  rgba: Uint8ClampedArray,
  ink: InkMap,
  /** The card goes on below the screenshot: there is no border to skip. */
  isCutBelow = false
): CardLayout {
  const scale = ink.width / REFERENCE_WIDTH;
  const at = (value: number) => Math.round(value * scale);
  eraseButtons(ink, scale);
  const separator = findSeparator(ink, scale) ?? findFaintSeparator(rgba, ink, scale, isCutBelow);
  const readZone = ([left, right]: [number, number]): Box[] => {
    if (separator === null) return [];
    return normalizeRows(
      findRows(ink, at(left), at(right), at(12), separator - at(4)),
      scale
    ).flatMap(([y0, y1]) => {
      // Header text sliding under the title bar is cut: its digits cannot be trusted.
      if (y0 <= at(12)) return [];
      const columns = findColumns(ink, at(left), at(right), y0, y1);
      return columns ? [{ x0: columns[0], x1: columns[1], y0, y1 }] : [];
    });
  };

  const bottom = ink.height - (isCutBelow ? 1 : at(10));
  const lines = normalizeRows(
    findRows(ink, at(TEXT_LEFT), at(TEXT_RIGHT), separator === null ? 0 : separator + at(8), isCutBelow ? ink.height : bottom),
    scale
  ).flatMap(([y0, y1]): CardLine[] => {
    // Glyphs cut by the edge of the screenshot cannot be trusted.
    if (y0 === 0 || y1 >= bottom) return [];
    const label = hasInk(ink, at(ICON_GAP[0]), at(ICON_GAP[1]), y0, y1);
    const columns = findColumns(
      ink,
      at(label ? LABEL_LEFT : TEXT_LEFT),
      at(TEXT_RIGHT),
      y0,
      y1
    );
    return columns ? [{ x0: columns[0], x1: columns[1], y0, y1, label }] : [];
  });

  return {
    hasHeader: separator !== null,
    distance: readZone(DISTANCE_ZONE),
    gain: readZone(GAIN_ZONE),
    orders: groupOrders(lines, findPins(rgba, ink, scale), scale),
  };
}
