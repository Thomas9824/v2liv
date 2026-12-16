import { formatCurrency, formatNumber } from '../lib/analytics';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';

interface IncomeSource {
  label: string;
  color: string;
  pay: number;
}

const CENTER = 110;
const RADIUS = 102;
const WEDGE_INNER = 56;
const GAP = 3.5;
/** A small source stays visible. */
const MIN_ANGLE = 3;

const toPoint = (radius: number, angle: number) => {
  const radians = (angle * Math.PI) / 180;
  return `${(CENTER - radius * Math.cos(radians)).toFixed(2)},${(CENTER - radius * Math.sin(radians)).toFixed(2)}`;
};

/** Angles of the half circle, in degrees from the left. */
function getArcs(sources: IncomeSource[], total: number) {
  const free = 180 - GAP * (sources.length - 1) - MIN_ANGLE * sources.length;
  let start = 0;
  return sources.map((source) => {
    const arc = { ...source, start, end: start + MIN_ANGLE + (source.pay / total) * free };
    start = arc.end + GAP;
    return arc;
  });
}

const sumPay = (sources: IncomeSource[]) => sources.reduce((sum, { pay }) => sum + pay, 0);
const formatShare = (pay: number, total: number) => `${formatNumber((pay / total) * 100, 0)} %`;

/** The largest part stands out. Repeats the list beside it, which screen readers use. */
export function HalfGauge({ sources }: { sources: IncomeSource[] }) {
  const total = sumPay(sources);
  if (total <= 0) return null;
  const arcs = getArcs(sources, total);
  const main = arcs.reduce((best, arc) => (arc.pay > best.pay ? arc : best));
  return (
    <div className="relative mx-auto max-w-[17rem]" aria-hidden="true">
      <svg viewBox="0 0 220 116" className="block w-full">
        <path
          fill="var(--surface-muted)"
          d={`M${toPoint(RADIUS - 5, main.start)}A${RADIUS - 5},${RADIUS - 5} 0 0 1 ${toPoint(RADIUS - 5, main.end)}L${toPoint(WEDGE_INNER, main.end)}A${WEDGE_INNER},${WEDGE_INNER} 0 0 0 ${toPoint(WEDGE_INNER, main.start)}z`}
        />
        {arcs.map(({ label, color, start, end }) => (
          <path
            key={label}
            d={`M${toPoint(RADIUS, start)}A${RADIUS},${RADIUS} 0 0 1 ${toPoint(RADIUS, end)}`}
            fill="none"
            stroke={color}
            strokeWidth={3.5}
            strokeLinecap="round"
          />
        ))}
      </svg>
      <p className="absolute inset-x-0 bottom-0 text-center">
        <span className="gauge-value">{formatShare(main.pay, total)}</span>
        <span className="block text-[13px] text-[var(--muted)]">{main.label}</span>
      </p>
    </div>
  );
}

/** Where the money comes from, with every figure. */
export function IncomeGauge({ sources, hideAmounts }: { sources: IncomeSource[]; hideAmounts: boolean }) {
  const shown = sources.filter(({ pay }) => pay > 0);
  const total = sumPay(shown);
  if (total <= 0) return null;

  return (
    <Card>
      <CardHeader className="pb-2 sm:pb-2">
        <CardTitle>Répartition</CardTitle>
      </CardHeader>
      <CardContent>
        <HalfGauge sources={shown} />
        <ul className="mt-5 space-y-2.5 text-[13px] text-[var(--ink)]">
          {shown.map(({ label, color, pay }) => (
            <li key={label} className="flex items-center gap-3">
              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />
              <span className="min-w-0 flex-1 truncate">{label}</span>
              <span className="tabular-nums text-[var(--muted)]">{formatCurrency(pay, hideAmounts)}</span>
              <span className="w-10 text-right tabular-nums">{formatShare(pay, total)}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
