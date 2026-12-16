import { cn } from '../../lib/utils';

interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
}

export function Switch({ checked, onCheckedChange, label }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        // The invisible margin gives fingers a 44px target.
        "relative h-6 w-10 shrink-0 cursor-pointer rounded-full transition-colors after:absolute after:-inset-2.5 after:content-['']",
        checked ? 'bg-[var(--accent)]' : 'bg-[color-mix(in_srgb,var(--ink)_22%,transparent)]'
      )}
    >
      <span
        className={cn(
          'absolute left-0.5 top-0.5 h-5 w-5 rounded-full transition-[transform,background-color]',
          checked ? 'translate-x-4 bg-[var(--accent-ink)]' : 'bg-[#fff]'
        )}
      />
    </button>
  );
}
