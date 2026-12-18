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
import { buildServiceStats } from '../lib/services';
import { ExtrasSection } from './analytics/ExtrasSection';
import { LeversSection } from './analytics/LeversSection';
import { RecordsSection } from './analytics/RecordsSection';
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

  useEffect(() => {
    const onHashChange = () => {
      if (!window.location.hash.startsWith('#/analytics')) return;
      setSection(readSection(window.location.hash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // On a phone the sections scroll sideways: the open one is always brought into view.
  const navRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('[role="tab"][data-state="active"]');
    if (!nav || !active) return;
    nav.scrollTo({ left: active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2, behavior: 'smooth' });
  }, [section]);

  const shifts = useMemo(() => {
    const dates = new Set(runs.map((run) => run.date));
    return splitPlanningByDate(planning).realized.filter((shift) => dates.has(shift.Date));
  }, [runs, planning]);
  const days = useMemo(() => buildPeriodSummaries(runs, shifts, 'day'), [runs, shifts]);
  const worked = useMemo(() => buildWorkedDays(runs, shifts), [runs, shifts]);
  const services = useMemo(() => buildServiceStats(runs, worked), [runs, worked]);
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
    records: <RecordsSection runs={runs} shifts={shifts} services={services} hideAmounts={hideAmounts} />,
    leviers: <LeversSection services={services} hideAmounts={hideAmounts} />,
    creneaux: <ShiftsSection runs={runs} shifts={shifts} {...comparison} />,
    evolution: <TrendsSection services={services} days={days} weekdays={weekdays} records={records} {...charts} />,
    pourboires: <ExtrasSection runs={runs} days={days} {...charts} />,
    trajets: <RunsSection runs={runs} days={days} records={records} hideAmounts={hideAmounts} />,
  };

  return (
    <Tabs value={section} onValueChange={(value) => openSection(value as AnalyticsSection)}>
      <div className="analytics-nav sticky z-10 -mx-3 px-3 pb-2 pt-1 sm:-mx-5 sm:px-5">
        <div ref={navRef} className="scrollbar-none overflow-x-auto rounded-pill">
        <TabsList aria-label="Sections de l’analyse" className="w-max min-w-full sm:h-10 sm:min-w-0">
          {ANALYTICS_SECTIONS.map(({ id, label }) => (
            <TabsTrigger key={id} value={id} className="flex-none px-3.5 sm:px-4">
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        </div>
      </div>
      {/* Only the open section is mounted. */}
      <TabsContent key={section} value={section} className="section-enter mt-1 pb-2">
        {content[section]}
      </TabsContent>
    </Tabs>
  );
}
