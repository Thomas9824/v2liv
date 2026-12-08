const MAX_PLANNING_DURATION_MINUTES = 12 * 60;

export function getPlanningDuration(
  hours: string,
  minutes: string
): { minutes: number; decimalHours: number } | null {
  if (!/^\d+$/.test(hours) || !/^\d+$/.test(minutes)) return null;

  const parsedHours = Number(hours);
  const parsedMinutes = Number(minutes);
  if (
    parsedHours > 12 ||
    parsedMinutes > 55 ||
    parsedMinutes % 5 !== 0 ||
    (parsedHours === 12 && parsedMinutes !== 0)
  ) {
    return null;
  }

  const totalMinutes = parsedHours * 60 + parsedMinutes;
  if (totalMinutes <= 0 || totalMinutes > MAX_PLANNING_DURATION_MINUTES) {
    return null;
  }

  return {
    minutes: totalMinutes,
    decimalHours: totalMinutes / 60,
  };
}

export function getPlanningDurationParts(decimalHours: number): {
  hours: string;
  minutes: string;
} {
  const roundedMinutes = Number.isFinite(decimalHours)
    ? Math.round((decimalHours * 60) / 5) * 5
    : 0;
  const totalMinutes = Math.min(
    MAX_PLANNING_DURATION_MINUTES,
    Math.max(0, roundedMinutes)
  );

  return {
    hours: String(Math.floor(totalMinutes / 60)),
    minutes: String(totalMinutes % 60),
  };
}
