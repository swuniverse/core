import { PlayerName } from '../PlayerName';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Faction,
  stripShipNameBbCode,
  type GlobalHeaderStatusDto,
} from '@swuniverse/shared';
import { useAuthStore } from '../../stores/auth.store';
import { api } from '../../services/api';
import { PlanetImg } from '../PlanetImg';
import { PlayerAvatar } from '../PlayerAvatar';
import { HuttenDailyBadge } from '../HuttenDailyBadge';
import { Tooltip } from '../Tooltip';
import { useSocket } from '../../hooks/use-socket';
import { formatNumber } from '../../lib/format';
import { t } from '../../lib/i18n';
import { tutorialViewForPath } from '../tutorial/tutorial-view';
import { restartTutorial } from '../tutorial/useTutorial';

type MessageFolderSummary = {
  folder: MessageFolder;
  unread: number;
  total: number;
};

type MessageFolder =
  'PERSONAL' | 'SHIP' | 'COLONY' | 'TRADE' | 'SYSTEM' | 'OUTBOX' | 'STATION';

const MESSAGE_FOLDERS: Array<{
  folder: Extract<
    MessageFolder,
    'PERSONAL' | 'SHIP' | 'COLONY' | 'TRADE' | 'SYSTEM'
  >;
  label: string;
  route: string;
  asset: string;
}> = [
  {
    folder: 'PERSONAL',
    get label() { return t('Posteingang'); },
    route: 'personal',
    asset: 'pmnavlet_1',
  },
  {
    folder: 'SHIP',
    get label() { return t('Schiffe'); },
    route: 'ship',
    asset: 'pmnavlet_2',
  },
  {
    folder: 'COLONY',
    get label() { return t('Kolonien'); },
    route: 'colony',
    asset: 'pmnavlet_3',
  },
  {
    folder: 'TRADE',
    get label() { return t('Handel'); },
    route: 'trade',
    asset: 'pmnavlet_4',
  },
  {
    folder: 'SYSTEM',
    get label() { return t('Systemmeldungen'); },
    route: 'system',
    asset: 'pmnavlet_5',
  },
];

// STU's header_box/border_box.
const BOX =
  'rounded-[3px] border border-swu-border bg-black/20 transition-colors hover:bg-white/[0.06]';

const MENU_BOX =
  'w-12 flex-col items-center justify-center gap-1 text-swu-muted hover:text-swu-text md:w-[70px]';

