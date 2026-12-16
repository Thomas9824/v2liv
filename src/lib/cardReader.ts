import {
  analyzeCardLayout,
  buildInkMap,
  type Box,
  type InkMap,
} from './cardLayout';
import {
  isExpectedCode,
  normalizeAddress,
  normalizeOrderCode,
  normalizeRestaurant,
  parseCardAmount,
  parseCompletionTime,
  type KnownPrefixes,
} from './ocrText';
import { findPayIssue, isPlausibleTip, hasPayDetail, parsePayDetails, type PayDetails } from './pay';
import type { ExtractedCourse } from './screenshotImport';

const LINE_PADDING = 18;
/** Margins tried in turn until a value has the expected format. */
const RETRY_PADDINGS = [12, LINE_PADDING, 28];
const ACCENT_BAND = 16;

export type LineKind = 'text' | 'code';

/** Reads one line of black text on a white background. */
export type LineRecognizer = (
  image: HTMLCanvasElement,
  kind: LineKind
) => Promise<string>;

/**
 * Accents on capitals can share their rows with the descenders of the line above.
 * Returns the ink just above the line that is not attached to that previous line.
 */
function findDetachedAccents(ink: InkMap, box: Box): Array<[number, number]> {
  const height = Math.min(box.y0, Math.round((ACCENT_BAND * ink.width) / 1179));
  const width = box.x1 - box.x0;
  const top = box.y0 - height;
  const seen = new Uint8Array(width * height);
  const accents: Array<[number, number]> = [];
  const hasInk = (x: number, y: number) =>
    ink.data[(top + y) * ink.width + box.x0 + x] > 40;

  for (let start = 0; start < seen.length; start += 1) {
    if (seen[start] || !hasInk(start % width, Math.floor(start / width))) continue;
    const component = [start];
    let attached = false;
    seen[start] = 1;
    for (let index = 0; index < component.length; index += 1) {
      const x = component[index] % width;
      const y = Math.floor(component[index] / width);
      if (y === 0) attached = true;
      for (const [nextX, nextY] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (nextX < 0 || nextX >= width || nextY < 0 || nextY >= height) continue;
        const next = nextY * width + nextX;
        if (seen[next] || !hasInk(nextX, nextY)) continue;
        seen[next] = 1;
        component.push(next);
      }
    }
    if (attached) continue;
    for (const pixel of component) {
      accents.push([box.x0 + (pixel % width), top + Math.floor(pixel / width)]);
    }
  }
  return accents;
}

export function renderLine(
  ink: InkMap,
  box: Box,
  padding = LINE_PADDING
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = box.x1 - box.x0 + 2 * padding;
  canvas.height = box.y1 - box.y0 + 2 * padding;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Impossible de préparer une ligne de texte.');
  const image = context.createImageData(canvas.width, canvas.height);
  image.data.fill(255);
  const draw = (x: number, y: number) => {
    const offset =
      ((y - box.y0 + padding) * canvas.width + x - box.x0 + padding) * 4;
    if (offset < 0) return;
    const shade = 255 - ink.data[y * ink.width + x];
    image.data[offset] = shade;
    image.data[offset + 1] = shade;
    image.data[offset + 2] = shade;
  };
  for (let y = box.y0; y < box.y1; y += 1) {
    for (let x = box.x0; x < box.x1; x += 1) draw(x, y);
  }
  for (const [x, y] of findDetachedAccents(ink, box)) draw(x, y);
  context.putImageData(image, 0, 0);
  return canvas;
}

export interface CardReading {
  /** Orders read from their code down to their completion time. */
  orders: Omit<ExtractedCourse, 'date' | 'type' | 'distanceKm' | 'gain' | 'pay'>[];
  /** Order whose end is outside the screenshot. */
  cutCode: string | null;
  distanceKm: number | null;
  gain: number | null;
  pay: PayDetails;
  hasHeader: boolean;
  hasFooter: boolean;
}

