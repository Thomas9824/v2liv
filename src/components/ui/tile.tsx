import type { ReactNode } from 'react';
import { ArrowUpRight, TrendingDown, TrendingUp } from 'lucide-react';
import { formatNumber } from '../../lib/analytics';
import { cn } from '../../lib/utils';

export function Pill({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <span className="pill" title={title}>
      {children}
    </span>
  );
}

/** A change in percent, with the direction drawn and said. */
export function TrendPill({ value, hint }: { value: number; hint: string }) {
  const Icon = value < 0 ? TrendingDown : TrendingUp;
  return (
    <span className="pill pill--trend" title={hint}>
      <Icon size={13} strokeWidth={2.2} aria-hidden="true" />
      {value > 0 ? '+' : ''}
      {formatNumber(value, 0)} %<span className="sr-only"> {hint}</span>
    </span>
  );
}

/** Opens the page behind a card. */
export function OpenButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className="round-button">
      <ArrowUpRight size={17} strokeWidth={1.8} aria-hidden="true" />
    </button>
  );
}

interface TileProps {
  label: string;
  /** Beside the label: a pill. */
  aside?: ReactNode;
  /** Share of the card that is filled, from 0 to 1. */
  fill?: number;
  /** One line under the figure. */
  note?: ReactNode;
  className?: string;
  /** Without it, the card only informs. */
  onClick?: () => void;
  children: ReactNode;
}

/** A small card with one figure; the whole card opens its detail. */
export function Tile({ label, aside, fill, note, className, onClick, children }: TileProps) {
  const content = (
    <>
      {fill !== undefined && (
        <span aria-hidden="true" className="tile-fill" style={{ width: `${Math.min(1, fill) * 100}%` }} />
      )}
      <span className="tile-head">
        <span className="tile-label">{label}</span>
        {aside}
      </span>
      <span className="block min-w-0">
        <span className="tile-value">{children}</span>
        {note && <span className="tile-note">{note}</span>}
      </span>
    </>
  );
  const classes = cn('tile surface-card', className);
  return onClick ? (
    <button type="button" onClick={onClick} className={classes}>
      {content}
    </button>
  ) : (
    <div className={classes}>{content}</div>
  );
}
