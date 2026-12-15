export interface ChartPreferences {
  mean: boolean;
  median: boolean;
  movingAverage: boolean;
  /** Affiche tout l'historique avec défilement latéral au lieu des dernières périodes. */
  scroll: boolean;
}

const STORAGE_KEY = 'v2liv-chart-preferences';

const DEFAULT_PREFERENCES: ChartPreferences = {
  mean: true,
  median: false,
  movingAverage: false,
  scroll: true,
};

export function loadChartPreferences(): ChartPreferences {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    const result = { ...DEFAULT_PREFERENCES };
    if (typeof stored !== 'object' || stored === null) return result;
    for (const key of Object.keys(result) as (keyof ChartPreferences)[]) {
      const value = (stored as Record<string, unknown>)[key];
      if (typeof value === 'boolean') result[key] = value;
    }
    return result;
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function saveChartPreferences(preferences: ChartPreferences) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    // Stockage indisponible : la préférence reste valable pour la session.
  }
}
