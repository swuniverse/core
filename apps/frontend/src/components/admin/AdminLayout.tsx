import { MultiContext, useReport, open } from './MultiReport';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuthStore } from '../../stores/auth.store';

export interface AdminNavItem {
  label: string;
  path: string;
  description: string;
  /** Also open to players with the MAP_EDITOR permission. */
  mapEditor?: boolean;
}

export interface AdminNavGroup {
  title: string;
  items: AdminNavItem[];
}

/** Grouped after STU's admin navigation: Spielerliste, Nachrichten, Karte, Ticks, Skripte. */
export const ADMIN_NAV: AdminNavGroup[] = [
  {
    title: 'Spieler',
    items: [
      { label: 'Spielerliste', path: '/admin/users', description: 'Rechte, Sperren, Löschmarken und Ansehen der Spieler verwalten.' },
      { label: 'Multi-Accounts', path: '/admin/multi-accounts', description: 'Verbindungen prüfen, Haushalte und Regeln verwalten.' },
      { label: 'Awards', path: '/admin/awards', description: 'NPC-, Rollenspiel- und Community-Awards an Spieler vergeben.' },
      { label: 'Fraktionen', path: '/admin/factions', description: 'Wählbarkeit der Fraktionen für neue Spieler verwalten.' },
      { label: 'Forschungsbaum', path: '/admin/research-tree', description: 'Vollständigen Forschungsbaum einer Fraktion ansehen.' },
    ],
  },
  {
    title: 'Nachrichten',
    items: [
      { label: 'Nachrichten', path: '/admin/messages', description: 'Massennachricht per PN oder E-Mail und Order 66.' },
      { label: 'News', path: '/admin/news', description: 'System-News anlegen, bearbeiten und löschen.' },
    ],
  },
  {
    title: 'Karte',
    items: [
      { label: 'Karteneditor Vollkarte', path: '/admin/starmap', description: 'Galaxy- und Systemkarten bearbeiten, Layer und Regionen pflegen.', mapEditor: true },
      { label: 'Livekarte', path: '/admin/live-map', description: 'Alle Schiffe, Spuren und Anomalien einer Ebene live, auch getarnte.' },
      { label: 'Wurmlochkontrolle', path: '/admin/wormholes', description: 'Zugangsregeln je Wurmloch pflegen.', mapEditor: true },
    ],
  },
  {
    title: 'Ticks',
    items: [
      { label: 'Ticks', path: '/admin/ticks', description: 'Tick-Läufe prüfen, globale Ticks und Einzel-Ticks starten.' },
    ],
  },
  {
    title: 'Skripte',
    items: [
      { label: 'Skripte', path: '/admin/scripts', description: 'Crew und Waren gutschreiben, Spacecraft aufladen, Korrekturen ausführen.' },
      { label: 'Ship Spawn', path: '/admin/ships', description: 'Schiffe für Spieler erzeugen, um Navigation, Kampf und Flotten zu testen.' },
      { label: 'Spieldaten', path: '/admin/game-data', description: 'Rümpfe und Schiffsklassen bearbeiten.' },
      { label: 'Übersetzungen', path: '/admin/translations', description: 'Englische Namen und Beschreibungen der Spieldaten pflegen.' },
      { label: 'RPG-Szenenschiffe', path: '/admin/rpg-ships', description: 'RPG-Transponder zuordnen und Szenenschiffe ausblenden.' },
      { label: 'Hutten-Deals', path: '/admin/trade-deals', description: 'Sofortangebote des Hutten-Kartells und Sabacc-Gewinnbaupläne verwalten.' },
    ],
  },
];

/** The admin groups the current user may open; map editors only see the map tools. */
export function useAdminNav(): AdminNavGroup[] {
  const user = useAuthStore((state) => state.user);
  if (user?.isAdmin) return ADMIN_NAV;
  if (!user?.permissions?.includes('MAP_EDITOR')) return [];
  return ADMIN_NAV.map((group) => ({ ...group, items: group.items.filter((item) => item.mapEditor) })).filter(
    (group) => group.items.length > 0,
  );
}

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `block whitespace-nowrap border-l-2 px-3 py-1 text-xs ${
    isActive ? 'border-swu-accent bg-swu-accent/10 text-swu-accent' : 'border-transparent text-swu-primary hover:text-swu-accent'
  }`;

export function AdminLayout() {
  const groups = useAdminNav();
  const isAdmin = useAuthStore((state) => state.user?.isAdmin);
  const multi = useReport(Boolean(isAdmin));
  const threshold = multi.report?.rules.critical ?? 80;
  const critical = multi.report?.cases.filter(p => open(p) && p.score >= threshold).length ?? 0;
  return (
    <div className="lg:flex">
      <nav
        aria-label="Admin"
        className="flex gap-4 overflow-x-auto border-b border-swu-border bg-black/20 p-3 lg:block lg:w-52 lg:shrink-0 lg:space-y-4 lg:border-b-0 lg:border-r"
      >
        {isAdmin && (
          <NavLink end to="/admin" className={linkClass}>
            Übersicht
          </NavLink>
        )}
        {groups.map((group) => (
          <div key={group.title} className="shrink-0">
            <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-swu-muted">{group.title}</div>
            {group.items.map((item) => (
              <NavLink key={item.path} to={item.path} className={linkClass}>
                {item.label}{item.path==="/admin/multi-accounts" && critical>0 && <strong className="ml-2 text-red-400">{critical}</strong>}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="min-w-0 flex-1">
        <MultiContext.Provider value={multi}><Outlet /></MultiContext.Provider>
      </div>
    </div>
  );
}
