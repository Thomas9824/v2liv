import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import type { ChartPreferences } from '../lib/chartPreferences';
import {
  getAxisTicks,
  getMean,
  getMedian,
  getMovingAverage,
  getSmoothPath,
} from '../lib/chartStats';
import { formatNumber } from '../lib/analytics';

const PLOT_TOP = 8;
const X_AXIS_HEIGHT = 28;
const MIN_POINT_WIDTH = 44;
const TOOLTIP_WIDTH = 216;
const TOOLTIP_GAP = 14;
const MAX_BAR_WIDTH = 20;
const BAR_RADIUS = 4;
const LABEL_CHARACTER_WIDTH = 7;
const LABEL_GAP = 8;
const LABEL_OFFSET = 16;
const MEAN_DASH = '6 4';
const HALO = { stroke: 'var(--surface-raised)', strokeWidth: 4.5 };
const MEDIAN_DASH = '1.5 4';

export interface ChartPoint {
  id: string;
  label: string;
  /** Total of the stacked series: basis for the mean, median and moving average. */
  value: number;
}

interface ChartSeries {
  dataKey: string;
  label: string;
  color: string;
}

interface PeriodBarChartProps<T extends ChartPoint> {
  data: T[];
  series: ChartSeries[];
  unit: string;
  height: number;
  hideAmounts: boolean;
  preferences: ChartPreferences;
  ariaLabel: string;
  renderTooltip: (point: T) => ReactNode;
}

function getBarPath(x: number, top: number, width: number, height: number, rounded: boolean) {
  const radius = rounded ? Math.min(BAR_RADIUS, height, width / 2) : 0;
  return `M${x},${top + height}v${radius - height}q0,${-radius} ${radius},${-radius}h${width - 2 * radius}q${radius},0 ${radius},${radius}v${height - radius}z`;
}

function LineKey({ dash, color }: { dash?: string; color: string }) {
  return (
    <svg width="16" height="6" aria-hidden="true">
      <line x1="0" x2="16" y1="3" y2="3" stroke={color} strokeWidth="2" strokeDasharray={dash} />
    </svg>
  );
}

