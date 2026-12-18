import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { DeliveryRun, PlanningEntry, TaxProfile } from '../types/database';
import {
  buildPeriodSummaries,
  formatCurrency,
  formatNumber,
  getDayKey,
  getMonthKey,
  splitPlanningByDate,
} from '../lib/analytics';
import {
  RATES_YEAR,
  computeNet,
  getAcreEndDate,
  getNetPeriod,
  getNextDeclaration,
  getPaymentDate,
  getRates,
  getReceivedByMonth,
  getRegimeLabel,
  getRepairsIn,
  getWorkSpan,
  parseAmount,
  type NetPeriodKind,
} from '../lib/net';
import { RepairsCard } from './RepairsCard';
import { TaxProfileDialog } from './TaxProfileDialog';
import { TaxProfileForm } from './TaxProfileForm';
import type { Finances } from './useFinances';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Input } from './ui/input';
import { Money } from './ui/money';
import { Overview } from './ui/overview';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';

interface NetViewProps {
  runs: DeliveryRun[];
  planning: PlanningEntry[];
  hideAmounts: boolean;
  finances: Finances;
  onNotice: (text: string) => void;
}

const formatSpan = (months: string[]) => {
  const { from, to } = getWorkSpan(months);
  const short = (date: Date) => date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  return `Courses du ${short(from)} au ${short(to)}`;
};

const formatDay = (date: Date) =>
  date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

export function NetView({ finances, ...props }: NetViewProps) {
  const { data, error, reload, saveProfile } = finances;
  if (!data) {
    return error ? (
      <Card>
        <CardContent className="p-6 sm:p-6">
          <p className="text-sm font-semibold text-[var(--ink)]">Votre situation n’a pas pu être chargée</p>
          <p className="mt-1 text-xs text-[var(--muted)]">{error}</p>
          <Button className="mt-4" onClick={reload}>
            Réessayer
          </Button>
        </CardContent>
      </Card>
    ) : (
      <div
        role="status"
        aria-label="Chargement de votre situation"
        className="h-64 animate-pulse rounded-xl border border-[var(--line)] bg-[var(--surface)]"
      />
    );
  }
  if (!data.profile) {
    return (
      <Card className="mx-auto max-w-lg">
        <CardHeader>
          <CardTitle>Votre situation</CardTitle>
          <p className="pt-1 text-[13px] leading-relaxed text-[var(--muted)]">
            Elle sert à calculer ce qu’il vous reste après l’Urssaf. Vous ne la renseignez qu’une fois,
            et pourrez la modifier ici ou dans les Réglages.
          </p>
        </CardHeader>
        <CardContent>
          <TaxProfileForm
            profile={null}
            onSave={async (profile) => {
              await saveProfile(profile);
              props.onNotice('Situation enregistrée');
            }}
          />
        </CardContent>
      </Card>
    );
  }
  return <NetContent {...props} finances={finances} profile={data.profile} />;
}

