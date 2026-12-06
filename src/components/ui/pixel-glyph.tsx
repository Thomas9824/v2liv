import { cn } from '../../lib/utils';

export type PixelGlyphName =
  | 'mark'
  | 'dashboard'
  | 'analytics'
  | 'planning'
  | 'restaurants'
  | 'map'
  | 'settings'
  | 'search'
  | 'refresh'
  | 'import'
  | 'export'
  | 'collapse';

const GLYPHS: Record<PixelGlyphName, string[]> = {
  mark: ['1000111', '1000001', '0100001', '0100111', '0100100', '0010100', '0010111'],
  dashboard: ['11111', '10001', '10101', '11011', '11111'],
  analytics: ['00000', '00100', '00100', '10101', '11111'],
  planning: ['11111', '10101', '10101', '10001', '11111'],
  restaurants: ['00100', '01110', '11111', '10101', '11111'],
  map: ['00100', '01110', '11011', '01110', '00100'],
  settings: ['00100', '10101', '01110', '10101', '00100'],
  search: ['01110', '10001', '10001', '01110', '00011'],
  refresh: ['01110', '10001', '10111', '10001', '01110'],
  import: ['00100', '01110', '10101', '00100', '00100'],
  export: ['00100', '00100', '10101', '01110', '00100'],
  collapse: ['10000', '11000', '11100', '11000', '10000'],
};

interface PixelGlyphProps {
  name: PixelGlyphName;
  size?: number;
  className?: string;
}

export function PixelGlyph({
  name,
  size = 18,
  className,
}: PixelGlyphProps) {
  const rows = GLYPHS[name];
  const gap = Math.max(0.5, size / 36);

  return (
    <span
      aria-hidden="true"
      className={cn('inline-grid shrink-0', className)}
      style={{
        width: size,
        height: size,
        gap,
        gridTemplateColumns: `repeat(${rows[0].length}, minmax(0, 1fr))`,
      }}
    >
      {rows.flatMap((row, rowIndex) =>
        [...row].map((pixel, columnIndex) => (
          <span
            key={`${rowIndex}-${columnIndex}`}
            className={pixel === '1' ? 'bg-current' : 'opacity-0'}
          />
        ))
      )}
    </span>
  );
}
