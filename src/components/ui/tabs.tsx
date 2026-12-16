import * as React from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { cn } from '../../lib/utils';

export const Tabs = TabsPrimitive.Root;

/** The highlight slides under the active tab, whatever its width. */
function TabsIndicator() {
  const ref = React.useRef<HTMLSpanElement | null>(null);

  React.useLayoutEffect(() => {
    const indicator = ref.current;
    const list = indicator?.parentElement;
    if (!indicator || !list) return;
    const place = () => {
      const active = list.querySelector<HTMLElement>('[role="tab"][data-state="active"]');
      indicator.style.opacity = active ? '1' : '0';
      if (!active) return;
      indicator.style.width = `${active.offsetWidth}px`;
      indicator.style.transform = `translateX(${active.offsetLeft}px)`;
    };
    place();
    const resize = new ResizeObserver(place);
    resize.observe(list);
    const states = new MutationObserver(place);
    // The tabs themselves change when the phone goes from one section to another.
    states.observe(list, { subtree: true, childList: true, attributeFilter: ['data-state'] });
    return () => {
      resize.disconnect();
      states.disconnect();
    };
  }, []);

  return <span ref={ref} aria-hidden="true" className="segmented-indicator" />;
}

export const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, children, ...props }, ref) => (
  <TabsPrimitive.List
    ref={ref}
    className={cn(
      'segmented-tabs relative flex h-11 w-full items-center sm:inline-flex sm:h-9 sm:w-auto justify-center rounded-pill bg-[var(--track)] p-1 text-[var(--muted)]',
      className
    )}
    {...props}
  >
    <TabsIndicator />
    {children}
  </TabsPrimitive.List>
));
TabsList.displayName = TabsPrimitive.List.displayName;

export const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn(
      'segmented-trigger relative inline-flex flex-1 items-center sm:flex-none justify-center whitespace-nowrap rounded-pill h-full px-3 text-xs font-medium tracking-tight transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-text)] disabled:pointer-events-none disabled:opacity-50 data-[state=inactive]:hover:text-[var(--ink)] data-[state=active]:text-[var(--thumb-ink)] cursor-pointer',
      className
    )}
    {...props}
  />
));
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

export const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    className={cn('mt-3 focus-visible:outline-none', className)}
    {...props}
  />
));
TabsContent.displayName = TabsPrimitive.Content.displayName;
