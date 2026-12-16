import { lazy, type ComponentType } from 'react';

const RELOAD_KEY = 'v2liv-chunk-reload';
const RELOAD_INTERVAL_MS = 30_000;

/** After a deployment, a page left open asks for files that no longer exist: reload it once. */
function reloadOnce(error: unknown): Promise<never> {
  if (navigator.onLine) {
    try {
      const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
      if (Date.now() - last > RELOAD_INTERVAL_MS) {
        sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
        window.location.reload();
        return new Promise(() => {});
      }
    } catch {
      // Without storage a loop could not be detected: let the view report the error.
    }
  }
  throw error;
}

/** A component downloaded on first use, or ahead of time with `preload`. */
export function lazyView<Props extends object>(load: () => Promise<ComponentType<Props>>) {
  return {
    View: lazy(async () => ({ default: await load().catch(reloadOnce) })),
    preload: () => void load().catch(() => {}),
  };
}

/** Runs when the browser has nothing better to do, and not at all in data saver mode. */
export function whenIdle(task: () => void): () => void {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
  if (connection?.saveData) return () => {};
  if ('requestIdleCallback' in window) {
    const id = window.requestIdleCallback(task, { timeout: 5000 });
    return () => window.cancelIdleCallback(id);
  }
  const timer = setTimeout(task, 1500);
  return () => clearTimeout(timer);
}
