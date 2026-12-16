import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from './button';

interface ListRowProps {
  title: ReactNode;
  meta: ReactNode;
  value: ReactNode;
  valueMeta?: ReactNode;
  children: ReactNode;
}

/** Phone version of a table row: the essentials on two lines, the rest on tap. */
export function ListRow({ title, meta, value, valueMeta, children }: ListRowProps) {
  return (
    <details className="list-row group border-b border-[var(--line)] last:border-0">
      <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium first-letter:uppercase text-[var(--ink)]">{title}</p>
          <p className="mt-0.5 truncate text-xs tabular-nums text-[var(--muted)]">{meta}</p>
        </div>
        <div className="shrink-0 text-right tabular-nums">
          <p className="text-sm font-semibold text-[var(--ink)]">{value}</p>
          {valueMeta && <p className="mt-0.5 text-xs text-[var(--muted)]">{valueMeta}</p>}
        </div>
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
    <div className="surface-inset flex items-baseline justify-between gap-3 border-y border-[var(--line)] px-4 py-2 text-xs">
      <h4 className="font-medium first-letter:uppercase text-[var(--ink-soft)]">{label}</h4>
      <span className="tabular-nums text-[var(--muted)]">{detail}</span>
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