export async function readCard(
  card: HTMLCanvasElement,
  edges: { top: boolean; bottom: boolean },
  prefixes: KnownPrefixes,
  recognize: LineRecognizer
): Promise<CardReading> {
  const context = card.getContext('2d');
  if (!context) throw new Error('Impossible de lire une carte.');
  const { data } = context.getImageData(0, 0, card.width, card.height);
  const ink = buildInkMap(data, card.width, card.height);
  const layout = analyzeCardLayout(data, ink, !edges.bottom);

  const readLines = async (boxes: Box[]) => {
    const texts: string[] = [];
    for (const box of boxes) {
      texts.push((await recognize(renderLine(ink, box), 'text')).trim());
    }
    return texts;
  };
  const readValue = async <T>(
    box: Box | null | undefined,
    parse: (text: string) => T | null,
    kind: LineKind = 'text'
  ): Promise<T | null> => {
    if (!box) return null;
    for (const padding of RETRY_PADDINGS) {
      const value = parse(await recognize(renderLine(ink, box, padding), kind));
      if (value !== null) return value;
    }
    return null;
  };

  /** Reads the total and its details again with other margins, until they satisfy `accept`. */
  const readPay = async (
    accept: (gain: number | null, pay: PayDetails) => boolean
  ): Promise<{ gain: number | null; pay: PayDetails } | null> => {
    for (const padding of RETRY_PADDINGS) {
      const texts: string[] = [];
      for (const box of layout.gain) {
        texts.push(await recognize(renderLine(ink, box, padding), 'text'));
      }
      const gain = texts.length > 0 ? parseCardAmount(texts[0], '€') : null;
      const pay = parsePayDetails(texts);
      // Every line under the total is a detail: an unread one is a misread one.
      const details = texts.slice(1).every((text) => hasPayDetail(text));
      if (details && accept(gain, pay)) return { gain, pay };
    }
    return null;
  };
  const firstTexts = await readLines(layout.gain);

  const reading: CardReading = {
    orders: [],
    cutCode: null,
    distanceKm: await readValue(layout.distance[0], (text) => parseCardAmount(text, 'km')),
    gain: await readValue(layout.gain[0], (text) => parseCardAmount(text, '€')),
    // Bonus, event and tip already included in the total.
    pay: parsePayDetails(firstTexts),
    hasHeader: layout.hasHeader && edges.top,
    hasFooter: edges.bottom,
  };
  if (layout.hasHeader && reading.distanceKm !== null && reading.gain !== null) {
    reading.hasHeader = true;
  }

  for (const order of layout.orders) {
    const restaurantLines = await readLines(order.restaurant);
    const name = restaurantLines.join(' ');
    const parseCode = (text: string) => normalizeOrderCode(text, name, prefixes);
    // A prefix foreign to the restaurant is probably misread: another margin may settle it.
    const code =
      (await readValue(
        order.code,
        (text) => {
          const parsed = parseCode(text);
          return parsed && isExpectedCode(parsed, name, prefixes) ? parsed : null;
        },
        'code'
      )) ?? (await readValue(order.code, parseCode, 'code'));
    const completedAt = await readValue(order.completedAt, parseCompletionTime);
    if (completedAt === null) {
      // Cut at the bottom, or the tail of an order whose code is above the screenshot.
      if (code) reading.cutCode = code;
      continue;
    }
    reading.orders.push({
      // An unreadable code stays empty so that it is completed by hand, never guessed.
      code: code ?? '',
      restaurant: normalizeRestaurant(restaurantLines),
      restaurantAddress: normalizeAddress(await readLines(order.restaurantAddress)),
      deliveryAddress: normalizeAddress(await readLines(order.deliveryAddress)),
      completedAt,
    });
  }

  // The way runs are paid reveals misread amounts. The first reading stays when no other
  // one is consistent: the import then asks for a check, nothing is made up.
  const { gain, distanceKm } = reading;
  const isWhole = reading.hasHeader && reading.hasFooter && reading.orders.length > 0;
  const isConsistent = (value: number | null, pay: PayDetails) =>
    isWhole && value !== null && distanceKm !== null
      ? findPayIssue({ gain: value, distanceKm, orderCount: reading.orders.length, pay }) === null
      : value === gain && isPlausibleTip(pay.tip, 3);
  if (
    layout.gain.length > 0 &&
    (!isConsistent(gain, reading.pay) || !firstTexts.slice(1).every(hasPayDetail))
  ) {
    const corrected = await readPay(isConsistent);
    if (corrected) Object.assign(reading, corrected);
  }
  return reading;
}
