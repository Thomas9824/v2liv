import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { OpenButton, Pill, Tile } from './tile';

export interface TileFigure {
  label: string;
  value: ReactNode;
  pill?: string;
  /** One line under the figure. */
  note?: ReactNode;
  fill?: number;
  onOpen?: () => void;
}

interface Answer {
  label: string;
  value: ReactNode;
  pills: string[];
  openLabel?: string;
  onOpen?: () => void;
}

function AnswerBody({ label, value, pills, openLabel = 'Voir les courses', onOpen, bars }: Answer & { bars?: number[] }) {
  const highest = Math.max(0, ...(bars ?? []));
  return (
    <>
      <div className="flex min-h-9 items-start justify-between gap-3">
        <h2 className="card-title">{label}</h2>
        {onOpen && <OpenButton label={openLabel} onClick={onOpen} />}
      </div>
      <div className="flex items-end justify-between gap-5">
        <div className="min-w-0">
          <p className="answer-value">{value}</p>
          <p className="week-pills">
            {pills.map((pill) => (
              <Pill key={pill}>{pill}</Pill>
            ))}
          </p>
        </div>
        {bars && bars.length > 2 && highest > 0 && (
          <span aria-hidden="true" className="hero-bars">
            {bars.map((bar, index) => (
              <span key={index} style={{ height: `${Math.max(3, (bar / highest) * 100)}%` }} />
            ))}
          </span>
        )}
      </div>
    </>
  );
}

/** The main answer of a page, on the colour of the theme. */
export function HeroCard({ className, ...answer }: Answer & { bars?: number[]; className?: string }) {
  return (
    <section className={cn('key-card surface-card hero-card', className)} aria-label={answer.label}>
      <AnswerBody {...answer} />
    </section>
  );
}

/** A second answer, on the dark card of the theme. */
export function NightCard({ className, ...answer }: Answer & { className?: string }) {
  return (
    <section className={cn('night-card surface-card', className)} aria-label={answer.label}>
      <AnswerBody {...answer} />
    </section>
  );
}

export function FigureTiles({ figures, className }: { figures: TileFigure[]; className?: string }) {
  return (
    <div className={cn('grid grid-cols-2 gap-[var(--bento-gap)]', className)}>
      {figures.map(({ label, value, pill, note, fill, onOpen }) => (
        <Tile
          key={label}
          label={label}
          aside={
            pill && (
              <span className="tile-wide">
                <Pill>{pill}</Pill>
              </span>
            )
          }
          note={note ?? (pill && <span className="tile-narrow">{pill}</span>)}
          fill={fill}
          onClick={onOpen}
        >
          {value}
        </Tile>
      ))}
    </div>
  );
}

interface OverviewProps {
  hero: Answer & { bars?: number[] };
  tiles: TileFigure[];
  night?: Answer;
  /** A list follows: on narrow screens the second answer steps aside to keep it close. */
  compact?: boolean;
}

/** The top of every page, as on the home page: one answer, two figures, a second answer. */
export function Overview({ hero, tiles, night, compact = false }: OverviewProps) {
  return (
    <div className="@container">
      <div className="overview" data-night={Boolean(night)} data-compact={compact}>
        <HeroCard {...hero} />
        <FigureTiles figures={tiles} className="overview-tiles" />
        {night && <NightCard {...night} />}
      </div>
    </div>
  );
}
