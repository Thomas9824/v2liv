import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ChartPreferences } from '../lib/chartPreferences';
import { getAxisTicks, getMean, getMedian, getMovingAverage } from '../lib/chartStats';
import { formatNumber } from '../lib/analytics';

const PLOT_TOP = 8;
const X_AXIS_HEIGHT = 28;
const MIN_POINT_WIDTH = 44;
const TOOLTIP_WIDTH = 216;
const TOOLTIP_GAP = 14;
const MEAN_DASH = '6 4';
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

  const [tooltipX, setTooltipX] = useState(0);

  const { points, mean, median, ticks, labels } = useMemo(() => {
    const values = data.map((point) => point.value);
    const averages = getMovingAverage(values);
    return {
      points: data.map((point, index) => ({ ...point, movingAverage: averages[index] })),
      mean: getMean(values),
      median: getMedian(values),
      ticks: getAxisTicks(Math.max(0, ...values)),
      labels: new Map(data.map((point) => [point.id, point.label])),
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

  // Recharts only knows the full chart width: keep the tooltip inside the visible part.
  const placeTooltip = (state: { activeCoordinate?: { x?: number } } | null) => {
    const element = scrollRef.current;
    const x = state?.activeCoordinate?.x;
    if (!element || x === undefined) return;
    const start = element.scrollLeft;
    const end = start + element.clientWidth - TOOLTIP_WIDTH;
    const preferred =
      x + TOOLTIP_GAP <= end ? x + TOOLTIP_GAP : x - TOOLTIP_GAP - TOOLTIP_WIDTH;
    setTooltipX(Math.max(start, Math.min(preferred, end)));
  };

  const formatValue = (value: number) =>
    hideAmounts ? `•• ${unit}` : `${formatNumber(value, 2)} ${unit}`;
  const showMean = preferences.mean && mean !== null;
  const showMedian = preferences.median && median !== null;
  const showMovingAverage =
    preferences.movingAverage && points.some((point) => point.movingAverage !== null);
  const scrollable = width > viewport;

  return (
    <div>
      {(series.length > 1 || showMean || showMedian || showMovingAverage) && (
        <ul className="mb-4 flex flex-wrap gap-x-5 gap-y-1.5 text-[11px] text-[var(--muted)]">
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
              <LineKey color="var(--badge-accent-ink)" />
              Moyenne mobile
            </li>
          )}
        </ul>
      )}

      <div className="flex">
        <div className="relative w-11 shrink-0" style={{ height }} aria-hidden="true">
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute left-0 -translate-y-1/2 text-[11px] tabular-nums text-[var(--muted)]"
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
            tabIndex={scrollable ? 0 : undefined}
            className="chart-scroll"
          >
              {/* No transition: the reduced-motion rule would otherwise animate the width and
                  leave the old one in place when the scroll position is set. */}
              <div style={{ width, height, transitionProperty: 'none' }}>
              {viewport > 0 && (
                <ComposedChart
                  width={width}
                  height={height}
                  data={points}
                  margin={{ top: PLOT_TOP, right: 0, left: 0, bottom: 0 }}
                  onMouseEnter={placeTooltip}
                  onMouseMove={placeTooltip}
                >
                  <CartesianGrid vertical={false} stroke="var(--line)" />
                  <XAxis
                    dataKey="id"
                    height={X_AXIS_HEIGHT}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: 'var(--muted)', fontSize: 11 }}
                    tickFormatter={(id: string) => labels.get(id) ?? id}
                    tickMargin={10}
                  />
                  <YAxis hide domain={[0, max]} ticks={ticks} />
                  <Tooltip
                    position={{ x: tooltipX, y: PLOT_TOP }}
                    wrapperStyle={{ zIndex: 10 }}
                    isAnimationActive={false}
                    cursor={{ stroke: 'var(--muted)', strokeOpacity: 0.35 }}
                    content={({ active, payload }) =>
                      active && payload?.length ? (
                        <div
                          className="surface-card rounded-xl px-3.5 py-2.5 text-xs shadow-[0_12px_32px_rgba(17,17,19,0.12)]"
                          style={{ width: TOOLTIP_WIDTH }}
                        >
                          {renderTooltip(payload[0].payload as T)}
                          {showMovingAverage && payload[0].payload.movingAverage !== null && (
                            <p className="mt-1 flex justify-between gap-4 tabular-nums text-[var(--muted)]">
                              <span>Moyenne mobile</span>
                              {formatValue(payload[0].payload.movingAverage as number)}
                            </p>
                          )}
                        </div>
                      ) : null
                    }
                  />
                  {series.map((item, index) => (
                    <Bar
                      key={item.dataKey}
                      dataKey={item.dataKey}
                      stackId="total"
                      fill={item.color}
                      radius={index === series.length - 1 ? [4, 4, 0, 0] : 0}
                      maxBarSize={20}
                      isAnimationActive={false}
                    />
                  ))}
                  {showMean && (
                    <ReferenceLine y={mean} stroke="var(--ink)" strokeWidth={1.5} strokeDasharray={MEAN_DASH} />
                  )}
                  {showMedian && (
                    <ReferenceLine y={median} stroke="var(--ink)" strokeWidth={1.5} strokeDasharray={MEDIAN_DASH} strokeLinecap="round" />
                  )}
                  {showMovingAverage && (
                    <Line
                      dataKey="movingAverage"
                      type="monotone"
                      stroke="var(--badge-accent-ink)"
                      strokeWidth={2}
                      dot={false}
                      activeDot={false}
                      isAnimationActive={false}
                    />
                  )}
                </ComposedChart>
              )}
              </div>
          </div>
        </div>
      </div>
    </div>
  );
}
