export interface ScreenshotCard {
  canvas: HTMLCanvasElement;
  startY: number;
  endY: number;
}

export interface RedCardSegment {
  startY: number;
  endY: number;
}

export interface ExtractedCourse {
  code: string;
  date: string;
  type: 'Simple' | 'Double' | 'Triple';
  restaurant: string;
  restaurantAddress: string;
  deliveryAddress: string;
  distanceKm: number | null;
  gain: number | null;
  completedAt: string;
}

export function getPerOrderValue(
  displayedValue: number,
  type: ExtractedCourse['type']
): number {
  const orderCount = type === 'Simple' ? 1 : type === 'Double' ? 2 : 3;
  return Number((displayedValue / orderCount).toFixed(8));
}

function isCardRed(data: Uint8ClampedArray, width: number, x: number, y: number) {
  const offset = (y * width + x) * 4;
  const red = data[offset];
  return red > 140 && red - data[offset + 1] > 30 && red - data[offset + 2] > 20;
}

export function findRedCardSegments(
  data: Uint8ClampedArray,
  width: number,
  height: number
): RedCardSegment[] {
  const leftScan = Math.floor(width * 0.02);
  const rightScan = Math.ceil(width * 0.98);
  const sampleStep = 2;
  const minimumRedPixels =
    Math.floor((rightScan - leftScan) / sampleStep) * 0.32;
  const rows: boolean[] = [];

  for (let y = 0; y < height; y += 1) {
    let redPixels = 0;
    for (let x = leftScan; x < rightScan; x += sampleStep) {
      if (isCardRed(data, width, x, y)) redPixels += 1;
    }
    rows.push(redPixels >= minimumRedPixels);
  }

  const segments: RedCardSegment[] = [];
  let startY = -1;
  let gap = 0;
  for (let y = 0; y < rows.length; y += 1) {
    if (rows[y]) {
      if (startY === -1) startY = y;
      gap = 0;
    } else if (startY !== -1) {
      gap += 1;
      if (gap > 4) {
        segments.push({ startY, endY: y - gap + 1 });
        startY = -1;
        gap = 0;
      }
    }
  }
  if (startY !== -1) segments.push({ startY, endY: rows.length });

  return segments.filter(
    ({ startY: top, endY: bottom }) =>
      bottom - top >= Math.max(120, width * 0.14)
  );
}

