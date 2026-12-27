import type { TutorialView } from '@swuniverse/shared';

const VIEWS: Record<string, TutorialView> = {
  colonies: 'colony',
  research: 'research',
  spacecraft: 'spacecraft',
  starmap: 'starmap',
  messages: 'messages',
  holonet: 'holonet',
  trade: 'trade',
  stations: 'stations',
  events: 'events',
};

/** The tutorial that explains the page at this path, if there is one. */
export function tutorialViewForPath(pathname: string): TutorialView | null {
  const [segment, detail, ...rest] = pathname.split('/').filter(Boolean);
  if (!segment) return 'maindesk';
  if (segment === 'spacecraft' && detail) return 'ship';
  if (segment === 'database') return detail ? null : 'database';
  // The list and an alliance's own page; forum, diplomacy and forms are not covered.
  if (segment === 'alliances')
    return !rest.length && (!detail || detail === 'list' || /^\d+$/.test(detail)) ? 'alliances' : null;
  return VIEWS[segment] ?? null;
}
