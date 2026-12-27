import { PmLink } from '../components/PmLink';
import { PlayerName } from '../components/PlayerName';
import { AllianceDepotsPanel } from '../components/alliance/AllianceDepotsPanel';
import { AllianceRolesEditor } from '../components/alliance/AllianceRolesEditor';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import {
  AllianceRelationshipType,
  AlliancePermission,
  AllianceRole,
  type AllianceChronicleDto,
  type AllianceChronicleEntryDto,
  type AllianceDiplomacyChronicleDto,
  type AllianceDiplomacyChronicleEntryDto,
  type AllianceApplicationDto,
  type AllianceDetailDto,
  type AllianceDiplomacyManagementDto,
  type AllianceDiplomacyProposalDto,
  type AllianceDiplomacyRelationshipDto,
  type AllianceRelationshipPermissionsDto,
  type AllianceMemberDto,
  type AllianceRoleDto,
  type AllianceRelationshipContractDto,
  type AllianceRelationshipSummaryDto,
  type AllianceSummaryDto,
  type AllianceRefDto,
  DiplomacyPartyType,
  type Faction,
  type MyAllianceDto,
  type SettlerCounterpartyDto,
  type SettlerCounterpartyPageDto,
  type SettlerDiplomacyManagementDto,
  type SettlerPublicDiplomacyDto,
  type UpdateAllianceRequest,
} from '@swuniverse/shared';
import { BbCodeText } from '../components/BbCodeText';
import { PageHeader } from '../components/PageHeader';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { factionAvatarImage } from '../lib/assets';
import { ApiError, api } from '../services/api';
import { getErrorMessage } from '../lib/errors';
import { useLiveEffect } from '../hooks/use-live-effect';
import { localeTag, t } from '../lib/i18n';

const dateFormatter = () => new Intl.DateTimeFormat(localeTag(), {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const inputClass =
  'w-full border border-swu-border bg-swu-bg px-2 py-1.5 text-sm text-swu-text focus:border-swu-accent focus:outline-none';
const buttonClass =
  'border border-swu-border px-3 py-1 text-xs text-swu-muted hover:text-swu-primary disabled:opacity-40';
const primaryButtonClass =
  'border border-swu-accent bg-swu-accent/10 px-3 py-1 text-xs text-swu-accent hover:bg-swu-accent/20 disabled:opacity-40';
const dangerButtonClass =
  'border border-swu-danger/70 px-3 py-1 text-xs text-red-400 hover:bg-swu-danger/20 disabled:opacity-40';

export function relationshipTypeLabel(
  type: AllianceRelationshipSummaryDto['type'],
) {
  switch (type) {
    case 'WAR':
      return t('Krieg');
    case 'PEACE':
      return t('Frieden');
    case 'FRIENDSHIP':
      return t('Freundschaft');
    case 'ALLIANCE':
      return t('Bündnis');
    case 'TRADE_AGREEMENT':
      return t('Handelsabkommen');
    case 'VASSALAGE':
      return t('Vasallenschaft');
    default:
      return type;
  }
}

export function PageTitle({
  children,
  color,
}: {
  children: ReactNode;
  color?: string | null;
}) {
  return (
    <h1
      className="text-2xl font-bold text-swu-accent"
      style={{
        fontFamily: 'var(--font-swu-display)',
        color: color ?? undefined,
      }}
    >
      {children}
    </h1>
  );
}

export function ErrorMessage({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="border border-swu-danger/60 bg-swu-danger/10 px-3 py-2 text-sm text-red-300"
    >
      {message}
    </p>
  );
}

function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link to={to} className="text-xs text-swu-muted hover:text-swu-accent">
      ← {label}
    </Link>
  );
}

function chronicleEventLabel(entry: AllianceDiplomacyChronicleEntryDto) {
  switch (entry.type) {
    case 'WAR_DECLARED':
      return t('Krieg erklärt');
    case 'RELATIONSHIP_STARTED':
      return t('{{type}} begonnen', { type: relationshipTypeLabel(entry.relationship.type) });
    case 'RELATIONSHIP_CHANGED':
      return t('{{type}} geändert', { type: relationshipTypeLabel(entry.relationship.type) });
    case 'RELATIONSHIP_ENDED':
      return t('{{type}} beendet', { type: relationshipTypeLabel(entry.relationship.type) });
    default:
      return entry.type;
  }
}

// --- List ---

