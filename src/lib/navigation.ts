import { useCallback, useState } from 'react';
import { buildHash, splitHash, withParam, type RouteParams } from './route';

let movedForward = false;

/** Opens a page of the app. */
export function navigate(path: string, params?: RouteParams) {
  const hash = buildHash(path, params);
  if (hash === window.location.hash) return;
  movedForward = true;
  window.location.hash = hash;
}

/** True once after `navigate`, false when the browser's own buttons changed the page. */
export function consumeForwardMove(): boolean {
  const forward = movedForward;
  movedForward = false;
  return forward;
}

/** A filter kept in the address: the back button and a reload find it again. */
export function useRouteParam(name: string, initial = ''): [string, (value: string) => void] {
  const [value, setValue] = useState(
    () => splitHash(window.location.hash).params.get(name) ?? initial
  );
  const update = useCallback(
    (next: string) => {
      setValue(next);
      const hash = withParam(window.location.hash, name, next === initial ? '' : next);
      // Replaced, not pushed: typing a search must not fill the history.
      window.history.replaceState(window.history.state, '', hash);
    },
    [name, initial]
  );
  return [value, update];
}
