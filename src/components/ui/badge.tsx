import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-[5px] border px-2 py-0.5 text-[10px] font-medium tracking-wide transition-colors tabular-nums',
  {
    variants: {
      variant: {
        default: 'dither-dark border-transparent text-zinc-50',
        secondary: 'border-transparent bg-zinc-950/[0.06] text-zinc-600',
        outline: 'border-zinc-950/10 text-zinc-600 bg-white/70',
        subtle:
          'border-zinc-950/[0.06] bg-zinc-50/90 text-zinc-600',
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
