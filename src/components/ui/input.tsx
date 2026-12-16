import * as React from 'react';
import { cn } from '../../lib/utils';

const BOX =
  'flex h-11 w-full min-w-0 max-w-full rounded-lg border border-[var(--field-line)] bg-[var(--field)] px-3 text-base tracking-tight sm:text-xs text-[var(--ink)] transition-colors sm:h-9';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type, ...props }, ref) => {
  // Safari on iPhone gives these two a size of its own, with or without the padding depending on
  // the version: the box around decides, and the field inside has nothing left to add.
  if (type === 'date' || type === 'time') {
    return (
      <span
        className={cn(
          BOX,
          'items-center overflow-hidden focus-within:border-[var(--accent-text)] focus-within:ring-2 focus-within:ring-[var(--accent-text)] has-[:disabled]:opacity-50',
          className
        )}
      >
        <input type={type} ref={ref} className="native-picker" {...props} />
      </span>
    );
  }
  return (
    <input
      type={type}
      ref={ref}
      className={cn(
        BOX,
        'py-1 placeholder:text-[var(--muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-text)] focus-visible:border-[var(--accent-text)] disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      {...props}
    />
  );
});
Input.displayName = 'Input';
