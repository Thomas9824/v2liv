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
      'flex h-11 w-full rounded-[9px] border border-zinc-950/10 bg-white/85 px-3 py-1 text-xs tracking-tight shadow-[0_1px_1px_rgba(17,17,17,0.03)] transition-colors placeholder:text-zinc-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-950/12 focus-visible:border-zinc-950/20 disabled:cursor-not-allowed disabled:opacity-50 sm:h-8',
      className
    )}
    {...props}
  />
));
Input.displayName = 'Input';
