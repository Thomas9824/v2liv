import { cn } from '../../lib/utils';

export type GeometricMarkShape = 'square' | 'circle' | 'pixel';
export type GeometricMarkIcon =
  | 'dashboard'
  | 'analytics'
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
export type GeometricMarkSize = 'xs' | 'sm' | 'md';

const ICON_PATTERNS: Record<GeometricMarkIcon, readonly string[]> = {
  dashboard: ['11011', '11011', '00000', '11011', '11011'],
  analytics: ['00001', '00001', '00101', '00101', '10101'],
  planning: ['01010', '11111', '10101', '10101', '11111'],
  courses: ['00100', '01110', '11111', '00100', '00100'],
  restaurants: ['01110', '10001', '10101', '10001', '01110'],
  map: ['01110', '10001', '10101', '01110', '00100'],
  settings: ['00100', '10101', '01110', '10101', '00100'],
  'run-simple': ['00000', '00000', '00110', '00110', '00000'],
  'run-double': ['00000', '11011', '11011', '00000', '00000'],
  'run-triple': ['00000', '00000', '10101', '10101', '00000'],
  time: ['01110', '10001', '10101', '10011', '01110'],
  image: ['11111', '10001', '10101', '10011', '11111'],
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
      {icon && (
        <svg className="geometric-mark__icon" viewBox="0 0 16 16" focusable="false">
          {ICON_PATTERNS[icon].map((row, rowIndex) =>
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
