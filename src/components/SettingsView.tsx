import { useState, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import type { ThemePreference } from '../App';
import { CUSTOM_PALETTE_ID, PALETTES, type PaletteChoice } from '../lib/palette';
import type { ChartPreferences } from '../lib/chartPreferences';
import { HOURLY_BASE_RATE, formatNumber } from '../lib/analytics';
import { cn } from '../lib/utils';
import { getRegimeLabel } from '../lib/net';
import { MOVING_AVERAGE_WINDOW } from '../lib/chartStats';
import { TaxProfileDialog } from './TaxProfileDialog';
import type { Finances } from './useFinances';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Switch } from './ui/switch';
import { Pill } from './ui/tile';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';

interface SettingsViewProps {
  email: string;
  theme: ThemePreference;
  onThemeChange: (theme: ThemePreference) => void;
  palette: PaletteChoice;
  onPaletteChange: (palette: PaletteChoice) => void;
  hideAmounts: boolean;
  onHideAmountsChange: (hide: boolean) => void;
  chartPreferences: ChartPreferences;
  onChartPreferencesChange: (preferences: ChartPreferences) => void;
  lastSync: Date | null;
  refreshing: boolean;
  onRefresh: () => void;
  onExport: () => void;
  canExport: boolean;
  onSignOut: () => void;
  finances: Finances;
  onNotice: (text: string) => void;
}

const CHART_OPTIONS: { key: keyof ChartPreferences; label: string; hint?: string }[] = [
  { key: 'mean', label: 'Moyenne' },
  { key: 'median', label: 'Médiane' },
  {
    key: 'movingAverage',
    label: 'Moyenne mobile',
    hint: `${MOVING_AVERAGE_WINDOW} périodes`,
  },
  { key: 'scroll', label: 'Défilement latéral', hint: 'Tout l’historique' },
];

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-13 items-center justify-between gap-4 text-[13px]">
      <p className="min-w-0 truncate font-medium text-[var(--ink)]">
        {label}
        {hint && <span className="ml-2 font-normal text-[var(--muted)]">{hint}</span>}
      </p>
      {children}
    </div>
  );
}

const PALETTE_GROUPS = [
  { label: 'De caractère', palettes: PALETTES.filter(({ group }) => group === 'De caractère') },
  {
    label: 'Sobres',
    palettes: [
      ...PALETTES.filter(({ group }) => group === 'Sobres'),
      { id: CUSTOM_PALETTE_ID, label: 'Sur mesure' } as const,
    ],
  },
];

/** A miniature of the app, drawn with the palette's own variables. */
function PalettePreview({ id, label, checked }: { id: string; label: string; checked: boolean }) {
  return (
    <>
      <span
        data-palette={id}
        aria-hidden="true"
        className={cn(
          'flex h-[72px] w-full gap-1.5 rounded-xl bg-[var(--rail)] p-1.5 ring-offset-2 ring-offset-[var(--surface-raised)] peer-focus-visible:ring-4',
          checked && 'ring-2'
        )}
      >
        <span className="flex flex-1 flex-col justify-between rounded-lg bg-[var(--key)] p-1.5">
          <span className="h-1 w-4 rounded-full bg-[var(--key-ink)] opacity-60" />
          <span className="font-display text-lg leading-none text-[var(--key-ink)] [font-stretch:var(--figure-stretch)] [font-weight:var(--figure-weight)]">
            24€
          </span>
        </span>
        <span className="flex flex-1 items-end justify-center gap-1 rounded-lg bg-[var(--surface-raised)] p-1.5">
          {[60, 100, 78].map((height) => (
            <span
              key={height}
              className="flex w-1.5 flex-col overflow-hidden rounded-t-[2px]"
              style={{ height: `${height}%` }}
            >
              <span className="flex-[3] bg-[var(--chart-accent)]" />
              <span className="flex-[2] bg-[var(--chart-base)]" />
            </span>
          ))}
        </span>
      </span>
      <span
        className={cn(
          'flex items-center gap-1 text-xs',
          checked ? 'font-medium text-[var(--ink)]' : 'text-[var(--muted)]'
        )}
      >
        {checked && <Check size={13} strokeWidth={2.5} aria-hidden="true" />}
        {label}
      </span>
    </>
  );
}

function PalettePicker({
  value,
  onChange,
}: {
  value: PaletteChoice;
  onChange: (palette: PaletteChoice) => void;
}) {
  const custom = value.id === CUSTOM_PALETTE_ID;
  return (
    <fieldset className="py-4">
      <legend className="float-left w-full text-[13px] font-medium text-[var(--ink)]">
        Palette
      </legend>
      {PALETTE_GROUPS.map(({ label: group, palettes }) => (
        <div key={group} className="clear-both pt-3">
          <p className="mb-2.5 text-[13px] text-[var(--muted)]">{group}</p>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(6.25rem,1fr))] gap-x-3 gap-y-4">
            {palettes.map((palette) => (
              <label
                key={palette.id}
                className="relative flex cursor-pointer flex-col items-center gap-2"
              >
                <input
                  type="radio"
                  name="palette"
                  value={palette.id}
                  checked={value.id === palette.id}
                  onChange={() => onChange({ ...value, id: palette.id })}
                  className="peer sr-only"
                />
                <PalettePreview
                  id={palette.id}
                  label={palette.label}
                  checked={value.id === palette.id}
                />
              </label>
            ))}
          </div>
        </div>
      ))}
      {custom && (
        <label className="mt-4 flex min-h-11 cursor-pointer items-center justify-between gap-3 text-[13px] font-medium text-[var(--ink)]">
          Couleur d’accent
          <input
            type="color"
            value={value.custom}
            onChange={(event) => onChange({ ...value, custom: event.target.value })}
            className="h-9 w-16 cursor-pointer rounded-lg border border-[var(--line)] bg-transparent p-1"
          />
        </label>
      )}
    </fieldset>
  );
}

