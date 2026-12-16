import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-pill text-xs font-medium tracking-tight transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-text)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--canvas)] disabled:pointer-events-none disabled:opacity-50 cursor-pointer active:translate-y-px',
  {
    variants: {
      variant: {
        default:
          'bg-[var(--pop)] text-[var(--pop-ink)] hover:bg-[color-mix(in_srgb,var(--pop)_88%,var(--pop-ink))]',
        outline:
          'border border-[var(--field-line)] bg-[var(--field)] text-[var(--ink)] hover:bg-[var(--surface-muted)]',
        secondary:
          'bg-[var(--surface-muted)] text-[var(--ink)] hover:bg-[var(--line)]',
        ghost: 'text-[var(--muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]',
      },
      size: {
        default: 'h-11 px-4 py-1.5 sm:h-9',
        sm: 'h-11 px-3.5 text-xs sm:h-8 sm:px-3 sm:text-2xs',
        icon: 'h-11 w-11 sm:h-8 sm:w-8',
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