export function AllianceIndexPage() {
  const [mine, setMine] = useState<MyAllianceDto['alliance'] | undefined>();
  const [error, setError] = useState<string | null>(null);

  useLiveEffect(() => {
    let cancelled = false;
    api
      .get<MyAllianceDto>('/alliances/mine')
      .then((own) => {
        if (!cancelled) setMine(own.alliance);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            getErrorMessage(
              err,
              t('Die Allianzzugehörigkeit konnte nicht geladen werden.'),
            ),
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return (
      <div className="space-y-4 p-3 md:p-6">
        <PageHeader segments={[{ label: t('Allianzen') }]} />
        <ErrorMessage message={error} />
      </div>
    );
  }
  if (mine === undefined) {
    return (
      <div className="p-3 text-swu-muted md:p-6">{t('Allianz wird geladen...')}</div>
    );
  }
  return (
    <Navigate to={mine ? `/alliances/${mine.id}` : '/alliances/list'} replace />
  );
}

function AllianceListMembers({
  members,
}: {
  members: AllianceSummaryDto['members'];
}) {
  if (members.length === 0) {
    return <p className="text-xs italic text-swu-muted">{t('Keine Mitglieder')}</p>;
  }

  return (
    <div
      aria-label={t('Mitglieder')}
      className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-2"
    >
      {members.map((member) => (
        <Link
          key={member.userId}
          to={`/players/${member.userId}`}
          className="group flex min-w-0 flex-col items-center gap-1 border border-swu-border bg-black/20 p-1.5 text-center hover:border-swu-accent hover:bg-white/[0.03] focus-visible:outline focus-visible:outline-2 focus-visible:outline-swu-accent"
        >
          <PlayerAvatar
            name={member.name}
            avatar={member.avatar}
            faction={member.faction}
            decorative
            className="size-12 text-lg sm:size-14"
          />
          <span className="w-full truncate text-xs font-bold text-swu-primary group-hover:text-swu-accent">
            <PlayerName name={member.name} playerId={member.userId} />
          </span>
        </Link>
      ))}
    </div>
  );
}

function AllianceListSection({
  title,
  alliances,
}: {
  title: string;
  alliances: AllianceSummaryDto[];
}) {
  if (alliances.length === 0) return null;

  return (
    <section className="space-y-2">
      <h2 className="text-sm font-bold text-swu-primary">{title}</h2>
      <ul className="divide-y divide-swu-border border border-swu-border bg-swu-surface text-sm">
        {alliances.map((alliance) => (
          <li
            key={alliance.id}
            data-alliance-color={alliance.color ?? undefined}
            className="space-y-2 px-3 py-2"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <div className="min-w-0">
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden
                    className="size-2.5 shrink-0 rounded-full border border-swu-border"
                    style={{ backgroundColor: alliance.color ?? 'transparent' }}
                  />
                  <Link
                    to={`/alliances/${alliance.id}`}
                    className="font-bold text-swu-primary hover:text-swu-accent"
                    style={{ color: alliance.color ?? undefined }}
                  >
                    {alliance.name}
                  </Link>
                </span>
                <p className="pl-[18px] text-xs text-swu-muted">
                  {alliance.factionName}
                </p>
              </div>
              <span className="font-mono text-xs text-swu-muted">
                {t('{{memberCount}} Mitglieder', { memberCount: alliance.memberCount })}
              </span>
            </div>
            {alliance.banner ? (
              <div className="flex flex-col items-start gap-3 sm:flex-row">
                <Link
                  to={`/alliances/${alliance.id}`}
                  aria-label={t('Allianz {{name}} öffnen', { name: alliance.name })}
                  className="block shrink-0 w-fit max-w-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-swu-accent"
                >
                  <img
                    src={alliance.banner.url}
                    alt={t('Banner von {{name}}', { name: alliance.name })}
                    className="max-h-[150px] max-w-full w-auto sm:max-w-[360px]"
                  />
                </Link>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <h3 className="text-xs font-bold text-swu-muted">
                    {t('Mitglieder')}
                  </h3>
                  <AllianceListMembers members={alliance.members} />
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <h3 className="text-xs font-bold text-swu-muted">{t('Mitglieder')}</h3>
                <AllianceListMembers members={alliance.members} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function AllianceListPage() {
  const [alliances, setAlliances] = useState<AllianceSummaryDto[] | null>(null);
  const [mine, setMine] = useState<MyAllianceDto['alliance']>(null);
  const [canSettlerDiplomacy, setCanSettlerDiplomacy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useLiveEffect(() => {
    let cancelled = false;
    Promise.all([
      api.get<AllianceSummaryDto[]>('/alliances'),
      api.get<MyAllianceDto>('/alliances/mine'),
    ])
      .then(([list, own]) => {
        if (cancelled) return;
        setAlliances(list);
        setMine(own.alliance);
        setCanSettlerDiplomacy(own.actions?.settlerDiplomacy === true);
      })
      .catch((err) => {
        if (!cancelled)
          setError(
            getErrorMessage(err, t('Allianzen konnten nicht geladen werden.')),
          );
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-4 p-3 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageHeader segments={[{ label: t('Allianzen') }]} />
        <div className="flex flex-wrap gap-2" data-tutorial="alliance-actions">
          <Link to="/alliances/diplomacy-graph" className={buttonClass}>
            {t('Diplomatische Beziehungen')}
          </Link>
          {alliances && canSettlerDiplomacy && (
            <Link to="/alliances/settlers/diplomacy" className={buttonClass}>
              {t('Siedler-Diplomatie')}
            </Link>
          )}
          {alliances &&
            (mine ? (
              <Link to={`/alliances/${mine.id}`} className={primaryButtonClass}>
                {t('Meine Allianz')}
              </Link>
            ) : (
              <Link to="/alliances/new" className={primaryButtonClass}>
                {t('Allianz gründen')}
              </Link>
            ))}
        </div>
      </div>
      <ErrorMessage message={error} />
      {!alliances && !error && (
        <p className="text-swu-muted">{t('Allianzen werden geladen...')}</p>
      )}
      {alliances && alliances.length === 0 && (
        <p className="text-sm italic text-swu-muted">
          {t('Es gibt noch keine Allianzen.')}
        </p>
      )}
      {alliances && alliances.length > 0 && (
        <div className="space-y-4" data-tutorial="alliance-list">
          <AllianceListSection
            title={t('Offene Allianzen')}
            alliances={alliances.filter(
              (alliance) => alliance.acceptsApplications,
            )}
          />
          <AllianceListSection
            title={t('Geschlossene Allianzen')}
            alliances={alliances.filter(
              (alliance) => !alliance.acceptsApplications,
            )}
          />
        </div>
      )}
    </div>
  );
}

// --- Found ---

export function AllianceFoundPage() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { id } = await api.post<{ id: number }>('/alliances', {
        name,
        description,
      });
      navigate(`/alliances/${id}`);
    } catch (err) {
      setError(
        getErrorMessage(err, t('Die Allianz konnte nicht gegründet werden.')),
      );
      setBusy(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-4 p-3 md:p-6">
      <PageHeader segments={[{ label: t('Allianzen'), to: '/alliances/list' }, { label: t('Allianz gründen') }]} />
      <p className="text-sm text-swu-muted">
        {t('Die Allianz gehört zu Deiner Fraktion. Du wirst ihr Präsident. Bewerbungen sind zunächst geschlossen.')}
      </p>
      <form
        onSubmit={submit}
        className="space-y-3 border border-swu-border bg-swu-surface p-4"
      >
        <Field label={t('Name')} hint={t('5 bis 40 Zeichen')}>
          {(id) => (
            <input
              id={id}
              value={name}
              maxLength={40}
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
            />
          )}
        </Field>
        <Field
          label={t('Beschreibung')}
          hint={t('BBCode erlaubt, höchstens 10.000 Zeichen')}
        >
          {(id) => (
            <textarea
              id={id}
              value={description}
              rows={8}
              maxLength={10000}
              onChange={(e) => setDescription(e.target.value)}
              className={inputClass}
            />
          )}
        </Field>
        <ErrorMessage message={error} />
        <button type="submit" disabled={busy} className={primaryButtonClass}>
          {t('Gründen')}
        </button>
      </form>
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: (id: string) => ReactNode;
}) {
  const id = `alliance-${label.toLowerCase().replace(/[^a-z]+/g, '-')}`;
  return (
    <div className="space-y-1">
      <label
        htmlFor={id}
        className="block text-xs uppercase tracking-wider text-swu-muted"
      >
        {label}
      </label>
      {children(id)}
      {hint && <p className="text-[10px] text-swu-muted">{hint}</p>}
    </div>
  );
}

// --- Detail ---

const FACTION_NAMES: Record<Faction, string> = {
  get REBEL_ALLIANCE() { return t('Rebellenallianz'); },
  get GALACTIC_EMPIRE() { return t('Galaktisches Imperium'); },
};

/** STU shows the faction emblem next to each member name. */
function FactionIcon({ faction }: { faction: Faction | null }) {
  const src = factionAvatarImage(faction);
  if (!faction || !src) return null;
  return (
    <img
      src={src}
      alt={FACTION_NAMES[faction]}
      title={FACTION_NAMES[faction]}
      className="size-4"
    />
  );
}

/** Online status, sent only to members of the same alliance. */
function OnlineBadge({ member }: { member: AllianceMemberDto }) {
  if (member.online === undefined) return null;
  return (
    <span
      className={
        member.online
          ? 'text-[10px] uppercase tracking-wider text-green-400'
          : 'text-[10px] uppercase tracking-wider text-swu-muted'
      }
    >
      {member.online ? t('Online') : t('Offline')}
    </span>
  );
}

function AllianceMembersSection({
  title,
  members,
  actions,
}: {
  title: string;
  members: AllianceMemberDto[];
  actions?: (member: AllianceMemberDto) => ReactNode[];
}) {
  return (
    <section className="space-y-2 border border-swu-border bg-swu-surface p-4">
      <h2 className="text-sm font-bold text-swu-primary">{title}</h2>
      {members.length === 0 ? (
        <p className="text-sm italic text-swu-muted">{t('Keine')}</p>
      ) : (
        <ul className="divide-y divide-swu-border/40">
          {members.map((member) => (
            <li
              key={member.userId}
              className="flex flex-wrap items-center gap-3 py-2 text-sm"
            >
              <Link
                to={`/players/${member.userId}`}
                className="flex items-center gap-2 font-bold text-swu-primary hover:text-swu-accent"
              >
                <PlayerAvatar
                  name={member.name}
                  avatar={member.avatar}
                  faction={member.faction}
                  decorative
                  className="size-9 text-sm"
                />
                <PlayerName name={member.name} playerId={member.userId} />
              </Link>
              <FactionIcon faction={member.faction} />
              <PmLink playerId={member.userId} playerName={member.name} />
              {member.roles.map((role) => (
                <span
                  key={role.id}
                  className="border border-swu-accent/50 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-swu-accent"
                >
                  {role.title}
                </span>
              ))}
              <OnlineBadge member={member} />
              {actions && (
                <span className="ml-auto flex flex-wrap gap-2">
                  {actions(member)}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function useAllianceDetail(id: string | undefined) {
  const [alliance, setAlliance] = useState<AllianceDetailDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!id) return;
    try {
      setAlliance(await api.get<AllianceDetailDto>(`/alliances/${id}`));
      setLoadError(null);
    } catch (err) {
      setAlliance(null);
      setLoadError(
        err instanceof ApiError && err.status === 404
          ? t('Die Allianz existiert nicht.')
          : t('Die Allianz konnte nicht geladen werden.'),
      );
    }
  }, [id]);

  useLiveEffect(() => {
    void reload();
  }, [reload]);

  return { alliance, loadError, reload };
}

/** STU `AllianceProvider::getLeadershipJobs`: group order by directly set right. */
const LEADERSHIP_ORDER = [
  AlliancePermission.FOUNDER,
  AlliancePermission.SUCCESSOR,
  AlliancePermission.DIPLOMATIC,
  AlliancePermission.ALLIANCE_LEADERSHIP,
];

const leadershipRank = (role: AllianceRoleDto) =>
  LEADERSHIP_ORDER.findIndex((p) => role.permissions.includes(p));

/** Leadership roles with their holders: president, vice, diplomat, others. */
function allianceLeadership(alliance: AllianceDetailDto) {
  return alliance.roles
    .filter((role) => leadershipRank(role) >= 0)
    .sort((a, b) => leadershipRank(a) - leadershipRank(b) || a.sort - b.sort)
    .map((role) => ({
      role,
      holders: alliance.members.filter((m) =>
        m.roles.some((r) => r.id === role.id),
      ),
    }))
    .filter(({ holders }) => holders.length > 0);
}

function isAllianceLeader(
  alliance: AllianceDetailDto,
  member: AllianceMemberDto,
): boolean {
  return alliance.roles.some(
    (role) =>
      leadershipRank(role) >= 0 && member.roles.some((r) => r.id === role.id),
  );
}

/** STU „Leitung“: one entry per leadership role and holder, with the role title. */
function AllianceLeadershipSection({
  alliance,
}: {
  alliance: AllianceDetailDto;
}) {
  const entries = allianceLeadership(alliance).flatMap(({ role, holders }) =>
    holders.map((member) => ({ role, member })),
  );
  return (
    <section className="space-y-2 border border-swu-border bg-swu-surface p-4">
      <h2 className="text-sm font-bold text-swu-primary">{t('Leitung')}</h2>
      {entries.length === 0 ? (
        <p className="text-sm italic text-swu-muted">{t('Keine')}</p>
      ) : (
        <ul className="divide-y divide-swu-border/40">
          {entries.map(({ role, member }) => (
            <li
              key={`${role.id}-${member.userId}`}
              className="flex flex-wrap items-center gap-3 py-2 text-sm"
            >
              <Link
                to={`/players/${member.userId}`}
                className="flex items-center gap-2 font-bold text-swu-primary hover:text-swu-accent"
              >
                <PlayerAvatar
                  name={member.name}
                  avatar={member.avatar}
                  faction={member.faction}
                  decorative
                  className={
                    role.founder ? 'size-11 text-base' : 'size-9 text-sm'
                  }
                />
                <PlayerName name={member.name} playerId={member.userId} />
              </Link>
              <FactionIcon faction={member.faction} />
              <PmLink playerId={member.userId} playerName={member.name} />
              <OnlineBadge member={member} />
              <span className="text-xs text-swu-muted">{role.title}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** German sentence for one internal chronicle entry. */
function allianceChronicleText(entry: AllianceChronicleEntryDto): string {
  // Entries before soc-AUD-09a store the fixed office instead of a role title.
  const officeName = (role: unknown): string | null => {
    switch (role) {
      case 'PRESIDENT':
        return t('Präsident');
      case 'VICE':
        return t('Vize-Präsident');
      case 'DIPLOMAT':
        return t('Diplomat');
      default:
        return null;
    }
  };
  const actor = entry.actor?.name ?? t('Ein Siedler');
  const subject = entry.subject?.name ?? t('ein Siedler');
  switch (entry.type) {
    case 'FOUNDED':
      return t('{{actor}} hat die Allianz gegründet', { actor });
    case 'MEMBER_JOINED':
      return t('{{actor}} hat {{subject}} in die Allianz aufgenommen', { actor, subject });
    case 'MEMBER_LEFT':
      return t('{{actor}} hat die Allianz verlassen', { actor });
    case 'MEMBER_KICKED':
      return t('{{actor}} hat {{subject}} aus der Allianz geworfen', { actor, subject });
    case 'ROLE_CHANGED': {
      const { roleTitle, assigned, newRole, previousRole } =
        chronicleMeta(entry);
      if (typeof roleTitle === 'string') {
        return assigned === false
          ? t('{{actor}} hat {{subject}} die Rolle {{roleTitle}} entzogen', { actor, subject, roleTitle })
          : t('{{actor}} hat {{subject}} die Rolle {{roleTitle}} zugewiesen', { actor, subject, roleTitle });
      }
      const newOffice = officeName(newRole);
      return newOffice
        ? t('{{actor}} hat {{subject}} zum {{newOffice}} ernannt', { actor, subject, newOffice })
        : t('{{actor}} hat {{subject}} vom Amt {{office}} abgesetzt', {
            actor,
            subject,
            office: officeName(previousRole) ?? t('unbekannt'),
          });
    }
    case 'PRESIDENCY_TRANSFERRED': {
      const { previousRoles, previousRole } = chronicleMeta(entry);
      const previousOffice = Array.isArray(previousRoles)
        ? previousRoles.join(', ') || null
        : officeName(previousRole);
      return t('{{actor}} hat die Präsidentschaft an {{subject}} übergeben{{value}}', { actor, subject, value: previousOffice ? ` ${t('(zuvor {{previousOffice}})', { previousOffice })}` : '' });
    }
    case 'BANNER_SET':
      return chronicleMeta(entry).replaced === true
        ? t('{{actor}} hat das Banner ersetzt', { actor })
        : t('{{actor}} hat ein Banner gesetzt', { actor });
    case 'BANNER_REMOVED':
      return t('{{actor}} hat das Banner entfernt', { actor });
    case 'AUTOMATIC_SUCCESSION': {
      const { previousPresidentName } = chronicleMeta(entry);
      const previous =
        typeof previousPresidentName === 'string'
          ? previousPresidentName
          : t('dem bisherigen Präsidenten');
      return t('{{subject}} ist automatisch Präsident geworden, nachdem {{previous}} ausgeschieden ist', { subject, previous });
    }
    case 'DETAILS_CHANGED': {
      const { fields, previousName, newName } = chronicleMeta(entry);
      const labels = (Array.isArray(fields) ? fields : [])
        .map((f) => DETAIL_FIELD_LABELS[String(f)])
        .filter(Boolean)
        .join(', ');
      const rename =
        typeof previousName === 'string' && typeof newName === 'string'
          ? t('; Name von „{{previousName}}“ zu „{{newName}}“', { previousName, newName })
          : '';
      return t('{{actor}} hat Allianzdetails geändert{{value}}{{rename}}', { actor, value: labels ? `: ${labels}` : '', rename });
    }
    default:
      return t('Unbekanntes Ereignis');
  }
}

const DETAIL_FIELD_LABELS: Record<string, string> = {
  get name() { return t('Name'); },
  get description() { return t('Beschreibung'); },
  get homepage() { return t('Homepage'); },
  get color() { return t('Farbe'); },
  get titles() { return t('Amtstitel'); },
  get acceptsApplications() { return t('Bewerbungsannahme'); },
};

function chronicleMeta(
  entry: AllianceChronicleEntryDto,
): Record<string, unknown> {
  return entry.metadata ?? {};
}

/** Adds new entries on top and keeps older pages the reader has already loaded. */
function withNewEntries<
  T extends { entries: { id: number }[]; nextCursor: string | null },
>(current: T | null, latest: T): T {
  if (!current || current.entries.length <= latest.entries.length)
    return latest;
  const known = new Set(current.entries.map((entry) => entry.id));
  const added = latest.entries.filter((entry) => !known.has(entry.id));
  return { ...current, entries: [...added, ...current.entries] };
}

export function AllianceChroniclePage() {
  const { id } = useParams<{ id: string }>();
  // Office names come from the alliance's current titles, not from the entry.
  const { alliance } = useAllianceDetail(id);
  const [chronicle, setChronicle] = useState<AllianceChronicleDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  useLiveEffect((background) => {
    if (!id) return;
    let cancelled = false;
    api
      .get<AllianceChronicleDto>(`/alliances/${id}/chronicle`)
      .then((response) => {
        if (!cancelled)
          setChronicle((current) =>
            background ? withNewEntries(current, response) : response,
          );
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            getErrorMessage(err, t('Die Chronik konnte nicht geladen werden.')),
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  async function loadMore() {
    const cursor = chronicle?.nextCursor;
    if (!id || !cursor || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const response = await api.get<AllianceChronicleDto>(
        `/alliances/${id}/chronicle?cursor=${encodeURIComponent(cursor)}`,
      );
      setChronicle((current) =>
        current
          ? {
              entries: [...current.entries, ...response.entries],
              nextCursor: response.nextCursor,
            }
          : response,
      );
    } catch (err) {
      setError(
        getErrorMessage(err, t('Ältere Einträge konnten nicht geladen werden.')),
      );
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="space-y-4 p-3 md:p-6">
      <PageHeader
        segments={[{ label: t('Allianzen'), to: '/alliances/list' }, { label: t('Allianz'), to: `/alliances/${id}` }, { label: t('Allianzchronik') }]}
      />
      <ErrorMessage message={error} />
      {chronicle && (
        <section className="space-y-2 border border-swu-border bg-swu-surface p-4">
          {chronicle.entries.length ? (
            <ol className="space-y-2 text-sm">
              {chronicle.entries.map((entry) => (
                <li
                  key={entry.id}
                  className="border-l-2 border-swu-border pl-3"
                >
                  <p className="font-medium text-swu-text">
                    {allianceChronicleText(entry)}
                  </p>
                  <p className="text-xs text-swu-muted">
                    {dateFormatter().format(new Date(entry.occurredAt))}
                  </p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm italic text-swu-muted">
              {t('Noch keine Einträge vorhanden')}
            </p>
          )}
          {chronicle.nextCursor && (
            <button
              type="button"
              disabled={loadingMore}
              className={buttonClass}
              onClick={() => void loadMore()}
            >
              {loadingMore
                ? t('Ältere Einträge werden geladen...')
                : t('Ältere Einträge laden')}
            </button>
          )}
        </section>
      )}
    </div>
  );
}

/** Actions of a diplomacy area that differ between alliances and Siedler. */
interface RelationshipActions {
  declareWar: (
    counterpartyId: number,
    counterpartyType: DiplomacyPartyType,
  ) => Promise<unknown>;
  offerPeace: (
    counterpartyId: number,
    counterpartyType: DiplomacyPartyType,
  ) => Promise<unknown>;
}

function partyTypeOf(
  relationship: AllianceRelationshipSummaryDto,
): DiplomacyPartyType {
  return relationship.counterpartyType ?? DiplomacyPartyType.ALLIANCE;
}

/** STU links the counterparty: alliance detail or the settler's profile. */
function CounterpartyLink({
  counterparty,
  type,
}: {
  counterparty: AllianceRefDto;
  type: DiplomacyPartyType | undefined;
}) {
  const player = type === DiplomacyPartyType.PLAYER;
  return (
    <Link
      to={
        player ? `/players/${counterparty.id}` : `/alliances/${counterparty.id}`
      }
      className="text-swu-primary hover:text-swu-accent"
    >
      {player ? (
        <PlayerName name={counterparty.name} playerId={counterparty.id} />
      ) : (
        counterparty.name
      )}
    </Link>
  );
}

function permissionsLabel(
  permissions: AllianceRelationshipPermissionsDto,
): string {
  const granted = [
    permissions.treatAsFriend && t('Als Freund behandeln'),
    permissions.shareLivePositions && t('Live-Positionen teilen'),
  ].filter(Boolean);
  return granted.length > 0 ? granted.join(', ') : t('keine');
}

function partyTypeLabel(type: DiplomacyPartyType | undefined) {
  if (type === DiplomacyPartyType.PLAYER) return ` ${t('(Siedler)')}`;
  if (type === DiplomacyPartyType.ALLIANCE) return ` ${t('(Allianz)')}`;
  return '';
}

/** Active relationships with change drafts and end/consent actions, as granted by the server. */
function DiplomacyRelationships({
  relationships,
  permissions,
  busy,
  run,
  actions,
}: {
  relationships: AllianceDiplomacyRelationshipDto[];
  permissions: AllianceDiplomacyManagementDto['permissions'];
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<void>;
  actions: RelationshipActions;
}) {
  const [changeDrafts, setChangeDrafts] = useState<
    Record<
      number,
      { contract: string; treatAsFriend: boolean; shareLivePositions: boolean }
    >
  >({});
  return (
    <section className="space-y-3">
      <h2 className="font-bold text-swu-accent">{t('Aktive Beziehungen')}</h2>
      {relationships.length === 0 ? (
        <p className="text-sm text-swu-muted">{t('Keine aktiven Beziehungen.')}</p>
      ) : (
        relationships.map(({ relationship, change, capabilities }) => (
          <article
            key={relationship.id}
            className="space-y-3 border border-swu-border bg-swu-surface p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold">
                <CounterpartyLink
                  counterparty={relationship.counterparty}
                  type={relationship.counterpartyType}
                />
                {partyTypeLabel(relationship.counterpartyType)}:{' '}
                {relationshipTypeLabel(relationship.type)}
              </h3>
              <div className="flex flex-wrap gap-2">
                {capabilities.declareWar && (
                  <button
                    disabled={busy}
                    className={dangerButtonClass}
                    onClick={() =>
                      void run(() =>
                        actions.declareWar(
                          relationship.counterparty.id,
                          partyTypeOf(relationship),
                        ),
                      )
                    }
                  >
                    {t('Krieg erklären')}
                  </button>
                )}
                {capabilities.offerPeace && (
                  <button
                    disabled={busy}
                    className={buttonClass}
                    onClick={() =>
                      void run(() =>
                        actions.offerPeace(
                          relationship.counterparty.id,
                          partyTypeOf(relationship),
                        ),
                      )
                    }
                  >
                    {t('Frieden anbieten')}
                  </button>
                )}
                {capabilities.end && (
                  <button
                    disabled={busy}
                    className={dangerButtonClass}
                    onClick={() =>
                      void run(() =>
                        api.delete(
                          `/alliances/relationships/${relationship.id}`,
                        ),
                      )
                    }
                  >
                    {t('Beenden')}
                  </button>
                )}
              </div>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-xs">
              <dt className="text-swu-muted">{t('Zeitpunkt')}</dt>
              <dd>{dateFormatter().format(new Date(relationship.startedAt))}</dd>
              <dt className="text-swu-muted">{t('Rechte')}</dt>
              <dd>{permissionsLabel(relationship.permissions)}</dd>
            </dl>
            {relationship.contract && (
              <BbCodeText text={relationship.contract} className="text-sm" />
            )}
            {capabilities.change && !change && (
              <form
                className="grid gap-2 border-t border-swu-border/50 pt-3 md:grid-cols-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const draft = changeDrafts[relationship.id] ?? {
                    contract: relationship.contract,
                    treatAsFriend: relationship.permissions.treatAsFriend,
                    shareLivePositions:
                      relationship.permissions.shareLivePositions,
                  };
                  void run(() =>
                    api.post(
                      `/alliances/relationships/${relationship.id}/changes`,
                      {
                        contract: draft.contract,
                        permissions: {
                          treatAsFriend: draft.treatAsFriend,
                          shareLivePositions: draft.shareLivePositions,
                        },
                      },
                    ),
                  );
                }}
              >
                <label className="space-y-1 text-sm md:col-span-2">
                  <span>{t('Änderungsentwurf')}</span>
                  <textarea
                    aria-label={t('Änderungsentwurf {{name}}', { name: relationship.counterparty.name })}
                    className={inputClass}
                    value={
                      changeDrafts[relationship.id]?.contract ??
                      relationship.contract
                    }
                    onChange={(event) =>
                      setChangeDrafts((drafts) => ({
                        ...drafts,
                        [relationship.id]: {
                          contract: event.target.value,
                          treatAsFriend:
                            drafts[relationship.id]?.treatAsFriend ??
                            relationship.permissions.treatAsFriend,
                          shareLivePositions:
                            drafts[relationship.id]?.shareLivePositions ??
                            relationship.permissions.shareLivePositions,
                        },
                      }))
                    }
                    disabled={busy}
                  />
                </label>
                {permissions[relationship.type].treatAsFriend && (
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={
                        changeDrafts[relationship.id]?.treatAsFriend ??
                        relationship.permissions.treatAsFriend
                      }
                      onChange={(event) =>
                        setChangeDrafts((drafts) => ({
                          ...drafts,
                          [relationship.id]: {
                            contract:
                              drafts[relationship.id]?.contract ??
                              relationship.contract,
                            treatAsFriend: event.target.checked,
                            shareLivePositions:
                              drafts[relationship.id]?.shareLivePositions ??
                              relationship.permissions.shareLivePositions,
                          },
                        }))
                      }
                      disabled={busy}
                    />
                    {t('Als Freund behandeln')}
                  </label>
                )}
                {permissions[relationship.type].shareLivePositions && (
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={
                        changeDrafts[relationship.id]?.shareLivePositions ??
                        relationship.permissions.shareLivePositions
                      }
                      onChange={(event) =>
                        setChangeDrafts((drafts) => ({
                          ...drafts,
                          [relationship.id]: {
                            contract:
                              drafts[relationship.id]?.contract ??
                              relationship.contract,
                            treatAsFriend:
                              drafts[relationship.id]?.treatAsFriend ??
                              relationship.permissions.treatAsFriend,
                            shareLivePositions: event.target.checked,
                          },
                        }))
                      }
                      disabled={busy}
                    />
                    {t('Live-Positionen teilen')}
                  </label>
                )}
                <button type="submit" disabled={busy} className={buttonClass}>
                  {t('Änderung vorschlagen')}
                </button>
              </form>
            )}
            {change && (
              <div className="space-y-2 border-l-2 border-swu-accent pl-3">
                <p className="text-sm font-semibold">
                  {t('Ausstehende Änderung ({{value}})', { value: change.direction === 'SENT' ? t('gesendet') : t('empfangen') })}
                </p>
                <BbCodeText text={change.contract} className="text-sm" />
                <div className="flex flex-wrap gap-2">
                  {capabilities.accept && (
                    <button
                      disabled={busy}
                      className={primaryButtonClass}
                      onClick={() =>
                        void run(() =>
                          api.post(
                            `/alliances/diplomacy/changes/${change.id}/accept`,
                            {},
                          ),
                        )
                      }
                    >
                      {t('Annehmen')}
                    </button>
                  )}
                  {capabilities.decline && (
                    <button
                      disabled={busy}
                      className={buttonClass}
                      onClick={() =>
                        void run(() =>
                          api.post(
                            `/alliances/diplomacy/changes/${change.id}/decline`,
                            {},
                          ),
                        )
                      }
                    >
                      {t('Ablehnen')}
                    </button>
                  )}
                  {capabilities.withdraw && (
                    <button
                      disabled={busy}
                      className={buttonClass}
                      onClick={() =>
                        void run(() =>
                          api.delete(
                            `/alliances/diplomacy/changes/${change.id}`,
                          ),
                        )
                      }
                    >
                      {t('Zurückziehen')}
                    </button>
                  )}
                </div>
              </div>
            )}
          </article>
        ))
      )}
    </section>
  );
}

/** Pending proposals with accept, decline and withdraw as granted by the server. */
function DiplomacyProposals({
  proposals,
  busy,
  run,
}: {
  proposals: AllianceDiplomacyProposalDto[];
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<void>;
}) {
  return (
    <section className="space-y-3">
      <h2 className="font-bold text-swu-accent">{t('Ausstehende Vorschläge')}</h2>
      {proposals.length === 0 ? (
        <p className="text-sm text-swu-muted">{t('Keine ausstehenden Vorschläge.')}</p>
      ) : (
        proposals.map(
          ({
            proposal,
            counterparty,
            counterpartyType,
            direction,
            capabilities,
          }) => (
            <article
              key={proposal.id}
              className="space-y-2 border border-swu-border bg-swu-surface p-4"
            >
              <p className="font-semibold">
                <CounterpartyLink
                  counterparty={counterparty}
                  type={counterpartyType}
                />
                {partyTypeLabel(counterpartyType)}:{' '}
                {relationshipTypeLabel(proposal.type)} (
                {direction === 'SENT' ? t('gesendet') : t('empfangen')})
              </p>
              <BbCodeText text={proposal.contract} className="text-sm" />
              <div className="flex flex-wrap gap-2">
                {capabilities.accept && (
                  <button
                    disabled={busy}
                    className={primaryButtonClass}
                    onClick={() =>
                      void run(() =>
                        api.post(
                          `/alliances/diplomacy/proposals/${proposal.id}/accept`,
                          {},
                        ),
                      )
                    }
                  >
                    {t('Annehmen')}
                  </button>
                )}
                {capabilities.decline && (
                  <button
                    disabled={busy}
                    className={buttonClass}
                    onClick={() =>
                      void run(() =>
                        api.post(
                          `/alliances/diplomacy/proposals/${proposal.id}/decline`,
                          {},
                        ),
                      )
                    }
                  >
                    {t('Ablehnen')}
                  </button>
                )}
                {capabilities.withdraw && (
                  <button
                    disabled={busy}
                    className={buttonClass}
                    onClick={() =>
                      void run(() =>
                        api.delete(
                          `/alliances/diplomacy/proposals/${proposal.id}`,
                        ),
                      )
                    }
                  >
                    {t('Zurückziehen')}
                  </button>
                )}
              </div>
            </article>
          ),
        )
      )}
    </section>
  );
}

/** Proposal dialog shared by alliances and Siedler; the counterparty picker is supplied. */
function DiplomacyProposalForm({
  permissions,
  busy,
  picker,
  canSubmit,
  onSubmit,
}: {
  permissions: AllianceDiplomacyManagementDto['permissions'];
  busy: boolean;
  picker: ReactNode;
  canSubmit: boolean;
  onSubmit: (proposal: {
    type: AllianceRelationshipType;
    contract: string;
    permissions: AllianceRelationshipPermissionsDto;
  }) => void;
}) {
  const [type, setType] = useState<AllianceRelationshipType>(
    AllianceRelationshipType.FRIENDSHIP,
  );
  const [contract, setContract] = useState('');
  const [treatAsFriend, setTreatAsFriend] = useState(false);
  const [shareLivePositions, setShareLivePositions] = useState(false);
  const allowedPermissions = permissions[type] ?? {
    treatAsFriend: false,
    shareLivePositions: false,
  };
  return (
    <form
      className="grid gap-3 md:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!canSubmit) return;
        onSubmit({
          type,
          contract,
          permissions: { treatAsFriend, shareLivePositions },
        });
      }}
    >
      {picker}
      <label className="space-y-1 text-sm">
        <span>{t('Beziehungstyp')}</span>
        <select
          aria-label={t('Beziehungstyp')}
          className={inputClass}
          value={type}
          onChange={(event) => {
            const next = event.target.value as AllianceRelationshipType;
            setType(next);
            setTreatAsFriend(false);
            setShareLivePositions(false);
          }}
          disabled={busy}
        >
          {Object.values(AllianceRelationshipType).map((value) => (
            <option key={value} value={value}>
              {relationshipTypeLabel(value)}
            </option>
          ))}
        </select>
      </label>
      <label className="space-y-1 text-sm md:col-span-2">
        <span>{t('Vertragsentwurf')}</span>
        <textarea
          aria-label={t('Vertragsentwurf')}
          className={inputClass}
          value={contract}
          onChange={(event) => setContract(event.target.value)}
          disabled={busy}
        />
      </label>
      {allowedPermissions.treatAsFriend && (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={treatAsFriend}
            onChange={(event) => setTreatAsFriend(event.target.checked)}
            disabled={busy}
          />
          {t('Als Freund behandeln')}
        </label>
      )}
      {allowedPermissions.shareLivePositions && (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={shareLivePositions}
            onChange={(event) => setShareLivePositions(event.target.checked)}
            disabled={busy}
          />
          {t('Live-Positionen teilen')}
        </label>
      )}
      <button
        type="submit"
        disabled={busy || !canSubmit}
        className={primaryButtonClass}
      >
        {t('Vorschlag senden')}
      </button>
    </form>
  );
}

interface CounterpartyTarget {
  type: DiplomacyPartyType;
  id: number;
  name: string;
}

/** Search for alliance-less players of the viewer's faction (id and name only), plus optional alliances. */
function SettlerPicker({
  searchPath,
  busy,
  onError,
  setBusy,
  actions,
  alliances = [],
}: {
  searchPath: string;
  busy: boolean;
  onError: (message: string | null) => void;
  setBusy: (busy: boolean) => void;
  actions: {
    negotiate: (target: CounterpartyTarget) => void;
    declareWar?: (target: CounterpartyTarget) => Promise<unknown>;
  };
  alliances?: AllianceRefDto[];
}) {
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState<string | null>(null);
  const [results, setResults] = useState<SettlerCounterpartyDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);

  async function search(text: string, cursor: string | null) {
    setBusy(true);
    onError(null);
    try {
      const params = new URLSearchParams({ q: text });
      if (cursor) params.set('cursor', cursor);
      const page = await api.get<SettlerCounterpartyPageDto>(
        `${searchPath}?${params.toString()}`,
      );
      setSearched(text);
      setResults((current) =>
        cursor ? [...current, ...page.players] : page.players,
      );
      setNextCursor(page.nextCursor);
    } catch (err) {
      onError(getErrorMessage(err, t('Die Suche ist fehlgeschlagen.')));
    } finally {
      setBusy(false);
    }
  }

  const rows: CounterpartyTarget[] = [
    ...alliances.map((alliance) => ({
      type: DiplomacyPartyType.ALLIANCE,
      id: alliance.id,
      name: alliance.name,
    })),
    ...results.map((player) => ({
      type: DiplomacyPartyType.PLAYER,
      id: player.id,
      name: player.name,
    })),
  ];

  return (
    <section className="space-y-3 border border-swu-border bg-swu-surface p-4">
      <h2 className="font-bold text-swu-accent">
        {t('Siedler als Gegenpartei wählen')}
      </h2>
      <p className="text-sm text-swu-muted">
        {t('Es werden nur Siedler ohne Allianz derselben Fraktion angezeigt.')}
      </p>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void search(query.trim(), null);
        }}
      >
        <label className="space-y-1 text-sm">
          <span>{t('Siedler suchen')}</span>
          <input
            aria-label={t('Siedler suchen')}
            className={inputClass}
            value={query}
            maxLength={40}
            onChange={(event) => setQuery(event.target.value)}
            disabled={busy}
          />
        </label>
        <button type="submit" disabled={busy} className={primaryButtonClass}>
          {t('Suchen')}
        </button>
      </form>
      {searched !== null && results.length === 0 && (
        <p className="text-sm text-swu-muted">{t('Keine Siedler gefunden.')}</p>
      )}
      <ul className="space-y-1 text-sm">
        {rows.map((target) => {
          const label =
            target.type === DiplomacyPartyType.ALLIANCE
              ? t('Allianz {{name}}', { name: target.name })
              : target.name;
          return (
            <li
              key={`${target.type}-${target.id}`}
              className="flex items-center justify-between gap-2"
            >
              <span>{label}</span>
              <button
                disabled={busy}
                aria-label={t('Verhandeln: {{label}}', { label })}
                className={buttonClass}
                onClick={() => actions.negotiate(target)}
              >
                {t('Verhandeln')}
              </button>
              {actions.declareWar && (
                <button
                  disabled={busy}
                  aria-label={t('Krieg erklären: {{label}}', { label })}
                  className={dangerButtonClass}
                  onClick={() => {
                    void actions.declareWar?.(target).then(() => {
                      setResults([]);
                      setSearched(null);
                      setNextCursor(null);
                    });
                  }}
                >
                  {t('Krieg erklären')}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {nextCursor && (
        <button
          disabled={busy}
          className={buttonClass}
          onClick={() => void search(searched ?? '', nextCursor)}
        >
          {t('Mehr laden')}
        </button>
      )}
    </section>
  );
}

export function AllianceDiplomacyPage() {
  const { id } = useParams<{ id: string }>();
  const [management, setManagement] =
    useState<AllianceDiplomacyManagementDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [recipientAllianceId, setRecipientAllianceId] = useState('');
  const [negotiateWith, setNegotiateWith] = useState<CounterpartyTarget | null>(
    null,
  );

  const reload = useCallback(async () => {
    if (!id) return;
    setManagement(
      await api.get<AllianceDiplomacyManagementDto>(
        `/alliances/${id}/diplomacy`,
      ),
    );
  }, [id]);

  useLiveEffect(() => {
    void reload().catch((err) =>
      setError(
        getErrorMessage(
          err,
          t('Die Diplomatieverwaltung konnte nicht geladen werden.'),
        ),
      ),
    );
  }, [reload]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await reload();
    } catch (err) {
      setError(
        getErrorMessage(err, t('Die diplomatische Aktion ist fehlgeschlagen.')),
      );
    } finally {
      setBusy(false);
    }
  }

  if (!management && !error) {
    return (
      <p className="p-6 text-swu-muted">{t('Diplomatieverwaltung wird geladen...')}</p>
    );
  }

  return (
    <div className="max-w-5xl space-y-6 p-3 md:p-6">
      <PageHeader
        segments={[{ label: t('Allianzen'), to: '/alliances/list' }, { label: t('Allianz'), to: `/alliances/${id}` }, { label: t('Diplomatieverwaltung') }]}
      />
      <ErrorMessage message={error} />
      {!management ? null : (
        <>
          {management.capabilities.create && !negotiateWith && (
            <section className="space-y-3 border border-swu-border bg-swu-surface p-4">
              <h2 className="font-bold text-swu-accent">
                {t('Beziehung vorschlagen')}
              </h2>
              <DiplomacyProposalForm
                permissions={management.permissions}
                busy={busy}
                canSubmit={!!id && !!recipientAllianceId}
                onSubmit={(proposal) =>
                  void run(() =>
                    api.post(`/alliances/${id}/diplomacy/proposals`, {
                      recipientAllianceId: Number(recipientAllianceId),
                      ...proposal,
                    }),
                  )
                }
                picker={
                  <label className="space-y-1 text-sm">
                    <span>{t('Zielallianz')}</span>
                    <select
                      aria-label={t('Zielallianz')}
                      className={inputClass}
                      value={recipientAllianceId}
                      onChange={(event) =>
                        setRecipientAllianceId(event.target.value)
                      }
                      disabled={busy}
                    >
                      <option value="">{t('Bitte wählen')}</option>
                      {management.targets.map((target) => (
                        <option key={target.id} value={target.id}>
                          {target.name}
                        </option>
                      ))}
                    </select>
                  </label>
                }
              />
            </section>
          )}

          {management.capabilities.create && negotiateWith && (
            <section className="space-y-3 border border-swu-border bg-swu-surface p-4">
              <h2 className="font-bold text-swu-accent">
                {t('Beziehung vorschlagen')}
              </h2>
              <DiplomacyProposalForm
                permissions={management.permissions}
                busy={busy}
                canSubmit={!!id}
                onSubmit={(proposal) =>
                  void run(async () => {
                    await api.post(`/alliances/${id}/diplomacy/proposals`, {
                      recipientPlayerId: negotiateWith.id,
                      ...proposal,
                    });
                    setNegotiateWith(null);
                  })
                }
                picker={
                  <div className="space-y-1 text-sm md:col-span-2">
                    <p>
                      {t('Gegenpartei (Siedler):')}{' '}
                      <strong>
                        <PlayerName name={negotiateWith.name} />
                      </strong>
                    </p>
                    <button
                      type="button"
                      className={buttonClass}
                      onClick={() => setNegotiateWith(null)}
                    >
                      {t('Abbrechen')}
                    </button>
                  </div>
                }
              />
            </section>
          )}

          {management.capabilities.create && id && (
            <SettlerPicker
              searchPath={`/alliances/${id}/diplomacy/counterparties`}
              busy={busy}
              onError={setError}
              setBusy={setBusy}
              actions={{
                negotiate: setNegotiateWith,
                declareWar: (target) =>
                  run(() =>
                    api.post(
                      `/alliances/${id}/relationships/players/${target.id}/war`,
                      {},
                    ),
                  ),
              }}
            />
          )}

          <DiplomacyRelationships
            relationships={management.relationships}
            permissions={management.permissions}
            busy={busy}
            run={run}
            actions={{
              declareWar: (counterpartyId, type) =>
                api.post(
                  type === DiplomacyPartyType.PLAYER
                    ? `/alliances/${id}/relationships/players/${counterpartyId}/war`
                    : `/alliances/${id}/relationships/${counterpartyId}/war`,
                  {},
                ),
              offerPeace: (counterpartyId, type) =>
                api.post(`/alliances/${id}/diplomacy/proposals`, {
                  ...(type === DiplomacyPartyType.PLAYER
                    ? { recipientPlayerId: counterpartyId }
                    : { recipientAllianceId: counterpartyId }),
                  type: AllianceRelationshipType.PEACE,
                }),
            }}
          />

          <DiplomacyProposals
            proposals={management.proposals}
            busy={busy}
            run={run}
          />
        </>
      )}
    </div>
  );
}

// --- Siedler diplomacy ---

/** Diplomacy area of an alliance-less player; the server derives the party. */
export function SettlerDiplomacyPage() {
  const [management, setManagement] =
    useState<SettlerDiplomacyManagementDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [negotiateWith, setNegotiateWith] = useState<CounterpartyTarget | null>(
    null,
  );

  const reload = useCallback(async () => {
    setManagement(
      await api.get<SettlerDiplomacyManagementDto>(
        '/alliances/settlers/diplomacy',
      ),
    );
  }, []);

  useLiveEffect(() => {
    void reload().catch((err) =>
      setError(
        getErrorMessage(
          err,
          t('Die Siedler-Diplomatie konnte nicht geladen werden.'),
        ),
      ),
    );
  }, [reload]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await reload();
    } catch (err) {
      setError(
        getErrorMessage(err, t('Die diplomatische Aktion ist fehlgeschlagen.')),
      );
    } finally {
      setBusy(false);
    }
  }

  if (!management && !error) {
    return (
      <p className="p-6 text-swu-muted">{t('Siedler-Diplomatie wird geladen...')}</p>
    );
  }

  return (
    <div className="max-w-5xl space-y-6 p-3 md:p-6">
      <PageHeader segments={[{ label: t('Allianzen'), to: '/alliances/list' }, { label: t('Siedler-Diplomatie') }]} />
      <ErrorMessage message={error} />
      {!management ? null : (
        <>
          {(management.capabilities.create ||
            management.capabilities.declareWar) && (
            <SettlerPicker
              searchPath="/alliances/settlers/counterparties"
              busy={busy}
              onError={setError}
              setBusy={setBusy}
              alliances={management.targets ?? []}
              actions={{
                negotiate: setNegotiateWith,
                ...(management.capabilities.declareWar
                  ? {
                      declareWar: (target: CounterpartyTarget) =>
                        run(() =>
                          api.post(
                            target.type === DiplomacyPartyType.ALLIANCE
                              ? `/alliances/settlers/alliances/${target.id}/war`
                              : `/alliances/settlers/${target.id}/war`,
                            {},
                          ),
                        ),
                    }
                  : {}),
              }}
            />
          )}

          {management.capabilities.create && negotiateWith && (
            <section className="space-y-3 border border-swu-border bg-swu-surface p-4">
              <h2 className="font-bold text-swu-accent">
                {t('Beziehung vorschlagen')}
              </h2>
              <DiplomacyProposalForm
                permissions={management.permissions}
                busy={busy}
                canSubmit
                onSubmit={(proposal) =>
                  void run(async () => {
                    await api.post('/alliances/settlers/diplomacy/proposals', {
                      ...(negotiateWith.type === DiplomacyPartyType.ALLIANCE
                        ? { recipientAllianceId: negotiateWith.id }
                        : { recipientPlayerId: negotiateWith.id }),
                      ...proposal,
                    });
                    setNegotiateWith(null);
                  })
                }
                picker={
                  <p className="text-sm md:col-span-2">
                    {t('Gegenpartei:')}{' '}
                    <strong>
                      {negotiateWith.type === DiplomacyPartyType.ALLIANCE
                        ? t('Allianz {{name}}', { name: negotiateWith.name })
                        : negotiateWith.name}
                    </strong>
                  </p>
                }
              />
            </section>
          )}

          <DiplomacyRelationships
            relationships={management.relationships}
            permissions={management.permissions}
            busy={busy}
            run={run}
            actions={{
              declareWar: (counterpartyId, type) =>
                api.post(
                  type === DiplomacyPartyType.ALLIANCE
                    ? `/alliances/settlers/alliances/${counterpartyId}/war`
                    : `/alliances/settlers/${counterpartyId}/war`,
                  {},
                ),
              offerPeace: (counterpartyId, type) =>
                api.post('/alliances/settlers/diplomacy/proposals', {
                  ...(type === DiplomacyPartyType.ALLIANCE
                    ? { recipientAllianceId: counterpartyId }
                    : { recipientPlayerId: counterpartyId }),
                  type: AllianceRelationshipType.PEACE,
                }),
            }}
          />

          <DiplomacyProposals
            proposals={management.proposals}
            busy={busy}
            run={run}
          />
        </>
      )}
    </div>
  );
}

export function AllianceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { alliance, loadError, reload } = useAllianceDetail(id);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [contracts, setContracts] = useState<Record<number, string>>({});
  const [loadingContractId, setLoadingContractId] = useState<number | null>(
    null,
  );
  const [chronicle, setChronicle] =
    useState<AllianceDiplomacyChronicleDto | null>(null);
  const [loadingMoreChronicle, setLoadingMoreChronicle] = useState(false);
  const [chronicleLoadMoreError, setChronicleLoadMoreError] = useState<
    string | null
  >(null);

  const reloadChronicle = useCallback(async () => {
    if (!id) return;
    try {
      const response = await api.get<AllianceDiplomacyChronicleDto>(
        `/alliances/${id}/diplomacy/chronicle`,
      );
      setChronicle((current) =>
        Array.isArray(response?.entries)
          ? withNewEntries(current, response)
          : null,
      );
      setChronicleLoadMoreError(null);
    } catch {
      setChronicle(null);
    }
  }, [id]);

  async function loadMoreChronicle() {
    const cursor = chronicle?.nextCursor;
    if (!id || !cursor || loadingMoreChronicle) return;

    setLoadingMoreChronicle(true);
    setChronicleLoadMoreError(null);
    try {
      const response = await api.get<AllianceDiplomacyChronicleDto>(
        `/alliances/${id}/diplomacy/chronicle?cursor=${encodeURIComponent(cursor)}`,
      );
      if (!Array.isArray(response?.entries)) return;
      setChronicle((current) =>
        current
          ? {
              entries: [...current.entries, ...response.entries],
              nextCursor: response.nextCursor,
            }
          : current,
      );
    } catch (err) {
      setChronicleLoadMoreError(
        getErrorMessage(
          err,
          t('Weitere Chronik-Einträge konnten nicht geladen werden.'),
        ),
      );
    } finally {
      setLoadingMoreChronicle(false);
    }
  }

  useEffect(() => {
    if (!alliance) return;
    void reloadChronicle();
  }, [alliance, reloadChronicle]);

  async function loadContract(relationship: AllianceRelationshipSummaryDto) {
    if (!id || contracts[relationship.id] !== undefined) return;
    setLoadingContractId(relationship.id);
    setError(null);
    try {
      const result = await api.get<AllianceRelationshipContractDto>(
        `/alliances/${id}/relationships/${relationship.id}/contract`,
      );
      setContracts((current) => ({
        ...current,
        [relationship.id]: result.contract,
      }));
    } catch (err) {
      setError(
        getErrorMessage(err, t('Das Vertragswerk konnte nicht geladen werden.')),
      );
    } finally {
      setLoadingContractId(null);
    }
  }

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await Promise.all([reload(), reloadChronicle()]);
    } catch (err) {
      setError(getErrorMessage(err, t('Die Aktion ist fehlgeschlagen.')));
    } finally {
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <div className="space-y-4 p-3 md:p-6">
        <BackLink to="/alliances/list" label={t('Allianzen')} />
        <p className="text-swu-muted">{loadError}</p>
      </div>
    );
  }
  if (!alliance) {
    return (
      <div className="p-3 text-swu-muted md:p-6">{t('Allianz wird geladen...')}</div>
    );
  }

  const base = `/alliances/${alliance.id}`;
  const { actions } = alliance.viewer;

  return (
    <div className="space-y-4 p-3 md:p-6">
      <PageHeader segments={[{ label: t('Allianzen'), to: '/alliances/list' }, { label: alliance.name }]} />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_19rem]">
        <main className="min-w-0 space-y-4">
          {alliance.banner && (
            <img
              src={alliance.banner.url}
              alt={t('Banner von {{name}}', { name: alliance.name })}
              className="mx-auto h-auto max-w-full border border-swu-border"
            />
          )}

          <section className="space-y-3 border border-swu-border bg-swu-surface p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <PageTitle color={alliance.color}>{alliance.name}</PageTitle>
              <div className="flex flex-wrap gap-2" data-tutorial="alliance-actions">
                {actions.apply && (
                  <button
                    type="button"
                    disabled={busy}
                    className={primaryButtonClass}
                    onClick={() =>
                      void run(() => api.post(`${base}/applications`, {}))
                    }
                  >
                    {t('Bewerben')}
                  </button>
                )}
                {actions.withdrawApplication && (
                  <button
                    type="button"
                    disabled={busy}
                    className={buttonClass}
                    onClick={() =>
                      void run(() => api.delete(`${base}/applications/mine`))
                    }
                  >
                    {t('Bewerbung zurückziehen')}
                  </button>
                )}
                {alliance.viewer.permissions !== null && (
                  <Link to="/alliances/list" className={buttonClass}>
                    {t('Allianzliste')}
                  </Link>
                )}
                {actions.manageApplications && (
                  <Link to={`${base}/applications`} className={buttonClass}>
                    {t('Bewerbungen anzeigen')}
                  </Link>
                )}
                {(actions.editDetails ||
                  actions.manageBanner ||
                  actions.leave ||
                  actions.dissolve ||
                  alliance.members.some((member) =>
                    Object.values(member.actions).some(Boolean),
                  )) && (
                  <Link to={`${base}/edit`} className={buttonClass}>
                    {t('Editieren')}
                  </Link>
                )}
                {actions.readForum && (
                  <Link to={`${base}/forum`} className={buttonClass}>
                    {t('Forum')}
                  </Link>
                )}
                {actions.viewMemberOperations && (
                  <Link to={`${base}/member-overview`} className={buttonClass}>
                    {t('Mitgliederübersicht öffnen')}
                  </Link>
                )}
                {actions.viewChronicle && (
                  <Link to={`${base}/chronicle`} className={buttonClass}>
                    {t('Chronik lesen')}
                  </Link>
                )}
                {actions.manageDiplomacy && (
                  <Link to={`${base}/diplomacy`} className={buttonClass}>
                    {t('Diplomatieverwaltung')}
                  </Link>
                )}
              </div>
            </div>
            <ErrorMessage message={error} />
          </section>

          <section className="border border-swu-border bg-swu-surface p-4">
            {alliance.renderedDescription.trim() ? (
              <BbCodeText
                text={alliance.renderedDescription}
                allowBannerImages
                className="text-sm text-swu-text whitespace-pre-wrap"
              />
            ) : (
              <p className="text-sm italic text-swu-muted">
                {t('Keine Allianz-Beschreibung hinterlegt')}
              </p>
            )}
          </section>

          <section className="space-y-2 border border-swu-border bg-swu-surface p-4">
            <h2 className="text-sm font-bold text-swu-primary">
              {t('Diplomatie-Chronik')}
            </h2>
            {chronicle?.entries.length ? (
              <ol className="space-y-2 text-sm">
                {chronicle.entries.map((entry) => (
                  <li
                    key={entry.id}
                    className="border-l-2 border-swu-border pl-3"
                  >
                    <p className="font-medium text-swu-text">
                      {chronicleEventLabel(entry)}: {entry.firstAlliance.name} –{' '}
                      {entry.secondAlliance.name}
                      {entry.relationship.vassalage &&
                        ` (${entry.relationship.vassalage.lordAllianceId === alliance.id ? t('Lehnsherr') : t('Vasall')})`}
                    </p>
                    <p className="text-xs text-swu-muted">
                      <PlayerName name={entry.actor?.name ?? t('Unbekannt')} /> ·{' '}
                      {dateFormatter().format(new Date(entry.occurredAt))}
                    </p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm italic text-swu-muted">
                {t('Keine öffentlichen Diplomatieereignisse vorhanden')}
              </p>
            )}
            {chronicleLoadMoreError && (
              <p role="alert" className="text-sm text-red-300">
                {chronicleLoadMoreError}
              </p>
            )}
            {chronicle?.nextCursor && (
              <button
                type="button"
                disabled={loadingMoreChronicle}
                className={buttonClass}
                onClick={() => void loadMoreChronicle()}
              >
                {loadingMoreChronicle
                  ? t('Ältere Ereignisse werden geladen...')
                  : t('Ältere Ereignisse laden')}
              </button>
            )}
          </section>

          {alliance.relationships.length > 0 && (
            <section className="space-y-3 border border-swu-border bg-swu-surface p-4">
              <h2 className="text-sm font-bold text-swu-primary">
                {t('Aktive Beziehungen')}
              </h2>
              <ul className="divide-y divide-swu-border/40">
                {alliance.relationships.map((relationship) => {
                  const isLord =
                    relationship.vassalage?.lordAllianceId === alliance.id;
                  const isVassal =
                    relationship.vassalage?.vassalAllianceId === alliance.id;
                  const labels = [
                    relationship.permissions.treatAsFriend
                      ? t('Als Freund behandeln')
                      : null,
                    relationship.permissions.shareLivePositions
                      ? t('Live-Kartenpositionen teilen')
                      : null,
                  ].filter(Boolean);
                  return (
                    <li
                      key={relationship.id}
                      className="space-y-2 py-3 text-sm"
                    >
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <Link
                          to={
                            relationship.counterpartyType ===
                            DiplomacyPartyType.PLAYER
                              ? `/players/${relationship.counterparty.id}`
                              : `/alliances/${relationship.counterparty.id}`
                          }
                          className="font-bold text-swu-primary hover:text-swu-accent"
                          style={{
                            color: relationship.counterparty.color ?? undefined,
                          }}
                        >
                          {relationship.counterpartyType ===
                          DiplomacyPartyType.PLAYER ? (
                            <PlayerName
                              name={relationship.counterparty.name}
                              playerId={relationship.counterparty.id}
                            />
                          ) : (
                            relationship.counterparty.name
                          )}
                        </Link>
                        <span>{relationshipTypeLabel(relationship.type)}</span>
                        <span className="text-xs text-swu-muted">
                          {t('seit {{value}}', { value: dateFormatter().format(
                            new Date(relationship.startedAt),
                          ) })}
                        </span>
                      </div>
                      {relationship.vassalage && (
                        <p className="text-xs text-swu-muted">
                          {isLord
                            ? t('Lehnsherr von {{name}}', { name: relationship.counterparty.name })
                            : isVassal
                              ? t('Vasall von {{name}}', { name: relationship.counterparty.name })
                              : null}
                        </p>
                      )}
                      {labels.length > 0 && (
                        <p className="text-xs text-swu-muted">
                          {labels.join(' · ')}
                        </p>
                      )}
                      {relationship.hasContract && (
                        <div className="space-y-2">
                          <button
                            type="button"
                            disabled={loadingContractId === relationship.id}
                            className={buttonClass}
                            onClick={() => void loadContract(relationship)}
                          >
                            {loadingContractId === relationship.id
                              ? t('Vertragswerk wird geladen...')
                              : t('Vertragswerk anzeigen')}
                          </button>
                          {contracts[relationship.id] !== undefined && (
                            <BbCodeText
                              text={contracts[relationship.id]}
                              className="border border-swu-border/60 bg-swu-bg/50 p-3 text-sm whitespace-pre-wrap"
                            />
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </main>

        <aside className="space-y-4 xl:sticky xl:top-4 xl:self-start">
          <AllianceLeadershipSection alliance={alliance} />
          <AllianceMembersSection
            title={t('Mitglieder')}
            members={alliance.members.filter(
              (member) => !isAllianceLeader(alliance, member),
            )}
          />
          <section className="space-y-2 border border-swu-border bg-swu-surface p-4">
            <h2 className="text-sm font-bold text-swu-primary">{t('Fakten')}</h2>
            <dl className="grid gap-x-3 gap-y-1 text-sm grid-cols-[auto_1fr]">
              <dt className="text-swu-muted">{t('Fraktion')}</dt>
              <dd className="text-swu-primary">{alliance.factionName}</dd>
              <dt className="text-swu-muted">{t('Gegründet')}</dt>
              <dd>{dateFormatter().format(new Date(alliance.foundedAt))}</dd>
              <dt className="text-swu-muted">{t('Mitglieder')}</dt>
              <dd>{alliance.memberCount}</dd>
              <dt className="text-swu-muted">{t('Aufnahme')}</dt>
              <dd>{alliance.acceptsApplications ? t('offen') : t('geschlossen')}</dd>
              {alliance.homepage && (
                <>
                  <dt className="text-swu-muted">{t('Homepage')}</dt>
                  <dd className="truncate">
                    <a
                      href={alliance.homepage}
                      target="_blank"
                      rel="noreferrer"
                      className="text-swu-accent underline hover:text-swu-primary"
                    >
                      {alliance.homepage}
                    </a>
                  </dd>
                </>
              )}
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}

// --- Applications ---

export function AllianceApplicationsPage() {
  const { id } = useParams<{ id: string }>();
  const { alliance, loadError, reload } = useAllianceDetail(id);
  const [applications, setApplications] = useState<
    AllianceApplicationDto[] | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reloadApplications = useCallback(async () => {
    if (!id) return;
    setApplications(
      await api.get<AllianceApplicationDto[]>(`/alliances/${id}/applications`),
    );
  }, [id]);

  useEffect(() => {
    if (!alliance?.viewer.actions.manageApplications) return;
    void reloadApplications().catch((err) =>
      setError(
        getErrorMessage(err, t('Bewerbungen konnten nicht geladen werden.')),
      ),
    );
  }, [alliance, reloadApplications]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await Promise.all([reload(), reloadApplications()]);
    } catch (err) {
      setError(getErrorMessage(err, t('Die Aktion ist fehlgeschlagen.')));
    } finally {
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <div className="space-y-4 p-3 md:p-6">
        <BackLink to="/alliances/list" label={t('Allianzen')} />
        <p className="text-swu-muted">{loadError}</p>
      </div>
    );
  }
  if (!alliance) {
    return (
      <div className="p-3 text-swu-muted md:p-6">{t('Allianz wird geladen...')}</div>
    );
  }
  if (!alliance.viewer.actions.manageApplications) {
    return (
      <div className="space-y-4 p-3 md:p-6">
        <BackLink to={`/alliances/${alliance.id}`} label={alliance.name} />
        <p className="text-swu-muted">
          {t('Du darfst die Bewerbungen dieser Allianz nicht verwalten.')}
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-4 p-3 md:p-6">
      <PageHeader
        segments={[{ label: t('Allianzen'), to: '/alliances/list' }, { label: alliance.name, to: `/alliances/${alliance.id}` }, { label: t('Bewerbungen') }]}
      />
      <ErrorMessage message={error} />
      {applications === null && !error ? (
        <p className="text-swu-muted">{t('Bewerbungen werden geladen...')}</p>
      ) : applications?.length === 0 ? (
        <p className="text-sm italic text-swu-muted">
          {t('Keine offenen Bewerbungen')}
        </p>
      ) : (
        <ul className="divide-y divide-swu-border/40 border border-swu-border bg-swu-surface px-4">
          {applications?.map((application) => (
            <li
              key={application.id}
              className="flex flex-wrap items-center gap-3 py-3 text-sm"
            >
              <Link
                to={`/players/${application.userId}`}
                className="font-bold text-swu-primary hover:text-swu-accent"
              >
                <PlayerName name={application.name} />
              </Link>
              <span className="text-xs text-swu-muted">
                {dateFormatter().format(new Date(application.createdAt))}
              </span>
              <span className="ml-auto flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  className={primaryButtonClass}
                  onClick={() =>
                    void run(() =>
                      api.post(
                        `/alliances/applications/${application.id}/accept`,
                        {},
                      ),
                    )
                  }
                >
                  {t('Annehmen')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className={dangerButtonClass}
                  onClick={() =>
                    void run(() =>
                      api.post(
                        `/alliances/applications/${application.id}/decline`,
                        {},
                      ),
                    )
                  }
                >
                  {t('Ablehnen')}
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// --- Edit ---

export function AllianceEditPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { alliance, loadError, reload } = useAllianceDetail(id);
  const [form, setForm] = useState<Required<UpdateAllianceRequest> | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [promoting, setPromoting] = useState<number | null>(null);

  // Reloads must not overwrite what the player is typing.
  const formAllianceId = useRef<number | null>(null);
  useEffect(() => {
    if (!alliance || formAllianceId.current === alliance.id) return;
    formAllianceId.current = alliance.id;
    setForm({
      name: alliance.name,
      description: alliance.description,
      homepage: alliance.homepage,
      color: alliance.color ?? '',
      acceptsApplications: alliance.acceptsApplications,
    });
  }, [alliance]);

  if (loadError) {
    return (
      <div className="space-y-4 p-3 md:p-6">
        <BackLink to="/alliances/list" label={t('Allianzen')} />
        <p className="text-swu-muted">{loadError}</p>
      </div>
    );
  }
  if (!alliance || !form) {
    return (
      <div className="p-3 text-swu-muted md:p-6">{t('Allianz wird geladen...')}</div>
    );
  }
  const canEdit =
    alliance.viewer.actions.editDetails ||
    alliance.viewer.actions.manageBanner ||
    alliance.viewer.actions.manageRoles ||
    alliance.viewer.actions.leave ||
    alliance.viewer.actions.dissolve ||
    alliance.members.some((member) =>
      Object.values(member.actions).some(Boolean),
    );
  if (!canEdit) {
    return (
      <div className="space-y-4 p-3 md:p-6">
        <BackLink to={`/alliances/${alliance.id}`} label={alliance.name} />
        <p className="text-swu-muted">
          {t('Du darfst diese Allianz nicht bearbeiten.')}
        </p>
      </div>
    );
  }

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm({ ...form, [key]: value });

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!form || !alliance) return;
    setBusy(true);
    setError(null);
    try {
      await api.patch(`/alliances/${alliance.id}`, form);
      navigate(`/alliances/${alliance.id}`);
    } catch (err) {
      setError(
        getErrorMessage(err, t('Die Allianz konnte nicht gespeichert werden.')),
      );
      setBusy(false);
    }
  }

  async function run(
    action: () => Promise<unknown>,
    after: 'reload' | 'list' = 'reload',
  ) {
    setBusy(true);
    setError(null);
    try {
      await action();
      if (after === 'list') {
        navigate('/alliances/list');
        return;
      }
      await reload();
    } catch (err) {
      setError(getErrorMessage(err, t('Die Aktion ist fehlgeschlagen.')));
    } finally {
      setBusy(false);
    }
  }

  const memberActions = (member: AllianceMemberDto) => {
    const buttons: ReactNode[] = [];
    // STU „Befördern“: the member gets exactly the chosen role; the founder
    // role (offered to the president only) hands over the presidency.
    const promotable = alliance.roles.filter((role) =>
      role.founder
        ? member.actions.transferPresidency
        : member.actions.editRoles && role.actions.assign,
    );
    if (promotable.length > 0) {
      const open = promoting === member.userId;
      buttons.push(
        <button
          key="promote"
          type="button"
          aria-expanded={open}
          className={buttonClass}
          onClick={() => setPromoting(open ? null : member.userId)}
        >
          {t('Befördern')}
        </button>,
      );
      if (open) {
        buttons.push(
          <span
            key="promote-roles"
            role="group"
            aria-label={t('Befördern von {{name}}', { name: member.name })}
            className="flex basis-full flex-wrap gap-2 border-t border-swu-border/60 pt-2"
          >
            {promotable.map((role) => (
              <button
                key={role.id}
                type="button"
                disabled={busy}
                className={buttonClass}
                onClick={() => {
                  if (
                    role.founder &&
                    !window.confirm(
                      t('Die Präsidentschaft an {{name}} übergeben? Du verlierst danach die Präsidentenrolle.', { name: member.name }),
                    )
                  )
                    return;
                  setPromoting(null);
                  void run(() =>
                    api.post(
                      `/alliances/${alliance.id}/members/${member.userId}/promote/${role.id}`,
                      {},
                    ),
                  );
                }}
              >
                {role.title}
              </button>
            ))}
          </span>,
        );
      }
    }
    // STU `canBeDemoted`: the member holds any role.
    if (member.actions.editRoles && member.roles.length > 0) {
      buttons.push(
        <button
          key="demote"
          type="button"
          disabled={busy}
          className={dangerButtonClass}
          onClick={() =>
            void run(() =>
              api.post(
                `/alliances/${alliance.id}/members/${member.userId}/demote`,
                {},
              ),
            )
          }
        >
          {t('Degradieren')}
        </button>,
      );
    }
    if (member.actions.kick) {
      buttons.push(
        <button
          key="kick"
          type="button"
          disabled={busy}
          className={dangerButtonClass}
          onClick={() => {
            if (
              !window.confirm(t('{{name}} wirklich aus der Allianz werfen?', { name: member.name }))
            )
              return;
            void run(() =>
              api.delete(`/alliances/${alliance.id}/members/${member.userId}`),
            );
          }}
        >
          {t('Rauswerfen')}
        </button>,
      );
    }
    return buttons;
  };

  return (
    <div
      className={`${alliance.viewer.actions.manageRoles ? 'max-w-6xl' : 'max-w-2xl'} space-y-4 p-3 md:p-6`}
    >
      <PageHeader
        segments={[{ label: t('Allianzen'), to: '/alliances/list' }, { label: alliance.name, to: `/alliances/${alliance.id}` }, { label: t('Allianz bearbeiten') }]}
      />
      <ErrorMessage message={error} />
      <div
        className={
          alliance.viewer.actions.manageRoles
            ? 'grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]'
            : ''
        }
      >
        <div className="space-y-4">
          <AllianceDepotsPanel
            allianceId={alliance.id}
            permissions={alliance.viewer.permissions}
          />
          {alliance.viewer.actions.editDetails && (
            <form
              onSubmit={submit}
              className="space-y-3 border border-swu-border bg-swu-surface p-4"
            >
              <Field label={t('Name')} hint={t('5 bis 40 Zeichen')}>
                {(fieldId) => (
                  <input
                    id={fieldId}
                    value={form.name}
                    maxLength={40}
                    onChange={(e) => set('name', e.target.value)}
                    className={inputClass}
                  />
                )}
              </Field>
              <Field
                label={t('Beschreibung')}
                hint={t('BBCode erlaubt, höchstens 10.000 Zeichen. Platzhalter: $ALLIANCE_PRESIDENT, $ALLIANCE_VICEPRESIDENT, $ALLIANCE_FOREIGNMINISTER, $ALLIANCE_HOMEPAGE_LINK')}
              >
                {(fieldId) => (
                  <textarea
                    id={fieldId}
                    value={form.description}
                    rows={10}
                    maxLength={10000}
                    onChange={(e) => set('description', e.target.value)}
                    className={inputClass}
                  />
                )}
              </Field>
              <Field
                label={t('Homepage')}
                hint={t('Leer oder mit http:// bzw. https://')}
              >
                {(fieldId) => (
                  <input
                    id={fieldId}
                    value={form.homepage}
                    onChange={(e) => set('homepage', e.target.value)}
                    className={inputClass}
                  />
                )}
              </Field>
              <Field label={t('Farbe')} hint={t('Leer oder #rrggbb, z. B. #11ff67')}>
                {(fieldId) => (
                  <span className="flex items-center gap-2">
                    <input
                      id={fieldId}
                      value={form.color}
                      maxLength={7}
                      placeholder="#rrggbb"
                      onChange={(e) => set('color', e.target.value)}
                      className={inputClass}
                    />
                    <span
                      aria-hidden
                      className="size-7 shrink-0 border border-swu-border"
                      style={{
                        backgroundColor: /^#[0-9a-f]{6}$/i.test(form.color)
                          ? form.color
                          : 'transparent',
                      }}
                    />
                  </span>
                )}
              </Field>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.acceptsApplications}
                  onChange={(e) => set('acceptsApplications', e.target.checked)}
                />
                {t('Bewerbungen annehmen')}
              </label>
              {alliance.acceptsApplications && !form.acceptsApplications && (
                <p className="text-xs text-swu-warning">
                  {t('Beim Schließen werden alle offenen Bewerbungen abgelehnt.')}
                </p>
              )}
              <button
                type="submit"
                disabled={busy}
                className={primaryButtonClass}
              >
                {t('Speichern')}
              </button>
            </form>
          )}

          {alliance.viewer.actions.manageBanner && (
            <section className="space-y-3 border border-swu-border bg-swu-surface p-4">
              <h2 className="text-sm font-bold text-swu-primary">
                {t('Allianzlogo')}
              </h2>
              {alliance.banner && (
                <img
                  src={alliance.banner.url}
                  alt={t('Banner von {{name}}', { name: alliance.name })}
                  className="h-auto max-w-full border border-swu-border"
                />
              )}
              <div className="flex flex-wrap items-center gap-3">
                <label className="cursor-pointer rounded border border-swu-accent bg-swu-accent/20 px-3 py-1.5 text-xs font-semibold text-swu-accent transition-colors hover:bg-swu-accent/30 focus-within:ring-1 focus-within:ring-swu-accent">
                  {alliance.banner ? t('Banner ersetzen') : t('Banner hochladen')}
                  <input
                    type="file"
                    accept="image/png"
                    className="sr-only"
                    disabled={busy}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (!file) return;
                      const upload = new FormData();
                      upload.append('file', file);
                      void run(() =>
                        api.postForm(
                          `/alliances/${alliance.id}/banner`,
                          upload,
                        ),
                      );
                    }}
                  />
                </label>
                {alliance.banner && (
                  <button
                    type="button"
                    disabled={busy}
                    className={buttonClass}
                    onClick={() => {
                      if (!window.confirm(t('Das Banner wirklich entfernen?')))
                        return;
                      void run(() =>
                        api.delete(`/alliances/${alliance.id}/banner`),
                      );
                    }}
                  >
                    {t('Banner entfernen')}
                  </button>
                )}
                <span className="text-[10px] text-swu-muted">{t('PNG, max 600×150 Pixel, 200 KB')}</span>
              </div>
            </section>
          )}

          {alliance.members.some((member) =>
            Object.values(member.actions).some(Boolean),
          ) && (
            <section className="space-y-3 border border-swu-border bg-swu-surface p-4">
              <h2 className="text-sm font-bold text-swu-primary">
                {t('Mitgliederverwaltung')}
              </h2>
              <AllianceMembersSection
                title={t('Leitung')}
                members={alliance.members.filter((member) =>
                  isAllianceLeader(alliance, member),
                )}
                actions={memberActions}
              />
              <AllianceMembersSection
                title={t('Mitglieder')}
                members={alliance.members.filter(
                  (member) => !isAllianceLeader(alliance, member),
                )}
                actions={memberActions}
              />
            </section>
          )}

          {(alliance.viewer.actions.leave ||
            alliance.viewer.actions.dissolve) && (
            <section className="space-y-3 border border-swu-danger/70 bg-swu-surface p-4">
              <h2 className="text-sm font-bold text-red-400">
                {t('Gefahrenbereich')}
              </h2>
              <div className="flex flex-wrap gap-2">
                {alliance.viewer.actions.leave && (
                  <button
                    type="button"
                    disabled={busy}
                    className={buttonClass}
                    onClick={() => {
                      const last = alliance.memberCount === 1;
                      if (
                        !window.confirm(
                          last
                            ? t('Du bist das letzte Mitglied. Mit dem Austritt wird {{name}} aufgelöst. Fortfahren?', { name: alliance.name })
                            : `${alliance.name} wirklich verlassen?`,
                        )
                      )
                        return;
                      void run(() => api.post('/alliances/leave', {}), 'list');
                    }}
                  >
                    {t('Allianz verlassen')}
                  </button>
                )}
                {alliance.viewer.actions.dissolve && (
                  <button
                    type="button"
                    disabled={busy}
                    className={dangerButtonClass}
                    onClick={() => {
                      if (
                        !window.confirm(
                          t('Die Allianz {{name}} endgültig auflösen? Alle Mitglieder verlieren ihre Mitgliedschaft.', { name: alliance.name }),
                        )
                      )
                        return;
                      void run(
                        () => api.delete(`/alliances/${alliance.id}`),
                        'list',
                      );
                    }}
                  >
                    {t('Allianz auflösen')}
                  </button>
                )}
              </div>
            </section>
          )}
        </div>
        {alliance.viewer.actions.manageRoles && (
          <AllianceRolesEditor
            alliance={alliance}
            busy={busy}
            run={(action) => void run(action)}
            reload={reload}
          />
        )}
      </div>
    </div>
  );
}

// --- Public Siedler diplomacy (part of the player profile) ---

/** Public active relationships, Vertragswerk and chronicle of an alliance-less player. */
export function SettlerPublicDiplomacy({ playerId }: { playerId: number }) {
  const [view, setView] = useState<SettlerPublicDiplomacyDto | null>(null);
  const [chronicle, setChronicle] =
    useState<AllianceDiplomacyChronicleDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [contracts, setContracts] = useState<Record<number, string>>({});
  const [contractError, setContractError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const base = `/alliances/settlers/${playerId}`;

  useLiveEffect((background) => {
    let cancelled = false;
    if (!background) setLoading(true);
    Promise.all([
      api.get<SettlerPublicDiplomacyDto>(`${base}/diplomacy`),
      api.get<AllianceDiplomacyChronicleDto>(`${base}/diplomacy/chronicle`),
    ])
      .then(([diplomacy, history]) => {
        if (cancelled) return;
        setView(diplomacy);
        setChronicle((current) =>
          background ? withNewEntries(current, history) : history,
        );
        setError(null);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setView(null);
        setError(t('Diplomatie konnte nicht geladen werden.'));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [base]);

  async function loadMore() {
    const cursor = chronicle?.nextCursor;
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const response = await api.get<AllianceDiplomacyChronicleDto>(
        `${base}/diplomacy/chronicle?cursor=${encodeURIComponent(cursor)}`,
      );
      setChronicle((current) =>
        current
          ? {
              entries: [...current.entries, ...response.entries],
              nextCursor: response.nextCursor,
            }
          : current,
      );
    } catch (err) {
      setLoadMoreError(
        getErrorMessage(
          err,
          t('Weitere Chronik-Einträge konnten nicht geladen werden.'),
        ),
      );
    } finally {
      setLoadingMore(false);
    }
  }

  async function loadContract(relationshipId: number) {
    setContractError(null);
    try {
      const result = await api.get<AllianceRelationshipContractDto>(
        `${base}/relationships/${relationshipId}/contract`,
      );
      setContracts((current) => ({
        ...current,
        [relationshipId]: result.contract,
      }));
    } catch (err) {
      setContractError(
        getErrorMessage(err, t('Das Vertragswerk konnte nicht geladen werden.')),
      );
    }
  }

  if (loading) {
    return <p className="text-sm text-swu-muted">{t('Diplomatie wird geladen...')}</p>;
  }
  if (error || !view) {
    return (
      <p role="alert" className="text-sm text-red-300">
        {error ?? t('Diplomatie konnte nicht geladen werden.')}
      </p>
    );
  }

  return (
    <section className="space-y-3 rounded-lg border border-swu-border bg-swu-surface p-4">
      <h2 className="text-sm font-bold text-swu-primary">{t('Diplomatie')}</h2>
      {view.relationships.length === 0 ? (
        <p className="text-sm italic text-swu-muted">
          {t('Keine aktiven Beziehungen')}
        </p>
      ) : (
        <ul className="divide-y divide-swu-border/40">
          {view.relationships.map((relationship) => (
            <li key={relationship.id} className="space-y-2 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Link
                  to={
                    relationship.counterpartyType === DiplomacyPartyType.PLAYER
                      ? `/players/${relationship.counterparty.id}`
                      : `/alliances/${relationship.counterparty.id}`
                  }
                  className="font-bold text-swu-primary hover:text-swu-accent"
                  style={{
                    color: relationship.counterparty.color ?? undefined,
                  }}
                >
                  {relationship.counterpartyType ===
                  DiplomacyPartyType.PLAYER ? (
                    <PlayerName
                      name={relationship.counterparty.name}
                      playerId={relationship.counterparty.id}
                    />
                  ) : (
                    relationship.counterparty.name
                  )}
                </Link>
                <span>{relationshipTypeLabel(relationship.type)}</span>
                <span className="text-xs text-swu-muted">
                  {t('seit {{value}}', { value: dateFormatter().format(new Date(relationship.startedAt)) })}
                </span>
              </div>
              {relationship.hasContract && (
                <div className="space-y-2">
                  {contracts[relationship.id] === undefined ? (
                    <button
                      type="button"
                      className={buttonClass}
                      onClick={() => void loadContract(relationship.id)}
                    >
                      {t('Vertragswerk anzeigen')}
                    </button>
                  ) : (
                    <BbCodeText
                      text={contracts[relationship.id]}
                      className="border border-swu-border/60 bg-swu-bg/50 p-3 text-sm whitespace-pre-wrap"
                    />
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {contractError && (
        <p role="alert" className="text-sm text-red-300">
          {contractError}
        </p>
      )}

      <h3 className="text-sm font-bold text-swu-primary">{t('Diplomatie-Chronik')}</h3>
      {chronicle?.entries.length ? (
        <ol className="space-y-2 text-sm">
          {chronicle.entries.map((entry) => (
            <li key={entry.id} className="border-l-2 border-swu-border pl-3">
              <p className="font-medium text-swu-text">
                {chronicleEventLabel(entry)}: {entry.firstAlliance.name} –{' '}
                {entry.secondAlliance.name}
              </p>
              <p className="text-xs text-swu-muted">
                <PlayerName name={entry.actor?.name ?? t('Unbekannt')} /> ·{' '}
                {dateFormatter().format(new Date(entry.occurredAt))}
              </p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm italic text-swu-muted">
          {t('Keine öffentlichen Diplomatieereignisse vorhanden')}
        </p>
      )}
      {loadMoreError && (
        <p role="alert" className="text-sm text-red-300">
          {loadMoreError}
        </p>
      )}
      {chronicle?.nextCursor && (
        <button
          type="button"
          disabled={loadingMore}
          className={buttonClass}
          onClick={() => void loadMore()}
        >
          {loadingMore
            ? t('Ältere Ereignisse werden geladen...')
            : t('Ältere Ereignisse laden')}
        </button>
      )}
    </section>
  );
}
