import * as React from 'react';
import * as CheckboxPrimitive from '@radix-ui/react-checkbox';
import { Check } from 'lucide-react';
import { cn } from '../../lib/utils';

export const Checkbox = React.forwardRef<
  React.ElementRef<typeof CheckboxPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>
>(({ className, ...props }, ref) => (
  <CheckboxPrimitive.Root
    ref={ref}
    className={cn(
      'peer h-3.5 w-3.5 shrink-0 rounded-[4px] border border-[var(--line)] shadow-[0_1px_1px_rgba(17,17,19,0.04)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-hot-soft)] disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-[var(--accent-checkbox-bg)] data-[state=checked]:bg-[var(--accent-checkbox-bg)] data-[state=checked]:text-[var(--accent-checkbox-ink)] cursor-pointer',
      className
    )}
    {...props}
  >
    <CheckboxPrimitive.Indicator className="flex items-center justify-center text-current">
      <Check className="h-3 w-3 stroke-[2.5]" />
    </CheckboxPrimitive.Indicator>
  </CheckboxPrimitive.Root>
));
Checkbox.displayName = CheckboxPrimitive.Root.displayName;
