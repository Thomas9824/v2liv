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