export function Header() {
  const fallbackUser = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const navigate = useNavigate();
  const tutorialView = tutorialViewForPath(useLocation().pathname);
  const [status, setStatus] = useState<GlobalHeaderStatusDto | null>(null);
  const [messageFolders, setMessageFolders] = useState<MessageFolderSummary[]>(
    [],
  );
  const messageRefreshTimeout = useRef<number | undefined>(undefined);

  const refresh = useCallback(() => {
    void api
      .get<GlobalHeaderStatusDto>('/dashboard/header')
      .then(setStatus)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    refresh();
    const interval = window.setInterval(refresh, 60000);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
    };
  }, [refresh]);
  const refreshMessageFolders = useCallback(() => {
    void api
      .get<MessageFolderSummary[]>('/messages/folders')
      .then(setMessageFolders)
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    refreshMessageFolders();
    window.addEventListener('focus', refreshMessageFolders);
    window.addEventListener('swu:messages-read', refreshMessageFolders);
    return () => {
      window.removeEventListener('focus', refreshMessageFolders);
      window.removeEventListener('swu:messages-read', refreshMessageFolders);
    };
  }, [refreshMessageFolders]);
  useEffect(() => {
    return () => window.clearTimeout(messageRefreshTimeout.current);
  }, []);
  useSocket('TICK', refresh);
  useSocket('COLONY_UPDATED', refresh);
  useSocket('RESEARCH_COMPLETED', refresh);
  useSocket('MESSAGE_RECEIVED', () => {
    window.clearTimeout(messageRefreshTimeout.current);
    messageRefreshTimeout.current = window.setTimeout(
      refreshMessageFolders,
      500,
    );
  });

  const user =
    status?.user ??
    (fallbackUser
      ? {
          id: fallbackUser.id,
          name: fallbackUser.displayName || fallbackUser.username,
          faction: fallbackUser.faction ?? null,
          prestige: fallbackUser.prestige,
        }
      : null);

  async function handleLogout() {
    try {
      await api.post('/auth/logout', {});
    } catch {
      // Client credentials still have to be cleared when the server is unreachable.
    } finally {
      logout();
      navigate('/');
    }
  }

  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-swu-border bg-swu-surface text-[10px]">
      <div className="flex h-[58px] min-w-0 items-stretch gap-1 p-1 md:h-[86px] md:gap-3 md:px-2.5 md:py-1.5">
        <div
          className={`relative flex min-w-0 items-start gap-2 p-1 sm:w-[220px] md:shrink-0 md:gap-2.5 md:p-[5px] xl:w-[300px] ${BOX}`}
        >
          {/* Covers the whole box; the links below sit above it. */}
          <Link
            to="/"
            title={t('Zum Maindesk')}
            aria-label={t('Zum Maindesk')}
            className="absolute inset-0 rounded-[3px]"
          />
          {user?.id ? (
            <Link
              to={`/players/${user.id}`}
              title={t('Zum Spielerprofil')}
              aria-label={t('Zum Spielerprofil')}
              className="relative shrink-0"
            >
              <PlayerAvatar
                name={user.name}
                avatar={fallbackUser?.avatar}
                faction={
                  user.faction === 'REBEL_ALLIANCE'
                    ? Faction.REBEL_ALLIANCE
                    : user.faction === 'GALACTIC_EMPIRE'
                      ? Faction.GALACTIC_EMPIRE
                      : null
                }
                decorative
                className="size-9 rounded-none border-swu-border bg-black/30 text-base text-swu-accent md:size-[50px]"
              />
            </Link>
          ) : (
            <PlayerAvatar
              name={t('Kommandant')}
              avatar={null}
              faction={null}
              decorative
              className="pointer-events-none relative size-9 rounded-none border-swu-border bg-black/30 text-base text-swu-accent md:size-[50px]"
            />
          )}
          <div className="pointer-events-none relative min-w-0 flex-1 leading-tight">
            <div className="truncate text-xs text-swu-primary">
              <PlayerName
                name={user?.name ?? t('Kommandant')}
                playerId={user?.id}
              />
            </div>
            <div className="hidden truncate text-swu-muted sm:block md:mt-0.5">
              {t('ID: {{id}}, Prestige: {{prestige}}', { id: user?.id ?? '-', prestige: user?.prestige ?? 0 })}
            </div>
            <div className="mt-1 hidden items-center gap-1 *:pointer-events-auto md:flex">
              <Link
                to="/notes"
                title={t('Notizzettel öffnen')}
                aria-label={t('Notizzettel öffnen')}
                className="group shrink-0 max-lg:p-0.5"
              >
                <HoverButtonImage asset="notiz" />
              </Link>
              <Link
                to="/messages?tab=compose"
                title={t('Neue Nachricht schreiben')}
                aria-label={t('Neue Nachricht schreiben')}
                className="group shrink-0 max-lg:p-0.5"
              >
                <HoverButtonImage asset="msg" />
              </Link>
              {status?.alliance && (
                <Link
                  to={`/alliances/${status.alliance.id}`}
                  title={t('Zur Allianz')}
                  className="ml-1 min-w-0 truncate font-bold text-swu-primary hover:underline"
                  style={{ color: status.alliance.color ?? undefined }}
                >
                  {status.alliance.name}
                </Link>
              )}
            </div>
          </div>
        </div>

        <div
          className="flex min-w-0 shrink overflow-x-auto rounded-[3px] border border-swu-border bg-black/20 md:px-1"
          aria-label={t('Nachrichtenordner')}
        >
          {MESSAGE_FOLDERS.map((folder) => {
            const summary = messageFolders.find(
              (entry) => entry.folder === folder.folder,
            );
            return (
              <MailboxFolderLink
                key={folder.folder}
                to={`/messages?folder=${folder.route}`}
                label={folder.label}
                asset={folder.asset}
                unread={summary?.unread ?? 0}
              />
            );
          })}
        </div>

        <Link
          to="/research"
          className={`hidden w-[230px] shrink-0 items-center px-3 lg:flex xl:w-[270px] ${BOX}`}
        >
          {status?.research ? (
            <>
              <img
                src={`/assets/research/${status.research.imageId}.png`}
                alt=""
                title={t('Forschung: {{name}}', { name: status.research.name })}
                className="mr-2 size-10 shrink-0 object-contain"
                onError={(event) => {
                  event.currentTarget.style.display = 'none';
                }}
              />
              <div className="min-w-0 flex-1 text-left">
                <div className="truncate font-bold text-swu-primary">
                  {status.research.name}
                </div>
                <div className="mt-1 h-1.5 w-full border border-swu-border bg-black/50">
                  <div
                    className="h-full bg-swu-accent"
                    style={{
                      width: `${Math.min(100, Math.round((status.research.progress / Math.max(1, status.research.pointsRequired)) * 100))}%`,
                    }}
                  />
                </div>
                <div className="mt-1 flex items-center gap-1 font-mono text-[9px] text-swu-muted">
                  {status.research.commodityId != null && (
                    <img
                      src={`/assets/commodities/${status.research.commodityId}.png`}
                      alt=""
                      title={t('Forschungspunkte')}
                      className="size-[15px] object-contain"
                    />
                  )}
                  <span>
                    {status.research.progress}/{status.research.pointsRequired}{' '}
                    (+
                    {status.research.productionPerTick})
                  </span>
                </div>
              </div>
              {status.research.queuedCount > 0 && (
                <span
                  title={t('wartet: {{nextQueuedName}}', { nextQueuedName: status.research.nextQueuedName ?? t('Forschung') })}
                  className="ml-2 shrink-0 text-xl text-swu-accent"
                >
                  +1
                </span>
              )}
            </>
          ) : (
            <div className="flex w-full flex-col items-center gap-1 text-swu-muted">
              <img
                src="/assets/navigation/menu_forsch0.png"
                alt=""
                title={t('Forschung')}
                className="size-10 object-contain"
              />
              <span>{t('Keine Forschung')}</span>
            </div>
          )}
        </Link>

        <HuttenDailyBadge />

        {(status?.colonies ?? []).length > 0 && (
          <div className="hidden min-w-0 items-center gap-1 overflow-x-auto rounded-[3px] border border-swu-border bg-black/20 px-1 xl:flex">
            {(status?.colonies ?? []).map((colony) => {
              const warning =
                colony.energyMax > 0 && colony.energy / colony.energyMax < 0.15
                  ? 'bg-red-500'
                  : colony.storageMax > 0 &&
                      colony.storageUsed / colony.storageMax > 0.9
                    ? 'bg-swu-warning'
                    : 'bg-swu-success';
              const width =
                colony.celestialObject?.objectType === 2
                  ? 'w-[30px]'
                  : colony.celestialObject?.objectType === 3
                    ? 'w-[40px]'
                    : 'w-[50px]';
              return (
                <Tooltip
                  key={colony.id}
                  title={t('Kolonieinformationen: {{name}}', { name: stripShipNameBbCode(colony.name) })}
                  content={
                    <div className="space-y-0.5">
                      <div>
                        {t('Koordinaten: {{x}}|{{y}}', { x: colony.systemPosition.x, y: colony.systemPosition.y })}
                      </div>
                      <div>
                        {t('System: {{name}} ({{x}}|{{y}})', { name: colony.starSystem.name, x: colony.starSystem.x, y: colony.starSystem.y })}
                      </div>
                      <div>
                        {t('Energie: {{energy}}/{{energyMax}}', { energy: formatNumber(colony.energy), energyMax: formatNumber(colony.energyMax) })}
                      </div>
                      <div>
                        {t('Lager: {{storageUsed}}/{{storageMax}}', { storageUsed: formatNumber(colony.storageUsed), storageMax: formatNumber(colony.storageMax) })}
                      </div>
                    </div>
                  }
                >
                  <Link
                    to={`/colonies?selected=${colony.id}`}
                    aria-label={stripShipNameBbCode(colony.name)}
                    className="relative flex h-[64px] shrink-0 items-center justify-center px-1 hover:bg-white/[0.03]"
                  >
                    <PlanetImg
                      classId={
                        colony.celestialObject?.classId ??
                        colony.colonyClassId ??
                        201
                      }
                      name={colony.celestialObject?.name}
                      objectType={colony.celestialObject?.objectType}
                      thumbnail
                      className={`h-[50px] ${width} object-contain`}
                    />
                    <span
                      className={`absolute bottom-1 right-1 size-1.5 rounded-full ${warning}`}
                    />
                  </Link>
                </Tooltip>
              );
            })}
          </div>
        )}

        <div className="ml-auto flex shrink-0 items-stretch gap-1 md:gap-2">
          {tutorialView && (
            <button
              type="button"
              title={t('Tutorial dieser Seite starten')}
              aria-label={t('Tutorial dieser Seite starten')}
              onClick={() => restartTutorial(tutorialView)}
              className={`flex w-8! md:w-12! ${MENU_BOX} ${BOX}`}
            >
              <span aria-hidden className="text-lg font-bold text-swu-accent md:text-2xl">?</span>
            </button>
          )}
          <Link
            to="/settings"
            title={t('Einstellungen')}
            className={`group hidden md:w-[92px]! lg:flex ${MENU_BOX} ${BOX}`}
          >
            <MenuBoxContent icon="menu_option" label={t('Einstellungen')} />
          </Link>
          <a
            href="https://wiki.swuniverse.net"
            target="_blank"
            rel="noreferrer"
            title={t('Wiki')}
            className={`group hidden lg:flex ${MENU_BOX} ${BOX}`}
          >
            <MenuBoxContent icon="menu_doku" label={t('Wiki')} />
          </a>
          <button
            type="button"
            onClick={handleLogout}
            title={t('Ausloggen')}
            className={`group flex rounded-[3px] border border-swu-border bg-swu-danger/25 transition-colors hover:bg-swu-danger/50 ${MENU_BOX}`}
          >
            <MenuBoxContent icon="menu_logout" label={t('Logout')} />
          </button>
        </div>
      </div>
    </header>
  );
}

