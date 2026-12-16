import { formatCurrency } from '../lib/analytics';
import { cn } from '../lib/utils';

interface PayExtrasProps {
  tip: number | null | undefined;
  bonus: number | null | undefined;
  hideAmounts: boolean;
  className?: string;
}

/** Tip and bonus already included in a gain. Renders nothing when there is none. */
export function PayExtras({ tip, bonus, hideAmounts, className }: PayExtrasProps) {
  const parts = [
    tip ? `Pourboire ${formatCurrency(tip, hideAmounts)}` : null,
    bonus ? `Prime ${formatCurrency(bonus, hideAmounts)}` : null,
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return (
    <span className={cn('block text-2xs font-normal tabular-nums text-[var(--muted)]', className)}>
      {parts.join(' · ')}
    </span>
  );
}
