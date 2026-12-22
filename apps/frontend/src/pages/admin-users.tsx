import { MultiBadge } from '../components/admin/MultiReport';
import { Link, useSearchParams } from 'react-router-dom';
import { PlayerName } from '../components/PlayerName';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { PmLink } from '../components/PmLink';
import { useEffect, useState } from 'react';
import { api } from '../services/api';
import { useAuthStore } from '../stores/auth.store';
import { formatDateTime } from '../lib/format';
import { AccountDeletionMark, type Faction } from '@swuniverse/shared';
import { PageHeader } from '../components/PageHeader';
import { NumberInput } from '../components/NumberInput';

const AVAILABLE_PERMISSIONS = ['MAP_EDITOR', 'COLONY_SANDBOX', 'CREW_SPECIES_MODERATION'] as const;

interface UserEntry {
  id: number;
  username: string;
  isAdmin: boolean;
  isNpc: boolean;
  description: string | null;
  avatar: string | null;
  alliance: { id: number; name: string } | null;
  permissions: string[];
  faction: Faction | null;
  createdAt: string;
  lastActiveAt: string | null;
  vacationMode: boolean;
  deletionMark: number;
  blocked: boolean;
  lock: { remainingTicks: number; reason: string } | null;
}

export function AdminUsersPage() {
  const [users, setUsers] = useState<UserEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [params] = useSearchParams();
  const [query, setQuery] = useState(params.get('player') ?? '');
  const [lockUser, setLockUser] = useState<UserEntry | null>(null);
  const [ticks, setTicks] = useState('1');
  const [reason, setReason] = useState('');
  const [deleteUser, setDeleteUser] = useState<UserEntry | null>(null);
  const [blockUser, setBlockUser] = useState<UserEntry | null>(null);
  const [prestigeUser, setPrestigeUser] = useState<UserEntry | null>(null);
  const [prestigeAmount, setPrestigeAmount] = useState('');
  const [prestigeReason, setPrestigeReason] = useState('');
  const [prestigeError, setPrestigeError] = useState('');
  const [adminUser, setAdminUser] = useState<UserEntry | null>(null);
  const ownId = useAuthStore((state) => state.user?.id);

  useEffect(() => {
    api.get<UserEntry[]>('/auth/admin/users').then((data) => {
      setUsers(data);
      setLoading(false);
    });
  }, []);

  async function updateNpc(user: UserEntry) {
    await api.patch(`/auth/admin/users/${user.id}`, {
      username: user.username,
      description: user.description,
    });
  }

  async function togglePermission(user: UserEntry, permission: string) {
    const updated = user.permissions.includes(permission)
      ? user.permissions.filter((item) => item !== permission)
      : [...user.permissions, permission];
    await api.patch(`/auth/admin/users/${user.id}/permissions`, { permissions: updated });
    setUsers((previous) => previous.map((item) => item.id === user.id ? { ...item, permissions: updated } : item));
  }

  async function submitAdmin() {
    if (!adminUser) return;
    const isAdmin = !adminUser.isAdmin;
    await api.patch(`/auth/admin/users/${adminUser.id}/admin`, { isAdmin });
    setUsers((previous) => previous.map((item) => item.id === adminUser.id ? { ...item, isAdmin } : item));
    setAdminUser(null);
  }

  async function submitLock() {
    if (!lockUser) return;
    const value = { ticks: Number(ticks), reason };
    await api.post(`/auth/admin/users/${lockUser.id}/lock`, value);
    setUsers((previous) => previous.map((item) => item.id === lockUser.id ? { ...item, lock: { remainingTicks: value.ticks, reason: value.reason } } : item));
    setLockUser(null);
  }

  async function deleteNow() {
    if (!deleteUser) return;
    await api.post(`/auth/admin/users/${deleteUser.id}/delete`, {});
    setUsers((previous) => previous.filter((item) => item.id !== deleteUser.id));
    setDeleteUser(null);
  }

  async function submitBlock() {
    if (!blockUser) return;
    await api.post(`/auth/admin/users/${blockUser.id}/block`, {});
    setUsers((previous) => previous.map((item) => item.id === blockUser.id ? { ...item, blocked: true, deletionMark: AccountDeletionMark.Confirmed } : item));
    setBlockUser(null);
  }

  async function toggleDeletionForbidden(user: UserEntry) {
    const forbidden = user.deletionMark !== AccountDeletionMark.Forbidden;
    const { deletionMark } = await api.patch<{ deletionMark: number }>(`/auth/admin/users/${user.id}/deletion-forbidden`, { forbidden });
    setUsers((previous) => previous.map((item) => item.id === user.id ? { ...item, deletionMark } : item));
  }

  async function submitPrestige() {
    if (!prestigeUser) return;
    setPrestigeError('');
    try {
      await api.post('/admin/prestige/correction', { playerId: prestigeUser.id, amount: Number(prestigeAmount), description: prestigeReason.trim() });
      setPrestigeUser(null);
    } catch (error) {
      setPrestigeError(error instanceof Error ? error.message : 'Ansehen konnte nicht gebucht werden');
    }
  }

  async function unlock(user: UserEntry) {
    await api.delete(`/auth/admin/users/${user.id}/lock`);
    setUsers((previous) => previous.map((item) => item.id === user.id ? { ...item, lock: null } : item));
  }

  if (loading) return <p className="p-6 text-swu-muted">Lade...</p>;
  const normalizedQuery = query.trim().toLowerCase();
  const visibleUsers = users.filter((user) => !normalizedQuery || String(user.id) === normalizedQuery || user.username.toLowerCase().includes(normalizedQuery));

  return (
    <div className="p-6">
      <div className="mb-4">
        <PageHeader segments={[{ label: 'Admin', to: '/admin' }, { label: 'Spielerliste' }]} />
      </div>
      <label className="mb-3 block text-xs text-swu-muted">
        Spieler suchen
        <input className="ml-2 border border-swu-border bg-swu-bg px-2 py-1 text-swu-text" value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead><tr className="bg-black/40 text-center font-bold text-swu-primary">
            {['ID', 'Spieler', 'Fraktion', 'Allianz', 'Registriert', 'Letzte Aktivität', 'Status', 'Multi', 'ADMIN', ...AVAILABLE_PERMISSIONS, 'Aktion'].map((label) => <th key={label} className="border border-swu-border px-1.5 py-1">{label}</th>)}
          </tr></thead>
          <tbody>{visibleUsers.map((user) => (
            <tr key={user.id} className="hover:bg-white/5">
              <td className="border border-swu-border px-1.5 py-1 text-right font-mono">{user.id}</td>
              <td className="border border-swu-border px-1.5 py-1 text-swu-primary">
                <div className="flex items-center gap-2">
                <PlayerAvatar name={user.username} avatar={user.avatar} faction={user.faction} decorative className="size-8" />
                {user.isNpc ? <div className="grid gap-1"><input aria-label={`Name für ${user.username}`} value={user.username} onChange={(event) => setUsers((previous) => previous.map((item) => item.id === user.id ? { ...item, username: event.target.value } : item))} /><textarea aria-label={`Beschreibung für ${user.username}`} value={user.description ?? ''} onChange={(event) => setUsers((previous) => previous.map((item) => item.id === user.id ? { ...item, description: event.target.value } : item))} /><button type="button" onClick={() => void updateNpc(user)}>NPC speichern</button></div> : user.username}
                <Link to={`/players/${user.id}`} aria-label={`Profil von ${user.username}`} className="ml-auto hover:text-swu-accent">Profil</Link>
                <PmLink playerId={user.id} playerName={user.username} className="shrink-0" />
                </div>
              </td>
              <td className="border border-swu-border px-1.5 py-1">{user.faction ?? '—'}</td>
              <td className="border border-swu-border px-1.5 py-1">{user.alliance ? <Link to={`/alliances/${user.alliance.id}`} className="text-swu-primary hover:text-swu-accent">{user.alliance.name}</Link> : '—'}</td>
              <td className="border border-swu-border px-1.5 py-1">{formatDateTime(user.createdAt)}</td>
              <td className="border border-swu-border px-1.5 py-1">{user.lastActiveAt ? formatDateTime(user.lastActiveAt) : '—'}</td>
              <td className="border border-swu-border px-1.5 py-1">{user.isAdmin ? 'Admin' : user.isNpc ? 'NPC' : user.lock ? `Gesperrt (${user.lock.remainingTicks}): ${user.lock.reason}` : user.blocked ? 'Blockiert, zur Löschung freigegeben' : user.vacationMode ? 'Urlaub' : user.deletionMark === AccountDeletionMark.Forbidden ? 'Löschverbot' : user.deletionMark ? `Löschmarke ${user.deletionMark}` : 'Aktiv'}</td>
              <td className="text-center">{!user.isNpc && <MultiBadge id={user.id}/>}</td>
              <td className="border border-swu-border px-1.5 py-1 text-center"><input type="checkbox" aria-label={`ADMIN für ${user.username}`} checked={user.isAdmin} disabled={user.isNpc || user.id === ownId} onChange={() => setAdminUser(user)} /></td>
              {AVAILABLE_PERMISSIONS.map((permission) => <td key={permission} className="border border-swu-border px-1.5 py-1 text-center"><input type="checkbox" aria-label={`${permission} für ${user.username}`} checked={user.isAdmin || user.permissions.includes(permission)} disabled={user.isAdmin} onChange={() => void togglePermission(user, permission)} /></td>)}
              <td className="border border-swu-border px-1.5 py-1 text-center">{!user.isAdmin && <div className="flex justify-center gap-2">{user.lock ? <button type="button" onClick={() => void unlock(user)}>Entsperren</button> : <button type="button" onClick={() => { setLockUser(user); setTicks('1'); setReason(''); }}>Sperren</button>}<label className="flex items-center gap-1"><input type="checkbox" checked={user.deletionMark === AccountDeletionMark.Forbidden} onChange={() => void toggleDeletionForbidden(user)} />Löschverbot</label>{!user.blocked && <button type="button" className="border border-red-500 px-1 text-red-400" onClick={() => setBlockUser(user)}>Blockieren</button>}{!user.isNpc && <button type="button" onClick={() => { setPrestigeUser(user); setPrestigeAmount(''); setPrestigeReason(''); setPrestigeError(''); }}>Ansehen</button>}<button type="button" onClick={() => setDeleteUser(user)}>Sofort löschen</button></div>}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {lockUser && <div role="dialog" aria-modal="true" className="fixed inset-0 grid place-items-center bg-black/70"><div className="w-96 border border-swu-border bg-swu-surface p-4"><h2 className="mb-3 text-swu-primary"><PlayerName name={lockUser.username} /> sperren</h2><label className="block text-xs">Anzahl Ticks<NumberInput aria-label="Anzahl Ticks" min="1" className="mt-1 w-full border border-swu-border bg-swu-bg p-2" value={ticks} onChange={(event) => setTicks(event.target.value)} /></label><label className="mt-3 block text-xs">Begründung<textarea aria-label="Begründung" maxLength={500} className="mt-1 h-28 w-full border border-swu-border bg-swu-bg p-2" value={reason} onChange={(event) => setReason(event.target.value)} /></label><div className="mt-3 flex justify-end gap-2"><button type="button" onClick={() => setLockUser(null)}>Abbrechen</button><button type="button" disabled={Number(ticks) < 1 || !reason.trim()} onClick={() => void submitLock()}>Sperre setzen</button></div></div></div>}
      {prestigeUser && <div role="dialog" aria-modal="true" className="fixed inset-0 grid place-items-center bg-black/70"><div className="w-96 border border-swu-border bg-swu-surface p-4"><h2 className="mb-3 text-swu-primary">Ansehen für <PlayerName name={prestigeUser.username} /> korrigieren</h2><label className="block text-xs">Betrag (negativ zieht ab)<NumberInput aria-label="Ansehen-Betrag" step="1" className="mt-1 w-full border border-swu-border bg-swu-bg p-2" value={prestigeAmount} onChange={(event) => setPrestigeAmount(event.target.value)} /></label><label className="mt-3 block text-xs">Beschreibung<textarea aria-label="Ansehen-Beschreibung" maxLength={500} className="mt-1 h-28 w-full border border-swu-border bg-swu-bg p-2" value={prestigeReason} onChange={(event) => setPrestigeReason(event.target.value)} /></label>{prestigeError && <p role="alert" className="mt-2 text-xs text-red-400">{prestigeError}</p>}<div className="mt-3 flex justify-end gap-2"><button type="button" onClick={() => setPrestigeUser(null)}>Abbrechen</button><button type="button" disabled={!Number.isInteger(Number(prestigeAmount)) || Number(prestigeAmount) === 0 || !prestigeReason.trim()} onClick={() => void submitPrestige()}>Ansehen buchen</button></div></div></div>}
      {adminUser && <div role="dialog" aria-modal="true" className="fixed inset-0 grid place-items-center bg-black/70"><div className="w-96 border border-swu-border bg-swu-surface p-4"><h2 className="text-swu-primary">{adminUser.isAdmin ? <>Admin-Rechte von <PlayerName name={adminUser.username} /> entziehen?</> : <><PlayerName name={adminUser.username} /> zum Admin machen?</>}</h2><p className="my-3 text-sm text-swu-muted">Die Änderung gilt nach dem nächsten Login des Spielers.</p><div className="flex justify-end gap-2"><button type="button" onClick={() => setAdminUser(null)}>Abbrechen</button><button type="button" onClick={() => void submitAdmin()}>{adminUser.isAdmin ? 'Admin-Rechte entziehen' : 'Zum Admin machen'}</button></div></div></div>}
      {blockUser && <div role="dialog" aria-modal="true" className="fixed inset-0 grid place-items-center bg-black/70"><div className="w-96 border border-red-500 bg-swu-surface p-4"><h2 className="text-swu-primary"><PlayerName name={blockUser.username} /> blockieren?</h2><p className="my-3 text-sm text-swu-muted">Die E-Mail-Adresse wird für Registrierungen gesperrt und das Konto zur Löschung freigegeben.</p><div className="flex justify-end gap-2"><button type="button" onClick={() => setBlockUser(null)}>Abbrechen</button><button type="button" className="border border-red-500 px-2 text-red-400" onClick={() => void submitBlock()}>Spieler blockieren</button></div></div></div>}
      {deleteUser && <div role="dialog" aria-modal="true" className="fixed inset-0 grid place-items-center bg-black/70"><div className="w-96 border border-red-500 bg-swu-surface p-4"><h2 className="text-swu-primary"><PlayerName name={deleteUser.username} /> endgültig löschen?</h2><p className="my-3 text-sm text-swu-muted">Diese Aktion kann nicht rückgängig gemacht werden.</p><div className="flex justify-end gap-2"><button type="button" onClick={() => setDeleteUser(null)}>Abbrechen</button><button type="button" onClick={() => void deleteNow()}>Konto endgültig löschen</button></div></div></div>}
    </div>
  );
}
