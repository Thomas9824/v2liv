import { LOGO_ROUTE, LOGO_STOP } from '../../lib/palette';
import { cn } from '../../lib/utils';

/** Follows the palette; the same drawing is used for the tab and app icons. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={cn('h-8 w-8 shrink-0', className)}>
      <rect width="24" height="24" rx="7" fill="var(--accent)" />
      <path
        d={LOGO_ROUTE}
        fill="none"
        stroke="var(--accent-ink)"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle {...LOGO_STOP} fill="var(--accent-ink)" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('flex items-center gap-2.5', className)}>
      <LogoMark />
      <span className="text-[17px] font-semibold tracking-[-0.035em] text-[var(--ink)]">
        V2Liv
      </span>
    </span>
  );
}
