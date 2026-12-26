import { useEffect, useRef, useState, type DependencyList } from 'react';
import { subscribeLive } from '../services/live';

/**
 * `useEffect` for loading data: also runs again whenever the data may have changed (own action, game event,
 * reconnect, return to the tab, once a minute). `background` is true for these runs; the view must then keep its
 * content and the player's input instead of showing a loading state.
 */
export function useLiveEffect(
  effect: (background: boolean) => void | (() => void),
  deps: DependencyList,
): void {
  const [version, setVersion] = useState(0);
  const seenVersion = useRef(0);

  useEffect(() => subscribeLive(() => setVersion((value) => value + 1)), []);

  useEffect(() => {
    const background = seenVersion.current !== version;
    seenVersion.current = version;
    return effect(background);
    // The caller lists the dependencies of `effect`.
  }, [...deps, version]);
}
