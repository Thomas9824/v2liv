import * as React from 'react';
import { cn } from '../../lib/utils';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type, ...props }, ref) => (
  <input
    type={type}
    ref={ref}
    className={cn(
      'flex h-11 w-full min-w-0 max-w-full rounded-lg border border-[var(--line)] bg-[var(--surface-raised)] px-3 py-1 text-base tracking-tight sm:text-xs text-[var(--ink)] transition-colors placeholder:text-[var(--muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-text)] focus-visible:border-[var(--accent-text)] disabled:cursor-not-allowed disabled:opacity-50 sm:h-9',
      className
    )}
    {...props}
  />
));
Input.displayName = 'Input';
