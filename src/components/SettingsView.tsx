import type { ReactNode } from 'react';
import type { ChartPreferences } from '../lib/chartPreferences';
import { HOURLY_BASE_RATE, formatNumber } from '../lib/analytics';
import { MOVING_AVERAGE_WINDOW } from '../lib/chartStats';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Switch } from './ui/switch';

interface SettingsViewProps {
  email: string;
  darkTheme: boolean;
  onDarkThemeChange: (dark: boolean) => void;
  hideAmounts: boolean;
  onHideAmountsChange: (hide: boolean) => void;
  chartPreferences: ChartPreferences;
  onChartPreferencesChange: (preferences: ChartPreferences) => void;
  onSignOut: () => void;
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
    <div className="flex min-h-12 items-center justify-between gap-4 text-[13px]">
      <p className="min-w-0 truncate font-medium text-[var(--ink)]">
        {label}
        {hint && <span className="ml-2 font-normal text-[var(--muted)]">{hint}</span>}
      </p>
      {children}
    </div>
  );
}

export function SettingsView({
  email,
  darkTheme,
  onDarkThemeChange,
  hideAmounts,
  onHideAmountsChange,
  chartPreferences,
  onChartPreferencesChange,
  onSignOut,
}: SettingsViewProps) {
  return (
    <div className="max-w-xl space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Affichage</CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-[var(--line)] pb-2">
          <Row label="Thème sombre">
            <Switch label="Thème sombre" checked={darkTheme} onCheckedChange={onDarkThemeChange} />
          </Row>
          <Row label="Masquer les montants">
            <Switch
              label="Masquer les montants"
              checked={hideAmounts}
              onCheckedChange={onHideAmountsChange}
            />
          </Row>
        </CardContent>
      </Card>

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
          <CardTitle>Compte</CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-[var(--line)] pb-2">
          <Row label="Taux horaire de base">
            <span className="tabular-nums">{formatNumber(HOURLY_BASE_RATE, 2)} €/h</span>
          </Row>
          <Row label={email}>
            <Button variant="outline" onClick={onSignOut}>
              Se déconnecter
            </Button>
          </Row>
        </CardContent>
      </Card>
    </div>
  );
}
