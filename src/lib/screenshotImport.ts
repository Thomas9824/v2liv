import type { PayDetails } from './pay';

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
  pay: PayDetails;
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

/** A side without rounded corners is cut by the edge of the screenshot. */
export function getRoundedCardEdges(
  data: Uint8ClampedArray,
  width: number,
  startY: number,
  endY: number,
  leftScan: number,
  rightScan: number
): { top: boolean; bottom: boolean } {
  const middleY = Math.floor((startY + endY) / 2);
  let left = leftScan;
  let right = rightScan - 1;
  while (left < right && !isCardRed(data, width, left, middleY)) left += 1;
  while (right > left && !isCardRed(data, width, right, middleY)) right -= 1;
  if (left === right) return { top: false, bottom: false };

  const cornerInset = Math.max(3, Math.round((right - left) * 0.01));
  const areCornersCut = (y: number) =>
    !isCardRed(data, width, left + cornerInset, y) &&
    !isCardRed(data, width, right - cornerInset, y);
  return { top: areCornersCut(startY), bottom: areCornersCut(endY - 1) };
}
