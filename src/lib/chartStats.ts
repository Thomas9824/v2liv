export const MOVING_AVERAGE_WINDOW = 3;

/** Moyenne des périodes travaillées : les valeurs nulles (aucune activité) sont ignorées. */
export function getMean(values: number[]): number | null {
  const worked = values.filter((value) => value > 0);
  if (worked.length === 0) return null;
  return worked.reduce((total, value) => total + value, 0) / worked.length;
}

export function getMedian(values: number[]): number | null {
  const worked = values.filter((value) => value > 0).sort((a, b) => a - b);
  if (worked.length === 0) return null;
  const middle = Math.floor(worked.length / 2);
  return worked.length % 2 === 1
    ? worked[middle]
    : (worked[middle - 1] + worked[middle]) / 2;
}

/** Moyenne glissante sur les `size` dernières périodes ; null tant que la fenêtre est incomplète. */
export function getMovingAverage(
  values: number[],
  size = MOVING_AVERAGE_WINDOW
): (number | null)[] {
  return values.map((_, index) => {
    if (index + 1 < size) return null;
    const slice = values.slice(index + 1 - size, index + 1);
    return slice.reduce((total, value) => total + value, 0) / size;
  });
}

/** Graduations rondes de 0 jusqu'au-dessus du maximum. */
export function getAxisTicks(max: number, intervals = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const rough = max / intervals;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step =
    [1, 2, 2.5, 5, 10].map((n) => n * magnitude).find((n) => n >= rough) ??
    10 * magnitude;
  const count = Math.ceil(max / step);
  return Array.from({ length: count + 1 }, (_, index) =>
    Number((index * step).toFixed(6))
  );
}

interface PathPoint {
  x: number;
  y: number;
}

/** Smooth curve through the points that never overshoots them (monotone cubic). */
export function getSmoothPath(points: PathPoint[]): string {
  if (points.length === 0) return '';
  const start = `M${points[0].x},${points[0].y}`;
  if (points.length < 3) {
    return start + points.slice(1).map(({ x, y }) => `L${x},${y}`).join('');
  }
  const slopes = points.slice(1).map((point, index) => {
    const previous = points[index];
    return (point.y - previous.y) / (point.x - previous.x);
  });
  const tangents = points.map((_, index) => {
    if (index === 0 || index === points.length - 1) return 0;
    const before = slopes[index - 1];
    const after = slopes[index];
    if (before * after <= 0) return 0;
    return (
      Math.sign(before) *
      Math.min(Math.abs(before), Math.abs(after), Math.abs(before + after) / 4) *
      2
    );
  });
  tangents[0] = (3 * slopes[0] - tangents[1]) / 2;
  tangents[points.length - 1] = (3 * slopes[slopes.length - 1] - tangents[points.length - 2]) / 2;

  return (
    start +
    points
      .slice(1)
      .map((point, index) => {
        const previous = points[index];
        const third = (point.x - previous.x) / 3;
        return `C${previous.x + third},${previous.y + third * tangents[index]} ${point.x - third},${point.y - third * tangents[index + 1]} ${point.x},${point.y}`;
      })
      .join('')
  );
}
