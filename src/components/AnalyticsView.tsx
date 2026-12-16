import { useEffect, useMemo, useRef, useState } from 'react';
import type { DeliveryRun, PeriodGranularity, PlanningEntry } from '../types/database';
import {
  buildPeriodSummaries,
  buildWeekdayStats,
  computeAnalyticsRecords,
  splitPlanningByDate,
} from '../lib/analytics';
import type { ChartPreferences } from '../lib/chartPreferences';
import { buildWorkedDays, type Metric } from '../lib/insights';
import { ExtrasSection } from './analytics/ExtrasSection';
import { RunsSection } from './analytics/RunsSection';
import { ShiftsSection } from './analytics/ShiftsSection';
import { SummarySection } from './analytics/SummarySection';
import { TrendsSection } from './analytics/TrendsSection';
import { buildPeriodPoints } from './analytics/periods';
import {
  ANALYTICS_SECTIONS,
  openSection,
  readSection,
  type AnalyticsSection,
} from './analytics/sections';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';

interface AnalyticsViewProps {
  runs: DeliveryRun[];
  planning: PlanningEntry[];
  hideAmounts: boolean;
  chartPreferences: ChartPreferences;
}

export function AnalyticsView({ runs, planning, hideAmounts, chartPreferences }: AnalyticsViewProps) {
  const [section, setSection] = useState(() => readSection(window.location.hash));
  const [granularity, setGranularity] = useState<PeriodGranularity>('month');
  const [metric, setMetric] = useState<Metric>('payPerHour');
  const topRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onHashChange = () => {
      if (!window.location.hash.startsWith('#/analytics')) return;
      setSection(readSection(window.location.hash));
      // The page scrolls on a phone, the content elsewhere.
      topRef.current?.closest('main')?.scrollTo({ top: 0 });
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const shifts = useMemo(() => {
    const dates = new Set(runs.map((run) => run.date));
    return splitPlanningByDate(planning).realized.filter((shift) => dates.has(shift.Date));
  }, [runs, planning]);
  const days = useMemo(() => buildPeriodSummaries(runs, shifts, 'day'), [runs, shifts]);
  const worked = useMemo(() => buildWorkedDays(runs, shifts), [runs, shifts]);
  const weekdays = useMemo(() => buildWeekdayStats(runs, shifts), [runs, shifts]);
  const records = useMemo(() => computeAnalyticsRecords(runs, days), [runs, days]);
  const points = useMemo(
    () =>
      buildPeriodPoints(
        buildPeriodSummaries(runs, shifts, granularity),
        granularity,
        chartPreferences.scroll
      ),
    [runs, shifts, granularity, chartPreferences.scroll]
  );

  const charts = {
    points,
    granularity,
    onGranularityChange: setGranularity,
    chartPreferences,
    hideAmounts,
  };
  const comparison = { days, worked, metric, onMetricChange: setMetric, hideAmounts };
  const content = {
    resume: <SummarySection runs={runs} shifts={shifts} {...comparison} />,
    creneaux: <ShiftsSection shifts={shifts} {...comparison} />,
    evolution: <TrendsSection weekdays={weekdays} records={records} {...charts} />,
    pourboires: <ExtrasSection runs={runs} days={days} {...charts} />,
    trajets: <RunsSection runs={runs} records={records} hideAmounts={hideAmounts} />,
  };

  return (
    <Tabs value={section} onValueChange={(value) => openSection(value as AnalyticsSection)}>
      <div ref={topRef} />
      <div className="analytics-nav sticky z-10 -mx-3 px-3 pb-2 pt-1 sm:-mx-5 sm:px-5">
        <TabsList aria-label="Sections d’Analytics" className="sm:h-10">
          {ANALYTICS_SECTIONS.map(({ id, label }) => (
            <TabsTrigger key={id} value={id} className="px-1 max-[374px]:px-0 max-[374px]:text-2xs sm:px-4">
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      {/* Only the open section is mounted. */}
      <TabsContent value={section} className="mt-1 pb-2">
        {content[section]}
      </TabsContent>
    </Tabs>
  );
}
