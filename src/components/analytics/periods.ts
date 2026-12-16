import type { PeriodGranularity, PeriodSummary } from '../../types/database';

export interface PeriodPoint {
  id: string;
  label: string;
  subLabel: string;
  hourlyRate: number;
  totalPay: number;
  hours: number;
  tips: number;
  bonuses: number;
}

/** Without side scrolling, only the latest days or weeks fit in a chart. */
export function buildPeriodPoints(
  summaries: PeriodSummary[],
  granularity: PeriodGranularity,
  scroll: boolean
): PeriodPoint[] {
  const visible =
    scroll || granularity === 'month' || granularity === 'year'
      ? summaries
      : summaries.slice(granularity === 'day' ? -21 : -16);
  return visible.map((summary) => ({
    id: summary.key,
    label: summary.label,
    subLabel: summary.subLabel,
    hourlyRate: summary.hourlyRate,
    totalPay: summary.totalPay,
    hours: summary.hoursWorked,
    tips: summary.tips,
    bonuses: summary.bonuses,
  }));
}
