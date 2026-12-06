export interface ScreenshotCard {
  canvas: HTMLCanvasElement;
  startY: number;
  endY: number;
}

export interface ExtractedCourse {
  code: string;
  date: string;
  restaurant: string;
  restaurantAddress: string;
  deliveryAddress: string;
  distanceKm: number | null;
  gain: number | null;
  completedAt: string;
}

function isCardRed(data: Uint8ClampedArray, width: number, x: number, y: number) {
  const offset = (y * width + x) * 4;
  const red = data[offset];
  return red > 140 && red - data[offset + 1] > 30 && red - data[offset + 2] > 20;
}

export async function findCompleteRedCards(file: File): Promise<ScreenshotCard[]> {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Impossible de lire cette image.');
    context.drawImage(bitmap, 0, 0);

    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const leftScan = Math.floor(canvas.width * 0.02);
    const rightScan = Math.ceil(canvas.width * 0.98);
    const sampleStep = 2;
    const minimumRedPixels =
      Math.floor((rightScan - leftScan) / sampleStep) * 0.32;
    const rows: boolean[] = [];

    for (let y = 0; y < canvas.height; y += 1) {
      let redPixels = 0;
      for (let x = leftScan; x < rightScan; x += sampleStep) {
        if (isCardRed(data, canvas.width, x, y)) redPixels += 1;
      }
      rows.push(redPixels >= minimumRedPixels);
    }

    const segments: Array<{ startY: number; endY: number }> = [];
    let startY = -1;
    let gap = 0;
    for (let y = 0; y < rows.length; y += 1) {
      if (rows[y]) {
        if (startY === -1) startY = y;
        gap = 0;
      } else if (startY !== -1) {
        gap += 1;
        if (gap > 4) {
          const endY = y - gap + 1;
          segments.push({ startY, endY });
          startY = -1;
          gap = 0;
        }
      }
    }
    if (startY !== -1) segments.push({ startY, endY: rows.length });

    const cards: ScreenshotCard[] = [];
    for (const segment of segments) {
      const { startY: top, endY: bottom } = segment;
      if (
        top === 0 ||
        bottom >= canvas.height ||
        bottom - top < Math.max(120, canvas.width * 0.14)
      ) {
        continue;
      }

      const middleY = Math.floor((top + bottom) / 2);
      let left = leftScan;
      let right = rightScan - 1;
      while (left < right && !isCardRed(data, canvas.width, left, middleY)) {
        left += 1;
      }
      while (right > left && !isCardRed(data, canvas.width, right, middleY)) {
        right -= 1;
      }

      const cornerInset = Math.max(3, Math.round((right - left) * 0.01));
      const hasRoundedTop =
        !isCardRed(data, canvas.width, left + cornerInset, top) &&
        !isCardRed(data, canvas.width, right - cornerInset, top);
      const hasRoundedBottom =
        !isCardRed(data, canvas.width, left + cornerInset, bottom - 1) &&
        !isCardRed(data, canvas.width, right - cornerInset, bottom - 1);
      if (!hasRoundedTop || !hasRoundedBottom) continue;

      const crop = document.createElement('canvas');
      crop.width = canvas.width;
      crop.height = bottom - top;
      const cropContext = crop.getContext('2d');
      if (!cropContext) throw new Error('Impossible de découper une carte.');
      cropContext.drawImage(
        canvas,
        0,
        top,
        canvas.width,
        crop.height,
        0,
        0,
        crop.width,
        crop.height
      );
      cards.push({ canvas: crop, startY: top, endY: bottom });
    }

    return cards;
  } finally {
    bitmap.close();
  }
}

export function extractDate(text: string): string | null {
  const match = text.match(/\b(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{2,4})\b/);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const rawYear = Number(match[3]);
  const year = rawYear < 100 ? 2000 + rawYear : rawYear;
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
}

function cleanOcrLine(line: string): string {
  return line
    .replace(/^[^0-9A-Za-zÀ-ÿ]+/u, '')
    .replace(/^[A-Z]{1,2}\s+(?=\d{1,4}\s)/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isStreetLine(line: string): boolean {
  return /^\d{1,4}\s*(?:bis|ter)?\s+(?:rue|rte|route|avenue|av\.?|boulevard|bd|place|pl\.?|chemin|chem\.?|impasse|allée|allee|quai|cours|passage|square|faubourg|voie|résidence|residence)(?=\s|[.,]|$)/i.test(
    line
  );
}

function extractAddresses(lines: string[]) {
  const addresses: Array<{ value: string; start: number; end: number }> = [];
  for (let start = 0; start < lines.length; start += 1) {
    if (!isStreetLine(lines[start])) continue;
    const parts = [lines[start]];
    let end = start;

    for (let index = start + 1; index < lines.length; index += 1) {
      const line = lines[index];
      if (isStreetLine(line)) break;
      if (/\b\d{5}\b/.test(line) || /^france\b/i.test(line)) {
        parts.push(line);
        end = index;
        if (/\b\d{5}\b/.test(line) && !/france\b/i.test(line)) {
          const next = lines[index + 1];
          if (next && /^france\b/i.test(next)) {
            parts.push(next);
            end = index + 1;
          }
        }
        break;
      }
      if (/\b(?:livraison terminée|livraison terminee)\b/i.test(line)) break;
      parts.push(line);
      end = index;
    }

    const value = parts
      .join(' ')
      .replace(/\s*,\s*/g, ', ')
      .replace(/\s+/g, ' ')
      .trim();
    if (/\b\d{5}\b/.test(value)) addresses.push({ value, start, end });
    start = end;
  }
  return addresses;
}

function parseAmount(value: string | undefined): number | null {
  if (!value) return null;
  const parsed = Number(value.replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseScreenshotCard(
  text: string,
  visibleDate: string | null = null
): ExtractedCourse | null {
  const code = text.match(/#\s*([A-Z0-9]{2,6}\s*-\s*[A-Z0-9]{2,6})/i)?.[1];
  if (!code) return null;

  const lines = text
    .split(/\r?\n/)
    .map(cleanOcrLine)
    .filter(Boolean);
  const addresses = extractAddresses(lines);
  const restaurantAddress = addresses[0]?.value ?? '';
  const deliveryAddress = addresses[1]?.value ?? '';
  const restaurant = addresses[0]
    ? lines
        .slice(addresses[0].end + 1, addresses[1]?.start ?? lines.length)
        .find(
          (line) =>
            !/^\d/.test(line) &&
            !/\b(?:livraison|france|historique|km|€)\b/i.test(line)
        ) ?? ''
    : '';
  const distanceMatch = text.match(/(\d{1,2})\s*[.,-]\s*(\d{1,2})\s*km\b/i);
  const distance = distanceMatch
    ? `${distanceMatch[1]}.${distanceMatch[2]}`
    : text.match(/(\d{1,2})\s+(\d{1,2})\s*km\b/i)?.slice(1).join('.');
  const gain = text.match(/\+?\s*(\d{1,3}[.,]\d{2})\s*€/i)?.[1];
  const completedAt = text.match(
    /livraison terminée\s*[àa]?\s*(\d{1,2}:\d{2})/i
  )?.[1] ?? '';

  return {
    code: code.replace(/\s+/g, '').toUpperCase(),
    date: visibleDate ?? extractDate(text) ?? '',
    restaurant,
    restaurantAddress,
    deliveryAddress,
    distanceKm: parseAmount(distance),
    gain: parseAmount(gain),
    completedAt,
  };
}
