import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

const badgeVariants = cva(
  'inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-2xs font-medium transition-colors tabular-nums',
  {
    variants: {
      variant: {
        default: 'border-[color-mix(in_srgb,var(--accent-text)_45%,transparent)] text-[var(--accent-text)]',
        secondary: 'border-transparent bg-[var(--surface-muted)] text-[var(--ink-soft)]',
        outline: 'border-[var(--line)] text-[var(--ink-soft)]',
        subtle:
          'border-transparent px-0 text-[var(--ink-soft)]',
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
