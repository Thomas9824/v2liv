import { buildInkMap, findColumns, findRows } from './cardLayout';
import { readCard, renderLine, type LineRecognizer } from './cardReader';
import { parseDayHeader, type KnownPrefixes } from './ocrText';
import type { ScreenshotItem, ScreenshotReading } from './screenshotAssembly';
import { findRedCardSegments, getRoundedCardEdges } from './screenshotImport';

const REFERENCE_WIDTH = 1179;
/** Day separators sit at the left margin, below the title bar. */
const DAY_ZONE = { x0: 45, x1: 420, top: 335 };
const DAY_HEIGHT: [number, number] = [22, 60];

function getPixels(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Impossible de lire cette image.');
  return context.getImageData(0, 0, canvas.width, canvas.height).data;
}

function crop(source: HTMLCanvasElement, startY: number, endY: number) {
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = endY - startY;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Impossible de découper une carte.');
  context.drawImage(source, 0, -startY);
  return canvas;
}

export async function readScreenshot(
  file: File,
  prefixes: KnownPrefixes,
  recognize: LineRecognizer
): Promise<ScreenshotReading> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  // Messaging apps shrink screenshots: thin lines vanish unless they are brought back to size.
  const enlarge = Math.max(1, REFERENCE_WIDTH / bitmap.width);
  canvas.width = Math.round(bitmap.width * enlarge);
  canvas.height = Math.round(bitmap.height * enlarge);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Impossible de lire cette image.');
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const { width, height } = canvas;
  const pixels = getPixels(canvas);
  const segments = findRedCardSegments(pixels, width, height);
  const items: Array<{ y: number; item: ScreenshotItem }> = [];

  for (const { startY, endY } of segments) {
    const edges = getRoundedCardEdges(
      pixels,
      width,
      startY,
      endY,
      Math.floor(width * 0.02),
      Math.ceil(width * 0.98)
    );
    const card = await readCard(
      crop(canvas, startY, endY),
      edges,
      prefixes,
      recognize
    );
    items.push({ y: startY, item: { kind: 'card', card } });
  }

  const scale = width / REFERENCE_WIDTH;
  const ink = buildInkMap(pixels, width, height);
  const x0 = Math.round(DAY_ZONE.x0 * scale);
  const x1 = Math.round(DAY_ZONE.x1 * scale);
  let from = Math.round(DAY_ZONE.top * scale);
  for (const { startY, endY } of [...segments, { startY: height, endY: height }]) {
    for (const [y0, y1] of findRows(ink, x0, x1, from, Math.max(from, startY))) {
      const rowHeight = (y1 - y0) / scale;
      const columns = findColumns(ink, x0, x1, y0, y1);
      if (!columns || rowHeight < DAY_HEIGHT[0] || rowHeight > DAY_HEIGHT[1]) continue;
      const box = { x0: columns[0], x1: columns[1], y0, y1 };
      const date = parseDayHeader(await recognize(renderLine(ink, box), 'text'));
      if (date) items.push({ y: y0, item: { kind: 'day', date } });
    }
    from = Math.max(from, endY);
  }

  return {
    name: file.name,
    items: items.sort((left, right) => left.y - right.y).map(({ item }) => item),
  };
}