export async function findRedCards(file: File): Promise<ScreenshotCard[]> {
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
    const cards: ScreenshotCard[] = [];
    for (const segment of findRedCardSegments(
      data,
      canvas.width,
      canvas.height
    )) {
      const { startY: top, endY: bottom } = segment;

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
      if (!hasRoundedTop && !hasRoundedBottom) continue;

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

function getCleanLines(text: string): Array<{ value: string; start: number }> {
  return [...text.matchAll(/[^\r\n]+/g)]
    .map((match) => ({
      value: cleanOcrLine(match[0]),
      start: match.index ?? 0,
    }))
    .filter(({ value }) => value !== '');
}

function extractStreetLine(line: string): string | null {
  const match = line.match(
    /(?:^|[,;]\s*)(\d{1,4}\s*(?:bis|ter|[a-z])?\s+(?:rue|rte|route|avenue|av\.?|ave\.?|boulevard|bd|place|pl\.?|pi\.?|square|sq\.?|chemin|chem\.?|impasse|imp\.?|allée|allee|quai|cours|cr\.?|passage|faubourg|voie|résidence|residence|esplanade|prom\.?|promenade)(?=\s|[.,]|$).*)$/i
  );
  return match?.[1]?.trim() ?? null;
}

function isRestaurantCandidate(line: string): boolean {
  return (
    !/^\d/.test(line) &&
    !/\b(?:livraison|france|historique|km|€)\b/i.test(line)
  );
}

function extractAddresses(lines: string[]) {
  const addresses: Array<{ value: string; start: number; end: number }> = [];
  for (let start = 0; start < lines.length; start += 1) {
    const streetLine = extractStreetLine(lines[start]);
    if (!streetLine) continue;
    const parts = [streetLine];
    let end = start;

    const hasPostalCode = /\b\d{5}\b/.test(lines[start]);
    const hasCountry = /france\b/i.test(lines[start]);
    if (hasPostalCode && !hasCountry) {
      const next = lines[start + 1];
      const afterNext = lines[start + 2];
      if (next && /^france\b/i.test(next)) {
        parts.push(next);
        end = start + 1;
      } else if (
        next &&
        /^[\p{L}][\p{L}'’ -]*$/u.test(next) &&
        afterNext &&
        (isRestaurantCandidate(afterNext) || /^france\b/i.test(afterNext))
      ) {
        parts.push(next);
        end = start + 1;
        if (/^france\b/i.test(afterNext)) {
          parts.push(afterNext);
          end = start + 2;
        }
      }
    } else if (!hasPostalCode && !hasCountry) {
      for (let index = start + 1; index < lines.length; index += 1) {
        const line = lines[index];
        if (
          extractStreetLine(line) ||
          /^#?\s*[A-Z0-9&]{2,6}\s*-\s*[A-Z0-9]{2,6}\b/i.test(line) ||
          /\b(?:livraison terminée|livraison terminee)\b/i.test(line)
        ) {
          break;
        }

        parts.push(line);
        end = index;
        if (/\b\d{5}\b|france\b/i.test(line)) {
          if (/\b\d{5}\b/.test(line) && !/france\b/i.test(line)) {
            const next = lines[index + 1];
            if (next && /^france\b/i.test(next)) {
              parts.push(next);
              end = index + 1;
            }
          }
          break;
        }
      }
    }

    const value = parts
      .join(' ')
      .replace(/\s*,\s*/g, ', ')
      .replace(/\s+/g, ' ')
      .trim();
    if (/\b\d{5}\b|france\b/i.test(value)) {
      addresses.push({ value, start, end });
    }
    start = end;
  }
  return addresses;
}

function parseAmount(value: string | undefined): number | null {
  if (!value) return null;
  const parsed = Number(value.replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}

function parseScreenshotOrder(
  text: string,
  date: string,
  type: ExtractedCourse['type'],
  cardDistance: number | null,
  cardGain: number | null,
  orderDetails?: {
    code: string;
    restaurant: string;
    restaurantAddress: string;
    deliveryAddress: string;
  }
): ExtractedCourse | null {
  const code =
    orderDetails?.code ??
    text.match(/#\s*([A-Z0-9&]{2,6}\s*-\s*[A-Z0-9]{2,6})/i)?.[1];
  if (!code) return null;

  const lines = getCleanLines(text).map(({ value }) => value);
  const addresses = extractAddresses(lines);
  const restaurantAddress =
    orderDetails?.restaurantAddress ?? addresses[0]?.value ?? '';
  const deliveryAddress =
    orderDetails?.deliveryAddress ?? addresses[1]?.value ?? '';
  const restaurantCandidates = orderDetails
    ? []
    : addresses[0]
    ? lines
        .slice(addresses[0].end + 1, addresses[1]?.start ?? lines.length)
        .filter(isRestaurantCandidate)
    : [];
  const restaurant =
    orderDetails?.restaurant ?? restaurantCandidates.at(-1) ?? '';
  const distanceMatch = text.match(/(\d{1,2})\s*[.,:-]\s*(\d{1,2})\s*km\b/i);
  const distance = distanceMatch
    ? `${distanceMatch[1]}.${distanceMatch[2]}`
    : text.match(/(\d{1,2})\s+(\d{1,2})\s*km\b/i)?.slice(1).join('.');
  const gain = text.match(/\+?\s*(\d{1,3}[.,]\d{2})\s*€/i)?.[1];
  const completedAt = text.match(
    /livraison terminée\s*[àa]?\s*(\d{1,2}:\d{2})/i
  )?.[1] ?? '';

  return {
    code: code.replace(/\s+/g, '').toUpperCase(),
    date,
    type,
    restaurant,
    restaurantAddress,
    deliveryAddress,
    distanceKm: parseAmount(distance) ?? cardDistance,
    gain: parseAmount(gain) ?? cardGain,
    completedAt,
  };
}

function extractDistance(text: string): number | null {
  const match = text.match(/(\d{1,2})\s*[.,:-]\s*(\d{1,2})\s*km\b/i);
  const distance = match
    ? `${match[1]}.${match[2]}`
    : text.match(/(\d{1,2})\s+(\d{1,2})\s*km\b/i)?.slice(1).join('.');
  return parseAmount(distance);
}

function extractGain(text: string): number | null {
  const gain = text.match(/\+?\s*(\d{1,3}[.,]\d{2})\s*€/i)?.[1];
  return parseAmount(gain);
}

export function parseScreenshotCards(
  text: string,
  visibleDate: string | null = null
): ExtractedCourse[] {
  const codePattern = /#\s*([A-Z0-9&]{2,6}\s*-\s*[A-Z0-9]{2,6})/gi;
  const codes = [...text.matchAll(codePattern)];
  const date = visibleDate ?? extractDate(text) ?? '';
  const type: ExtractedCourse['type'] =
    codes.length === 1 ? 'Simple' : codes.length === 2 ? 'Double' : 'Triple';
  const cardDistance = extractDistance(text);
  const cardGain = extractGain(text);
  const lines = getCleanLines(text);
  const addresses = extractAddresses(lines.map(({ value }) => value));
  const firstAddressStart =
    addresses.length > 0 ? lines[addresses[0].start]?.start : undefined;
  const codesGroupedAtTop =
    codes.length > 1 &&
    firstAddressStart !== undefined &&
    codes.every((match) => (match.index ?? 0) < firstAddressStart);

  if (codesGroupedAtTop) {
    const cleanLines = lines.map(({ value }) => value);
    return codes.flatMap((match, index) => {
      const restaurantAddress = addresses[index * 2];
      const deliveryAddress = addresses[index * 2 + 1];
      const restaurantCandidates =
        restaurantAddress && deliveryAddress
          ? cleanLines
              .slice(restaurantAddress.end + 1, deliveryAddress.start)
              .filter(isRestaurantCandidate)
          : [];
      const course = parseScreenshotOrder(
        text,
        date,
        type,
        cardDistance,
        cardGain,
        {
          code: match[1].replace(/\s+/g, '').toUpperCase(),
          restaurant: restaurantCandidates.at(-1) ?? '',
          restaurantAddress: restaurantAddress?.value ?? '',
          deliveryAddress: deliveryAddress?.value ?? '',
        }
      );
      return course ? [course] : [];
    });
  }

  return codes.flatMap((match, index) => {
    const start = match.index ?? 0;
    const end = codes[index + 1]?.index ?? text.length;
    const course = parseScreenshotOrder(
      text.slice(start, end),
      date,
      type,
      cardDistance,
      cardGain
    );
    return course ? [course] : [];
  });
}
