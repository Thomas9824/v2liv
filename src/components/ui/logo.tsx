import { useId } from 'react';
import { LOGO_FOLD, LOGO_SHAPE } from '../../lib/palette';
import { cn } from '../../lib/utils';

/** Follows the palette; the same drawing is used for the tab and app icons. */
export function LogoMark({ className }: { className?: string }) {
  const gradient = useId();
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={cn('h-9 w-9 shrink-0', className)}>
      <linearGradient id={gradient} x2="1" y2="1">
        <stop stopColor="var(--logo-from, var(--accent))" />
        <stop offset=".48" stopColor="var(--logo-middle, var(--accent))" />
        <stop offset="1" stopColor="var(--logo-to, var(--accent))" />
      </linearGradient>
      <rect width="24" height="24" rx="7" fill={`url(#${gradient})`} />
      <path d={LOGO_SHAPE} fill="var(--accent-ink)" />
      <path d={LOGO_FOLD} fill="var(--logo-middle, var(--accent))" fillOpacity=".34" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('flex items-center gap-2.5', className)}>
      <LogoMark />
      <span className="logo-name">
        V2Liv
      </span>
    </span>
  );
}
