import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-[2px] border px-2 py-0.5 text-[10px] font-medium tracking-wide transition-colors tabular-nums',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-[var(--accent)] text-[var(--accent-ink)]',
        secondary: 'border-transparent bg-[var(--surface-muted)] text-[var(--ink-soft)]',
        outline: 'border-[var(--line)] text-[var(--ink-soft)] bg-[var(--surface-raised)]',
        subtle:
          'border-[var(--line)] bg-[var(--surface-muted)] text-[var(--muted)]',
      },
    },
    defaultVariants: {
      variant: 'secondary',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}
