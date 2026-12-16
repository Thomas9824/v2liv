import type { AddressPrecision } from '../lib/geocoder';

export interface Livraison {
  id: number;
  user_id?: string;
  Date: string;
  'Code Course': string | null;
  Restaurant: string | null;
  Type: string | null;
  'Gain réel (€)': number | null;
  'Distance réelle (km)': number | null;
  'Gain affiché (€)': number | null;
  'Distance affichée (km)': number | null;
  'Adresse livraison': string | null;
  'Adresse restaurant': string | null;
  'Distance calculée (km)': number | null;
  /** Share of the order, included in 'Gain réel (€)'. */
  'Pourboire (€)': number | null;
  /** Share of the order, included in 'Gain réel (€)'. */
  'Prime (€)': number | null;
  /** "HH:MM". Missing when the screenshot did not show it. */
  'Heure livraison'?: string | null;
}

export interface PlanningEntry {
  id: number;
  user_id?: string;
  Date: string;
  Heure: number;
  TYPE: string;
}

export interface DeliveryRun {
  id: string;
  date: string;
  parsedDate: Date;
  monthKey: string;
  /** A 'Régularisation' comes from an invoice: it counts in the pay, not as a run. */
  type: 'Simple' | 'Double' | 'Triple' | 'Régularisation';
  orders: Livraison[];
  orderCount: number;
  restaurants: string[];
  codes: string[];
  gainReal: number;
  gainDisplayed: number;
  /** Tip and bonus of the run, included in gainReal. */
  tip: number;
  bonus: number;
  distanceReal: number;
  distanceCalculated: number | null;
  euroPerKm: number;
  shiftType: string | null;
  shiftHours: number | null;
}

export interface DeliveryMapPoint {
  address: string;
  lat: number;
  lng: number;
  precision: AddressPrecision;
  /** The address as written on the orders. */
  spellings: string[];
  count: number;
  totalGain: number;
  restaurants: string[];
  lastDate: string;
}

/** Delivery address that matches no known street. */
export interface UnknownAddress {
  address: string;
  count: number;
}

export type PeriodGranularity = 'day' | 'week' | 'month' | 'year';

export interface PeriodSummary {
  key: string;
  label: string;
  subLabel: string;
  startDate: Date;
  hoursWorked: number;
  shiftsCount: number;
  basePay: number;
  deliveryPay: number;
  /** Tips and bonuses, included in deliveryPay. */
  tips: number;
  bonuses: number;
  totalPay: number;
  hourlyRate: number;
  runsCount: number;
  ordersCount: number;
  distanceKm: number;
  euroPerKm: number;
  simpleRuns: number;
  doubleRuns: number;
  tripleRuns: number;
}

export interface WeekdayStat {
  dayIndex: number;
  dayName: string;
  shortName: string;
  hoursWorked: number;
  totalPay: number;
  deliveryPay: number;
  hourlyRate: number;
  runsCount: number;
  ordersCount: number;
  euroPerKm: number;
}

export interface AnalyticsRecords {
  bestSimple: DeliveryRun | null;
  bestDouble: DeliveryRun | null;
  bestTriple: DeliveryRun | null;
  bestEuroPerKm: DeliveryRun | null;
  longestRun: DeliveryRun | null;
  bestDayByPay: PeriodSummary | null;
  bestDayByHourly: PeriodSummary | null;
  busiestDay: PeriodSummary | null;
}

export type NavTab =
  | 'dashboard'
  | 'analytics'
  | 'planning'
  | 'courses'
  | 'restaurants'
  | 'map'
  | 'settings';