export function PeriodBarChart<T extends ChartPoint>({
  data,
  series,
  unit,
  height,
  hideAmounts,
  preferences,
  ariaLabel,
  renderTooltip,
}: PeriodBarChartProps<T>) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState(0);

  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [tooltipX, setTooltipX] = useState(0);

  const { averages, mean, median, ticks } = useMemo(() => {
    const values = data.map((point) => point.value);
    return {
      averages: getMovingAverage(values),
      mean: getMean(values),
      median: getMedian(values),
      ticks: getAxisTicks(Math.max(0, ...values)),
    };
  }, [data]);

  const max = ticks[ticks.length - 1];
  const width = preferences.scroll
    ? Math.max(viewport, data.length * MIN_POINT_WIDTH)
    : viewport;

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      setViewport(Math.floor(entry.contentRect.width));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Open on the most recent period.
  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    element.scrollLeft = element.scrollWidth;
  }, [width, data]);

  // The data may change under the pointer.
  useEffect(() => setActiveIndex(null), [data]);

  const band = data.length > 0 ? width / data.length : 0;
  const plotHeight = height - PLOT_TOP - X_AXIS_HEIGHT;
  const plotBottom = PLOT_TOP + plotHeight;

  /** The tooltip stays inside the visible part of the chart. */
  const activate = (index: number) => {
    const element = scrollRef.current;
    if (!element || data.length === 0) return;
    const next = Math.max(0, Math.min(index, data.length - 1));
    const x = (next + 0.5) * band;
    const start = element.scrollLeft;
    const end = start + element.clientWidth - TOOLTIP_WIDTH;
    const preferred =
      x + TOOLTIP_GAP <= end ? x + TOOLTIP_GAP : x - TOOLTIP_GAP - TOOLTIP_WIDTH;
    setTooltipX(Math.max(start, Math.min(preferred, end)));
    setActiveIndex(next);
  };

  const activateAt = (clientX: number) => {
    const element = scrollRef.current;
    if (!element || band === 0) return;
    const x = clientX - element.getBoundingClientRect().left + element.scrollLeft;
    activate(Math.floor(x / band));
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && activeIndex !== null) {
      event.stopPropagation();
      setActiveIndex(null);
      return;
    }
    const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    const element = scrollRef.current;
    if (!step || !element) return;
    event.preventDefault();
    const next = Math.max(0, Math.min((activeIndex ?? data.length) + step, data.length - 1));
    const left = next * band;
    if (left < element.scrollLeft) element.scrollLeft = left;
    else if (left + band > element.scrollLeft + element.clientWidth) {
      element.scrollLeft = left + band - element.clientWidth;
    }
    activate(next);
  };

  const formatValue = (value: number) =>
    hideAmounts ? `•• ${unit}` : `${formatNumber(value, 2)} ${unit}`;
  const showMean = preferences.mean && mean !== null;
  const showMedian = preferences.median && median !== null;
  const showMovingAverage =
    preferences.movingAverage && averages.some((average) => average !== null);
  const activeAverage = activeIndex === null ? null : averages[activeIndex];
  const activePoint = activeIndex === null ? undefined : data[activeIndex];

  // Drawn once: moving the pointer only moves the tooltip.
  const plot = useMemo(() => {
    const toY = (value: number) => PLOT_TOP + (1 - value / max) * plotHeight;
    const barWidth = Math.min(MAX_BAR_WIDTH, band * 0.8);
    const labelWidth =
      Math.max(0, ...data.map((point) => point.label.length)) * LABEL_CHARACTER_WIDTH + LABEL_GAP;
    const labelStep = band > 0 ? Math.max(1, Math.ceil(labelWidth / band)) : 1;
    const averagePath = getSmoothPath(
      averages.flatMap((average, index) =>
        average === null ? [] : [{ x: (index + 0.5) * band, y: toY(average) }]
      )
    );
    const drawLevel = (value: number, dash: string, cap?: 'round') => (
      <>
        {/* A halo keeps the lines readable over bars of any colour. */}
        <line x1={0} x2={width} y1={toY(value)} y2={toY(value)} {...HALO} />
        <line
          x1={0}
          x2={width}
          y1={toY(value)}
          y2={toY(value)}
          stroke="var(--ink)"
          strokeWidth={1.5}
          strokeDasharray={dash}
          strokeLinecap={cap}
        />
      </>
    );

    return (
      <>
        {ticks.map((tick) => (
          <line key={tick} x1={0} x2={width} y1={toY(tick)} y2={toY(tick)} stroke="var(--line)" />
        ))}
        {data.map((point, index) => {
          const x = (index + 0.5) * band - barWidth / 2;
          const values = series.map(({ dataKey }) =>
            Math.max(0, Number((point as unknown as Record<string, unknown>)[dataKey]) || 0)
          );
          const last = values.reduce((found, value, position) => (value > 0 ? position : found), -1);
          let total = 0;
          return (
            <g key={point.id}>
              {values.map((value, position) => {
                if (value === 0) return null;
                const bottom = toY(total);
                total += value;
                const top = toY(total);
                return (
                  <path
                    key={series[position].dataKey}
                    d={getBarPath(x, top, barWidth, bottom - top, position === last)}
                    fill={series[position].color}
                  />
                );
              })}
              {(data.length - 1 - index) % labelStep === 0 && (
                <text
                  x={(index + 0.5) * band}
                  y={plotBottom + LABEL_OFFSET}
                  dy="0.71em"
                  textAnchor="middle"
                  fontSize={12}
                  fill="var(--muted)"
                >
                  {point.label}
                </text>
              )}
            </g>
          );
        })}
        {showMovingAverage && <path d={averagePath} fill="none" {...HALO} />}
        {showMean && drawLevel(mean, MEAN_DASH)}
        {showMedian && drawLevel(median, MEDIAN_DASH, 'round')}
        {showMovingAverage && (
          <path d={averagePath} fill="none" stroke="var(--accent-text)" strokeWidth={2} />
        )}
      </>
    );
  }, [
    data, series, averages, ticks, max, width, band, plotHeight, plotBottom,
    mean, median, showMean, showMedian, showMovingAverage,
  ]);

  return (
    <div>
      {(series.length > 1 || showMean || showMedian || showMovingAverage) && (
        <ul className="mb-4 flex flex-wrap gap-x-5 gap-y-1.5 text-2xs text-[var(--muted)]">
          {series.length > 1 &&
            series.map((item) => (
              <li key={item.dataKey} className="flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-[2px]"
                  style={{ backgroundColor: item.color }}
                />
                {item.label}
              </li>
            ))}
          {showMean && (
            <li className="flex items-center gap-1.5">
              <LineKey dash={MEAN_DASH} color="var(--ink)" />
              Moyenne
              <span className="tabular-nums text-[var(--ink)]">{formatValue(mean)}</span>
            </li>
          )}
          {showMedian && (
            <li className="flex items-center gap-1.5">
              <LineKey dash={MEDIAN_DASH} color="var(--ink)" />
              Médiane
              <span className="tabular-nums text-[var(--ink)]">{formatValue(median)}</span>
            </li>
          )}
          {showMovingAverage && (
            <li className="flex items-center gap-1.5">
              <LineKey color="var(--accent-text)" />
              Moyenne mobile
            </li>
          )}
        </ul>
      )}

      <div className="flex">
        <div className="relative w-12 shrink-0" style={{ height }} aria-hidden="true">
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute left-0 -translate-y-1/2 whitespace-nowrap text-2xs tabular-nums text-[var(--muted)]"
              style={{
                top: PLOT_TOP + (1 - tick / max) * (height - PLOT_TOP - X_AXIS_HEIGHT),
              }}
            >
              {hideAmounts ? '••' : `${tick.toLocaleString('fr-FR')} €`}
            </span>
          ))}
        </div>

        <div className="relative min-w-0 flex-1">
          <div
            ref={scrollRef}
            role="region"
            aria-label={ariaLabel}
            tabIndex={0}
            className="chart-scroll"
            onMouseMove={(event) => activateAt(event.clientX)}
            onMouseLeave={() => setActiveIndex(null)}
            onTouchMove={(event) => activateAt(event.touches[0].clientX)}
            onKeyDown={handleKeyDown}
            onBlur={() => setActiveIndex(null)}
          >
            {/* No transition: the reduced-motion rule would otherwise animate the width and
                leave the old one in place when the scroll position is set. */}
            <div className="relative" style={{ width, height, transitionProperty: 'none' }}>
              {viewport > 0 && (
                <svg width={width} height={height} className="block" aria-hidden="true">
                  {activeIndex !== null && (
                    <line
                      x1={(activeIndex + 0.5) * band}
                      x2={(activeIndex + 0.5) * band}
                      y1={PLOT_TOP}
                      y2={plotBottom}
                      stroke="var(--muted)"
                      strokeOpacity={0.35}
                    />
                  )}
                  {plot}
                </svg>
              )}
              {activePoint && (
                <div
                  role="status"
                  className="surface-card pointer-events-none absolute z-10 rounded-xl px-3.5 py-2.5 text-xs shadow-[0_12px_32px_rgba(17,17,19,0.12)]"
                  style={{ width: TOOLTIP_WIDTH, left: tooltipX, top: PLOT_TOP, transitionProperty: 'none' }}
                >
                  {renderTooltip(activePoint)}
                  {showMovingAverage && activeAverage !== null && (
                    <p className="mt-1 flex justify-between gap-4 tabular-nums text-[var(--muted)]">
                      <span>Moyenne mobile</span>
                      {formatValue(activeAverage)}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
