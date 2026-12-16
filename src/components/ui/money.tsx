import { cn } from '../../lib/utils';

const EUROS = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });

/** Below, the cents are part of what one reads: 3,38 € is not 3 €. */
const QUIET_CENTS_FROM = 100;

/** Large amount: the euros carry the reading, the cents step back. */
export function Money({
  value,
  hide,
  className,
}: {
  value: number;
  hide: boolean;
  className?: string;
}) {
  if (hide) return <span className={cn('money', className)}>•••• €</span>;
  if (Math.abs(value) < QUIET_CENTS_FROM) {
    return <span className={cn('money', className)}>{EUROS.format(value)}</span>;
  }
  const parts = EUROS.formatToParts(value);
  const split = parts.findIndex(({ type }) => type === 'decimal');
  const join = (list: typeof parts) => list.map((part) => part.value).join('');
  return (
    <span className={cn('money', className)}>
      {join(parts.slice(0, split))}
      <span className="money-cents">{join(parts.slice(split))}</span>
    </span>
  );
}