function MailboxFolderLink(props: {
  to: string;
  label: string;
  asset: string;
  unread: number;
}) {
  return (
    <Link
      to={props.to}
      title={props.label}
      aria-label={t('{{label}}: {{unread}} ungelesen', { label: props.label, unread: props.unread })}
      className="group relative flex h-full w-10 shrink-0 flex-col items-center justify-center px-1 text-swu-muted hover:bg-white/[0.03] hover:text-swu-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-swu-accent"
    >
      <img
        src={`/assets/buttons/${props.asset}_${props.unread > 0 ? '1' : '0'}.png`}
        alt=""
        className={`size-6 object-contain md:size-[30px] ${props.unread === 0 ? 'group-hover:hidden' : ''}`}
      />
      {props.unread === 0 && (
        <img
          src={`/assets/buttons/${props.asset}_1.png`}
          alt=""
          className="hidden size-6 object-contain group-hover:block md:size-[30px]"
        />
      )}
      <span
        className={`mt-1 font-mono ${props.unread > 0 ? 'font-bold text-swu-negative' : 'text-swu-muted'}`}
      >
        {props.unread}
      </span>
    </Link>
  );
}

function HoverButtonImage({ asset }: { asset: string }) {
  return (
    <>
      <img
        src={`/assets/buttons/${asset}1.png`}
        alt=""
        className="size-5 group-hover:hidden"
      />
      <img
        src={`/assets/buttons/${asset}2.png`}
        alt=""
        className="hidden size-5 group-hover:block"
      />
    </>
  );
}

function MenuBoxContent(props: { icon: string; label: string }) {
  return (
    <>
      <img
        src={`/assets/navigation/${props.icon}0.png`}
        alt=""
        className="size-6 object-contain group-hover:hidden md:size-10"
      />
      <img
        src={`/assets/navigation/${props.icon}1.png`}
        alt=""
        className="hidden size-6 object-contain group-hover:block md:size-10"
      />
      <span className="hidden md:block">{props.label}</span>
    </>
  );
}
