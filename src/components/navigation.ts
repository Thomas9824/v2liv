import type { NavTab } from '../types/database';
import type { GeometricMarkIcon } from './ui/geometric-mark';

export const TABS: Record<NavTab, { label: string; icon: GeometricMarkIcon }> = {
  dashboard: { label: 'Accueil', icon: 'dashboard' },
  analytics: { label: 'Analyse', icon: 'analytics' },
  net: { label: 'Net et frais', icon: 'net' },
  courses: { label: 'Courses', icon: 'courses' },
  planning: { label: 'Planning', icon: 'planning' },
  restaurants: { label: 'Restaurants', icon: 'restaurants' },
  map: { label: 'Carte', icon: 'map' },
  settings: { label: 'Réglages', icon: 'settings' },
};

export interface NavGroup {
  label: string;
  icon: GeometricMarkIcon;
  tabs: NavTab[];
}

/** One map of the app for every screen: a sidebar on computers, a dock on phones. */
export const NAV_GROUPS: NavGroup[] = [
  { label: 'Accueil', icon: 'dashboard', tabs: ['dashboard'] },
  { label: 'Revenus', icon: 'analytics', tabs: ['analytics', 'net'] },
  { label: 'Activité', icon: 'courses', tabs: ['courses', 'planning'] },
  { label: 'Lieux', icon: 'map', tabs: ['restaurants', 'map'] },
];

export const findGroup = (tab: NavTab) => NAV_GROUPS.findIndex(({ tabs }) => tabs.includes(tab));

const ORDER: NavTab[] = [...NAV_GROUPS.flatMap(({ tabs }) => tabs), 'settings'];

/** Pages arrive from the side where they sit in the navigation. */
export const compareTabs = (from: NavTab, to: NavTab) =>
  Math.sign(ORDER.indexOf(to) - ORDER.indexOf(from));
