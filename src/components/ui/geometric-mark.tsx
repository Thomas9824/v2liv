import {
  Bike,
  CalendarDays,
  ChartColumn,
  Clock,
  House,
  ImageUp,
  MapPin,
  Settings,
  Store,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '../../lib/utils';

export type GeometricMarkShape = 'square' | 'circle' | 'pixel';
export type GeometricMarkIcon =
  | 'dashboard'
  | 'analytics'
  | 'net'
  | 'planning'
  | 'courses'
  | 'restaurants'
  | 'map'
  | 'settings'
  | 'run-simple'
  | 'run-double'
  | 'run-triple'
  | 'time'
  | 'image';
export type GeometricMarkSize = 'xs' | 'sm' | 'md' | 'lg';

const ICONS: Partial<Record<GeometricMarkIcon, LucideIcon>> = {
  dashboard: House,
  analytics: ChartColumn,
  net: Wallet,
  planning: CalendarDays,
  courses: Bike,
  restaurants: Store,
  map: MapPin,
  settings: Settings,
  time: Clock,
  image: ImageUp,
};

/** One square per order of the run. */
const RUN_PATTERNS: Partial<Record<GeometricMarkIcon, readonly string[]>> = {
  'run-simple': ['00000', '00000', '00110', '00110', '00000'],
  'run-double': ['00000', '11011', '11011', '00000', '00000'],
  'run-triple': ['00000', '00000', '10101', '10101', '00000'],
};

interface GeometricMarkProps {
  shape?: GeometricMarkShape;
  icon?: GeometricMarkIcon;
  size?: GeometricMarkSize;
  className?: string;
}

export function GeometricMark({
  shape = 'square',
  icon,
  size = 'sm',
  className,
}: GeometricMarkProps) {
  const Icon = icon && ICONS[icon];
  const pattern = icon && RUN_PATTERNS[icon];
  return (
    <span
      aria-hidden="true"
      className={cn(
        'geometric-mark',
        `geometric-mark--${shape}`,
        `geometric-mark--${size}`,
        icon && 'geometric-mark--icon',
        className
      )}
    >
      {Icon && <Icon className="geometric-mark__icon" strokeWidth={1.8} />}
      {pattern && (
        <svg className="geometric-mark__icon" viewBox="0 0 16 16" focusable="false">
          {pattern.map((row, rowIndex) =>
            row.split('').map(
              (pixel, columnIndex) =>
                pixel === '1' && (
                  <rect
                    key={`${rowIndex}-${columnIndex}`}
                    x={1 + columnIndex * 3}
                    y={1 + rowIndex * 3}
                    width="2"
                    height="2"
                    fill="currentColor"
                  />
                )
            )
          )}
        </svg>
      )}
    </span>
  );
}