/** Regime, rhythm and tax: what the page "Net et frais" is computed from. */
function SituationCard({ finances, onNotice }: Pick<SettingsViewProps, 'finances' | 'onNotice'>) {
  const [editing, setEditing] = useState(false);
  const { data, error, reload, saveProfile } = finances;
  const profile = data?.profile ?? null;
  const tax =
    profile?.impot === 'liberatoire'
      ? 'Versement libératoire'
      : profile?.impot === '0'
        ? 'Non imposable'
        : `Tranche à ${profile?.impot} %`;
  const value = (text: string) => <span className="shrink-0 text-right text-[var(--muted)]">{text}</span>;

  return (
    <Card className="max-lg:order-first">
      <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
        <CardTitle>Déclaration</CardTitle>
        {data && (
          <Button variant="outline" onClick={() => setEditing(true)}>
            {profile ? 'Modifier' : 'Renseigner'}
          </Button>
        )}
      </CardHeader>
      <CardContent className="divide-y divide-[var(--line)] pb-2">
        {profile ? (
          <>
            <div className="flex min-h-13 items-center text-[13px] font-medium text-[var(--ink)]">
              {getRegimeLabel(profile.regime)}
            </div>
            <Row label="Urssaf">{value(profile.frequence === 'mensuelle' ? 'Tous les mois' : 'Tous les trimestres')}</Row>
            {profile.regime === 'autre' ? (
              <Row label="Part retenue">{value(`${formatNumber(Number(profile.taux_autre ?? 0), 1)} %`)}</Row>
            ) : (
              <>
                <Row label="Impôt">{value(tax)}</Row>
                <Row label="Acre">{value(profile.acre ? 'Oui' : 'Non')}</Row>
              </>
            )}
          </>
        ) : error ? (
          <div className="flex items-center justify-between gap-4 pb-3 text-[13px]">
            <p role="alert" className="text-[var(--muted)]">Votre situation n’a pas pu être chargée.</p>
            <Button variant="outline" onClick={reload}>
              Réessayer
            </Button>
          </div>
        ) : (
          <p className="pb-3 text-[13px] text-[var(--muted)]">
            {data ? 'Indiquez votre statut pour calculer votre net après Urssaf.' : 'Chargement…'}
          </p>
        )}
      </CardContent>
      <TaxProfileDialog
        open={editing}
        onOpenChange={setEditing}
        profile={profile}
        onSave={async (next) => {
          await saveProfile(next);
          onNotice('Situation enregistrée');
        }}
      />
    </Card>
  );
}

export function SettingsView({
  email,
  theme,
  onThemeChange,
  palette,
  onPaletteChange,
  hideAmounts,
  onHideAmountsChange,
  chartPreferences,
  onChartPreferencesChange,
  lastSync,
  refreshing,
  onRefresh,
  onExport,
  canExport,
  onSignOut,
  finances,
  onNotice,
}: SettingsViewProps) {
  return (
    <div className="grid items-start gap-[var(--bento-gap)] lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Affichage</CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-[var(--line)] pb-2">
          <div className="flex flex-col gap-2 pb-4 text-[13px] sm:flex-row sm:items-center sm:justify-between">
            <p className="font-medium text-[var(--ink)]">Thème</p>
            <Tabs value={theme} onValueChange={(value) => onThemeChange(value as ThemePreference)}>
              <TabsList aria-label="Thème">
                <TabsTrigger value="system">Auto</TabsTrigger>
                <TabsTrigger value="light">Clair</TabsTrigger>
                <TabsTrigger value="dark">Sombre</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
          <PalettePicker value={palette} onChange={onPaletteChange} />
          <Row label="Masquer les montants">
            <Switch
              label="Masquer les montants"
              checked={hideAmounts}
              onCheckedChange={onHideAmountsChange}
            />
          </Row>
        </CardContent>
      </Card>

      <div className="grid gap-[var(--bento-gap)] max-lg:contents">
      <section className="key-card surface-card hero-card max-lg:order-first" aria-label="Compte">
        <div className="flex items-start justify-between gap-3">
          <h2 className="card-title">Compte</h2>
          <button type="button" onClick={onSignOut} className="week-button px-3.5 text-[13px] font-medium">
            Se déconnecter
          </button>
        </div>
        <div className="min-w-0">
          <p className="answer-value answer-value--small">{email}</p>
          <p className="week-pills">
            <Pill>{formatNumber(HOURLY_BASE_RATE, 2)} €/h de base</Pill>
            {lastSync && (
              <Pill>
                À jour à {lastSync.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
              </Pill>
            )}
          </p>
        </div>
      </section>

      <SituationCard finances={finances} onNotice={onNotice} />

      <Card>
        <CardHeader>
          <CardTitle>Graphiques</CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-[var(--line)] pb-2">
          {CHART_OPTIONS.map((option) => (
            <Row key={option.key} label={option.label} hint={option.hint}>
              <Switch
                label={option.label}
                checked={chartPreferences[option.key]}
                onCheckedChange={(checked) =>
                  onChartPreferencesChange({ ...chartPreferences, [option.key]: checked })
                }
              />
            </Row>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Données</CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-[var(--line)] pb-2">
          <Row
            label="Synchronisation"
          >
            <Button variant="outline" onClick={onRefresh} disabled={refreshing}>
              {refreshing ? 'Actualisation…' : 'Actualiser'}
            </Button>
          </Row>
          <Row label="Toutes les courses">
            <Button variant="outline" onClick={onExport} disabled={!canExport}>
              Exporter en CSV
            </Button>
          </Row>
        </CardContent>
      </Card>
      </div>
    </div>
  );
}
