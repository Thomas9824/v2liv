import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[9px] text-xs font-medium tracking-tight transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-950/15 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--canvas)] disabled:pointer-events-none disabled:opacity-50 cursor-pointer active:translate-y-px',
  {
    variants: {
      variant: {
        default:
          'dither-dark text-zinc-50 shadow-[0_1px_2px_rgba(17,17,17,0.18)] hover:brightness-110',
        outline:
          'border border-zinc-950/10 bg-white/85 text-zinc-900 shadow-[0_1px_1px_rgba(17,17,17,0.03)] hover:bg-white hover:border-zinc-950/16',
        secondary:
          'bg-zinc-950/[0.05] text-zinc-900 hover:bg-zinc-950/[0.08]',
        ghost: 'text-zinc-500 hover:bg-zinc-950/[0.05] hover:text-zinc-950',
      },
      size: {
        default: 'h-8 px-3 py-1.5',
        sm: 'h-7 rounded-md px-2.5 text-[11px]',
        icon: 'h-8 w-8',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
);
Button.displayName = 'Button';
