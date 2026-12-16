import type { ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { getInitials } from '../../lib/compare';
import { formatLongDay } from '../../lib/display';
import { getDayKey } from '../../lib/analytics';
import { Button } from './button';

interface RowContent {
  /** What the eye lands on first: a date, a rank, a colour. */
  lead?: ReactNode;
  title: ReactNode;
  meta?: ReactNode;
  value?: ReactNode;
  valueMeta?: ReactNode;
  /** An estimate, or a value still to come: lighter than what is real. */
  soft?: boolean;
}

/**
 * Every list of the app reads the same way: what it is on the left, how much on the right, and
 * under each one line of detail.
 */
function RowBody({ lead, title, meta, value, valueMeta, soft }: RowContent) {
  return (
    <>
      {lead}
      <span className="min-w-0 flex-1">
        <span className="row-title">{title}</span>
        {meta && <span className="row-meta">{meta}</span>}
      </span>
      {value && (
        <span className="shrink-0 text-right">
          <span className="row-value" data-soft={soft}>
            {value}
          </span>
          {valueMeta && <span className="row-meta">{valueMeta}</span>}
        </span>
      )}
    </>
  );
}

/** A line that leads somewhere, or only informs when it has no `onClick`. */
export function LinkRow({ onClick, hint, ...content }: RowContent & { onClick?: () => void; hint?: string }) {
  if (!onClick) {
    return (
      <div className="link-row link-row--static">
        <RowBody {...content} />
      </div>
    );
  }
  return (
    <button type="button" title={hint} onClick={onClick} className="link-row group">
      <RowBody {...content} />
      <ChevronRight size={16} strokeWidth={1.8} aria-hidden="true" className="link-row-arrow" />
    </button>
  );
}

/** Phone version of a table row: the essentials on two lines, the rest on tap. */
export function ListRow({ children, ...content }: RowContent & { children: ReactNode }) {
  return (
    <details className="list-row group border-b border-[var(--line)] last:border-0">
      <summary className="flex min-h-[4.25rem] cursor-pointer list-none items-center gap-3 px-4 py-2.5">
        <RowBody {...content} />
        <ChevronDown
          size={16}
          strokeWidth={1.7}
          aria-hidden="true"
          className="shrink-0 text-[var(--muted)] transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="space-y-3 px-4 pb-4">{children}</div>
    </details>
  );
}

/** The date as a landmark: the day of the month stands out when scanning a list. */
export function DateTile({ date }: { date: Date }) {
  return (
    <span className="date-tile" data-today={getDayKey(date) === getDayKey(new Date())}>
      <span className="sr-only">{formatLongDay(date)}, </span>
      <span aria-hidden="true" className="date-tile-day">
        {date.getDate()}
      </span>
      <span aria-hidden="true" className="date-tile-month">
        {date.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '')}
      </span>
    </span>
  );
}

/** Stands for a restaurant. Its name is always written beside. */
export function InitialsTile({ name }: { name: string }) {
  return (
    <span aria-hidden="true" className="initials-tile">
      {getInitials(name)}
    </span>
  );
}

/** Rank in a list. */
export function Rank({ value }: { value: number }) {
  return (
    <span className="rank" data-top={value <= 3}>
      {value}
    </span>
  );
}

/** Splits a card in two or three parts, more quietly than its title. */
export function RowsHeading({ children }: { children: ReactNode }) {
  return <h4 className="rows-heading">{children}</h4>;
}

export function ListDetails({ items }: { items: { label: string; value: ReactNode; wide?: boolean }[] }) {
  return (
    <dl className="surface-inset grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl p-3.5 text-[13px]">
      {items.map((item) => (
        <div key={item.label} className={item.wide ? 'col-span-2 min-w-0' : 'min-w-0'}>
          <dt className="text-xs text-[var(--muted)]">{item.label}</dt>
          <dd className="mt-0.5 break-words tabular-nums text-[var(--ink)]">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ListGroupHeader({ label, detail }: { label: ReactNode; detail?: ReactNode }) {
  return (
    <div className="group-band flex items-baseline justify-between gap-3 border-y border-[var(--line)] px-4 py-2.5 text-[13px]">
      <h4 className="font-semibold first-letter:uppercase text-[var(--ink)]">{label}</h4>
      <span className="shrink-0 tabular-nums text-[var(--muted)]">{detail}</span>
    </div>
  );
}

interface LoadMoreProps {
  visible: number;
  total: number;
  step: number;
  noun: string;
  onMore: () => void;
}

export function LoadMore({ visible, total, step, noun, onMore }: LoadMoreProps) {
  if (total === 0) return null;
  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t border-[var(--line)] px-5 py-4 text-xs text-[var(--muted)] sm:flex-row">
      <p className="tabular-nums" aria-live="polite">
        {Math.min(visible, total).toLocaleString('fr-FR')} sur {total.toLocaleString('fr-FR')} {noun}
      </p>
      {visible < total && (
        <Button type="button" variant="outline" onClick={onMore} className="w-full sm:w-auto">
          Afficher {Math.min(step, total - visible)} de plus
        </Button>
      )}
    </div>
  );
}
