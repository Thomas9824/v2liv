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
      'flex h-11 w-full rounded-[3px] border border-[var(--line)] bg-[var(--surface-raised)] px-3 py-1 text-xs tracking-tight text-[var(--ink)] transition-colors placeholder:text-[var(--muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-strong)] focus-visible:border-[var(--accent-strong)] disabled:cursor-not-allowed disabled:opacity-50 sm:h-8',
      className
    )}
    {...props}
  />
));
Input.displayName = 'Input';