function Line({ label, hint, value, strong }: { label: string; hint?: string; value: string; strong?: boolean }) {
  return (
    <div className="flex min-h-13 items-center justify-between gap-4 py-2 text-[13px]">
      <dt className="min-w-0">
        <span className={strong ? 'font-semibold text-[var(--ink)]' : 'font-medium text-[var(--ink)]'}>{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-[var(--muted)]">{hint}</span>}
      </dt>
      <dd className={`shrink-0 tabular-nums text-[var(--ink)] ${strong ? 'text-base font-semibold' : ''}`}>{value}</dd>
    </div>
  );
}

function NetContent({
  runs,
  planning,
  hideAmounts,
  finances,
  onNotice,
  profile,
}: NetViewProps & { profile: TaxProfile }) {
  const repairs = finances.data?.repairs ?? [];
  const [kind, setKind] = useState<NetPeriodKind>(profile.frequence === 'mensuelle' ? 'month' : 'quarter');
  const [offset, setOffset] = useState(0);
  const [editing, setEditing] = useState(false);
  const [simulated, setSimulated] = useState('');
  const today = new Date();

  // As everywhere else, hours only count on the days whose captures were imported.
  const days = useMemo(() => {
    const dates = new Set(runs.map(({ date }) => date));
    const worked = splitPlanningByDate(planning).realized.filter(({ Date: day }) => dates.has(day));
    return buildPeriodSummaries(runs, worked, 'day');
  }, [runs, planning]);
  const turnover = useMemo(() => getReceivedByMonth(days), [days]);

  const period = getNetPeriod(kind, today, offset);
  const result = computeNet(profile, period.months, turnover, repairs);
  const firstMonth = [...turnover.keys(), ...repairs.map(({ date }) => date.slice(0, 7))].sort()[0];
  const lastMonth = [...turnover.keys()].sort().pop();
  // Last month's work can still be paid next month.
  const canGoForward = offset < 0 || (lastMonth !== undefined && lastMonth > period.months[period.months.length - 1]);
  const pending = days.reduce((total, { startDate, totalPay }) => {
    const payment = getPaymentDate(startDate);
    const waiting = getDayKey(payment) > getDayKey(today) && period.months.includes(getMonthKey(payment));
    return waiting ? total + totalPay : total;
  }, 0);
  const canGoBack = firstMonth !== undefined && firstMonth < period.months[0];

  const declaration = getNextDeclaration(profile, today);
  const due = computeNet(profile, declaration.months, turnover);

  const thisMonth = getMonthKey(today);
  const rates = getRates(profile, thisMonth);
  const micro = profile.regime !== 'autre';
  const flatTax = profile.impot === 'liberatoire';
  const acreEnd = getAcreEndDate(profile);
  const amount = parseAmount(simulated);
  const simulation =
    amount === null ? null : computeNet(profile, [thisMonth], new Map([[thisMonth, amount]]));

  const money = (value: number) => formatCurrency(value, hideAmounts);
  const minus = (value: number) => (value > 0 ? `− ${money(value)}` : money(0));
  const percent = (value: number) => `${formatNumber(value, 1)} %`;
  const kept = result.turnover > 0 ? Math.round((result.net / result.turnover) * 100) : null;

  return (
    <div className="stack">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          value={kind}
          onValueChange={(value) => {
            setKind(value as NetPeriodKind);
            setOffset(0);
          }}
        >
          <TabsList aria-label="Période">
            <TabsTrigger value="month">Mois</TabsTrigger>
            <TabsTrigger value="quarter">Trimestre</TabsTrigger>
            <TabsTrigger value="year">Année</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label="Période précédente"
            disabled={!canGoBack}
            onClick={() => setOffset((value) => value - 1)}
            className="week-button w-11 md:w-9"
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <p aria-live="polite" className="min-w-36 text-center text-sm font-semibold text-[var(--ink)]">
            {period.label}
          </p>
          <button
            type="button"
            aria-label="Période suivante"
            disabled={!canGoForward}
            onClick={() => setOffset((value) => value + 1)}
            className="week-button w-11 md:w-9"
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>

      <Overview
        hero={{
          label: 'Il vous reste',
          value: <Money value={result.net} hide={hideAmounts} />,
          pills: ['Estimation', ...(kept === null ? [] : [`${kept} % du reçu`])],
        }}
        tiles={[
          {
            label: micro ? 'Urssaf' : 'Retenu',
            value: <Money value={result.urssaf} hide={hideAmounts} />,
          },
          {
            label: 'Réparations',
            value: <Money value={result.repairs} hide={hideAmounts} />,
          },
        ]}
        night={
          micro
            ? {
                label: declaration.ongoing ? 'Prochaine déclaration' : 'À déclarer maintenant',
                value: <Money value={due.turnover} hide={hideAmounts} />,
                pills: [
                  declaration.label,
                  `Avant le ${declaration.deadline.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`,
                  `${money(due.urssaf)} à payer`,
                  formatSpan(declaration.months),
                ],
              }
            : undefined
        }
      />

      <div className="grid items-start gap-[var(--bento-gap)] lg:grid-cols-2">
        <div className="grid gap-[var(--bento-gap)]">
          <Card>
            <CardHeader>
              <CardTitle>Du reçu au net</CardTitle>
            </CardHeader>
            <CardContent className="pb-2">
              <dl className="divide-y divide-[var(--line)]">
                <Line label="Reçu" hint={formatSpan(period.months)} value={money(result.turnover)} />
                {pending > 0 && (
                  <Line label="Dont à venir" hint="Déjà gagné, pas encore versé" value={money(pending)} />
                )}
                <Line
                  label={micro ? 'Cotisations Urssaf' : 'Cotisations et impôt'}
                  hint={micro ? 'Formation professionnelle comprise' : undefined}
                  value={minus(result.contributions)}
                />
                {micro && flatTax && (
                  <Line label="Impôt, versement libératoire" hint="Payé avec l’Urssaf" value={minus(result.tax)} />
                )}
                {micro && <Line strong label="Net après Urssaf" value={money(result.afterUrssaf)} />}
                {micro && !flatTax && (
                  <Line
                    label="Impôt sur le revenu"
                    hint={profile.impot === '0' ? 'Non imposable' : 'Estimé, payé plus tard aux impôts'}
                    value={minus(result.tax)}
                  />
                )}
                <Line label="Réparations" value={minus(result.repairs)} />
                <Line strong label="Il vous reste" value={money(result.net)} />
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Simuler un montant</CardTitle>
            </CardHeader>
            <CardContent>
              <label className="flex flex-col gap-1.5 text-2xs text-[var(--muted)]">
                Montant reçu (€)
                <Input
                  inputMode="decimal"
                  placeholder="1 000"
                  value={simulated}
                  onChange={(event) => setSimulated(event.target.value)}
                />
              </label>
              {simulation ? (
                <dl aria-live="polite" className="mt-2 divide-y divide-[var(--line)]">
                  <Line label={micro ? 'Net après Urssaf' : 'Net'} value={formatCurrency(simulation.afterUrssaf)} />
                  {micro && !flatTax && (
                    <Line strong label="Après impôt estimé" value={formatCurrency(simulation.net)} />
                  )}
                </dl>
              ) : (
                simulated && (
                  <p role="alert" className="mt-2 text-xs text-[var(--status-error)]">
                    Écrivez un montant, par exemple 1 250,50.
                  </p>
                )
              )}
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-[var(--bento-gap)]">
          <RepairsCard
            repairs={getRepairsIn(repairs, period.months)}
            hideAmounts={hideAmounts}
            onAdd={async (repair) => {
              await finances.addRepair(repair);
              onNotice('Réparation ajoutée');
            }}
            onRemove={async (id) => {
              await finances.removeRepair(id);
              onNotice('Réparation supprimée');
            }}
          />

          <Card>
            <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
              <CardTitle>Votre situation</CardTitle>
              <Button variant="outline" onClick={() => setEditing(true)}>
                Modifier
              </Button>
            </CardHeader>
            <CardContent>
              <dl className="divide-y divide-[var(--line)]">
                <Line
                  label={getRegimeLabel(profile.regime)}
                  hint={profile.frequence === 'mensuelle' ? 'Déclaration mensuelle' : 'Déclaration trimestrielle'}
                  value={percent(rates.social + rates.training)}
                />
                {micro && (
                  <Line
                    label={flatTax ? 'Versement libératoire' : 'Impôt sur le revenu'}
                    hint={flatTax || profile.impot === '0' ? undefined : `Tranche à ${profile.impot} %, après abattement`}
                    value={percent(rates.tax)}
                  />
                )}
                {acreEnd && (
                  <Line
                    label="Acre"
                    hint={rates.acre ? 'Taux réduit en cours' : 'Terminée, taux plein'}
                    value={`jusqu’au ${formatDay(new Date(acreEnd.getFullYear(), acreEnd.getMonth(), 0))}`}
                  />
                )}
              </dl>
              {micro && (
                <p className="mt-3 text-xs leading-relaxed text-[var(--muted)]">
                  Taux {RATES_YEAR}. En micro-entreprise, les réparations ne réduisent ni les cotisations ni
                  l’impôt : elles sont retirées de ce qu’il vous reste. Chaque semaine compte le jour où elle
                  est payée, le deuxième lundi qui suit : cette page diffère donc de l’accueil, qui suit la date
                  des courses. Avant de déclarer, vérifiez avec vos virements.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <TaxProfileDialog
        open={editing}
        onOpenChange={setEditing}
        profile={profile}
        onSave={async (next) => {
          await finances.saveProfile(next);
          onNotice('Situation enregistrée');
        }}
      />
    </div>
  );
}
