import { PmLink } from '../components/PmLink';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { PlayerName } from '../components/PlayerName';
import { FormEvent, useCallback, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type {
  RpgPlotDto,
  RpgPlotListDto,
  SaveRpgPlotDto,
} from '@swuniverse/shared';
import { BbCodeText } from '../components/BbCodeText';
import { PageHeader } from '../components/PageHeader';
import { api } from '../services/api';
import { useAuthStore } from '../stores/auth.store';
import { HolonetPage } from './holonet';
import { useLiveEffect } from '../hooks/use-live-effect';
import { localeTag, t } from '../lib/i18n';

const panel = 'border border-swu-border bg-black/40';
const heading =
  'border-b border-swu-border bg-swu-surface/80 px-3 py-1 text-xs font-bold text-swu-primary';
const input =
  'w-full border border-swu-border bg-swu-bg px-2 py-1.5 text-sm text-swu-primary focus:border-swu-accent focus:outline-none';
const button =
  'border border-swu-border px-3 py-1 text-xs text-swu-muted hover:text-swu-primary disabled:opacity-40';
const primary =
  'border border-swu-accent bg-swu-accent/10 px-3 py-1 text-xs text-swu-accent hover:bg-swu-accent/20 disabled:opacity-40';

function PlotNavigation() {
  return (
    <nav className="flex flex-wrap gap-2 text-xs" aria-label={t('HoloNet-Plotnavigation')}>
      <Link className={button} to="/holonet">{t('HoloNet')}</Link>
      <Link className={button} to="/holonet/plots">{t('Plots')}</Link>
      <Link className={primary} to="/holonet/plots/new">{t('Plot anlegen')}</Link>
    </nav>
  );
}

export function RpgPlotListPage() {
  const [mine, setMine] = useState(false);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<RpgPlotListDto | null>(null);

  useLiveEffect(() => {
    const path = mine ? '/rpg/plots/mine' : '/rpg/plots';
    void api.get<RpgPlotListDto>(`${path}?page=${page}`).then(setResult);
  }, [mine, page]);

  return (
    <div className="space-y-3 p-2 text-swu-muted md:p-4">
      <PageHeader segments={[{ label: t('HoloNet'), to: '/holonet' }, { label: 'RPG-Plots' }]} />
      <PlotNavigation />
      <section className={panel}>
        <div className="flex gap-2 border-b border-swu-border p-2">
          <button className={!mine ? primary : button} onClick={() => { setMine(false); setPage(1); }}>{t('Alle Plots')}</button>
          <button className={mine ? primary : button} onClick={() => { setMine(true); setPage(1); }}>{t('Meine Plots')}</button>
        </div>
        <div className="space-y-2 p-2">
          {!result ? <p>{t('Lade Plots...')}</p> : result.data.length === 0 ? <p>{t('Keine Plots vorhanden.')}</p> : result.data.map((plot) => (
            <article key={plot.id} className="grid gap-2 border border-swu-border bg-swu-surface/50 p-3 text-xs md:grid-cols-[1fr_auto]">
              <div>
                <Link className="text-sm font-bold text-swu-primary hover:text-swu-accent" to={`/holonet/plots/${plot.id}`}>{plot.title}</Link>
                <p>{t('{{postCount}} Beiträg(e) von {{total}} Spieler(n) · Erstellt von', { postCount: plot.postCount, total: plot.members.length })}{' '}<PlayerName name={plot.creatorName} /></p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {plot.members.map((member) => (
                    <Link key={member.userId} to={`/players/${member.userId}`} title={member.username}>
                      <PlayerAvatar name={member.username} avatar={member.avatar} faction={member.faction} className="size-8" />
                    </Link>
                  ))}
                </div>
              </div>
              <div className="text-right">
                <p>{t('Gestartet: {{value}}', { value: new Date(plot.startedAt).toLocaleDateString(localeTag()) })}</p>
                <p className={plot.endedAt ? 'text-orange-300' : 'text-green-300'}>{plot.endedAt ? t('Beendet am {{value}}', { value: new Date(plot.endedAt).toLocaleDateString(localeTag()) }) : t('Aktiv')}</p>
              </div>
            </article>
          ))}
        </div>
        {result && result.totalPages > 1 && (
          <div className="flex items-center gap-3 border-t border-swu-border p-2 text-xs">
            <button className={button} disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>{t('Zurück')}</button>
            <span>{t('Seite {{page}} von {{totalPages}}', { page, totalPages: result.totalPages })}</span>
            <button className={button} disabled={page >= result.totalPages} onClick={() => setPage((value) => value + 1)}>{t('Weiter')}</button>
          </div>
        )}
      </section>
    </div>
  );
}

export function RpgPlotCreatePage() {
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const created = await api.post<RpgPlotDto, SaveRpgPlotDto>('/rpg/plots', { title, description });
      navigate(`/holonet/plots/${created.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('Plot konnte nicht angelegt werden'));
    }
  }

  return (
    <div className="space-y-3 p-2 text-swu-muted md:p-4">
      <PageHeader segments={[{ label: t('HoloNet'), to: '/holonet' }, { label: 'RPG-Plots', to: '/holonet/plots' }, { label: t('Plot anlegen') }]} />
      <PlotNavigation />
      <form className={panel} onSubmit={(event) => void submit(event)}>
        <div className="space-y-3 p-3">
          {error && <p className="text-xs text-red-300">{error}</p>}
          <label className="block text-xs">{t('Titel')}<input className={`${input} mt-1`} value={title} minLength={6} maxLength={80} required onChange={(event) => setTitle(event.target.value)} /></label>
          <label className="block text-xs">{t('Beschreibung')}<textarea className={`${input} mt-1`} value={description} maxLength={5000} rows={14} onChange={(event) => setDescription(event.target.value)} /></label>
          <button className={primary} type="submit" disabled={title.trim().length < 6}>{t('Plot anlegen')}</button>
        </div>
      </form>
    </div>
  );
}

export function RpgPlotDetailPage() {
  const { id } = useParams<{ id: string }>();
  const user = useAuthStore((state) => state.user);
  const [plot, setPlot] = useState<RpgPlotDto | null>(null);
  const [memberId, setMemberId] = useState('');
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [postId, setPostId] = useState('');
  const [postResult, setPostResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [postsVersion, setPostsVersion] = useState(0);

  const load = useCallback(async (background = false) => {
    const loaded = await api.get<RpgPlotDto>(`/rpg/plots/${id}`);
    setPlot(loaded);
    if (background) return;
    setTitle(loaded.title);
    setDescription(loaded.description);
  }, [id]);

  useLiveEffect((background) => { void load(background); }, [load]);

  if (!plot) return <div className="p-4 text-swu-muted">{t('Lade Plot...')}</div>;
  const manages = user?.id === plot.creatorId;
  const active = plot.endedAt === null;

  async function addMember() {
    await api.post(`/rpg/plots/${plot!.id}/members`, { userId: Number(memberId) });
    setMemberId('');
    await load();
  }

  async function removeMember(userId: number) {
    await api.delete(`/rpg/plots/${plot!.id}/members/${userId}`);
    await load();
  }

  async function save() {
    const updated = await api.patch<RpgPlotDto, SaveRpgPlotDto>(`/rpg/plots/${plot!.id}`, { title, description });
    setPlot(updated);
    setEditing(false);
  }

  // Same rules as assigning from the post: own posts join at once, others need the author's consent.
  async function addPost() {
    try {
      const result = await api.post<{ assigned?: boolean }>(`/holonet/${Number(postId)}/plots`, { plotId: plot!.id });
      setPostResult({ ok: true, text: result?.assigned ? t('Beitrag #{{postId}} wurde hinzugefügt', { postId }) : t('Antrag für Beitrag #{{postId}} wurde an den Autor gesendet', { postId }) });
      setPostId('');
      setPostsVersion((value) => value + 1);
      await load();
    } catch (caught) {
      setPostResult({ ok: false, text: caught instanceof Error ? caught.message : t('Beitrag konnte nicht hinzugefügt werden') });
    }
  }

  async function end() {
    setPlot(await api.post<RpgPlotDto, Record<string, never>>(`/rpg/plots/${plot!.id}/end`, {}));
  }

  return (
    <div className="space-y-3 p-2 text-swu-muted md:p-4">
      <PageHeader segments={[{ label: t('HoloNet'), to: '/holonet' }, { label: 'RPG-Plots', to: '/holonet/plots' }, { label: plot.title }]} />
      <PlotNavigation />
      <section className={panel}>
        <div className="grid gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <main className="space-y-3">
            <section className={panel}>
              <h2 className={heading}>{t('Beschreibung')}</h2>
              <div className="p-3">
                {editing ? <><label className="block text-xs">{t('Titel')}<input className={`${input} mt-1`} value={title} maxLength={80} onChange={(event) => setTitle(event.target.value)} /></label><label className="mt-3 block text-xs">{t('Beschreibung')}<textarea className={`${input} mt-1`} rows={12} maxLength={5000} value={description} onChange={(event) => setDescription(event.target.value)} /></label><button className={`${primary} mt-3`} onClick={() => void save()}>{t('Speichern')}</button></> : <BbCodeText text={plot.description} className="whitespace-pre-wrap text-sm" />}
              </div>
            </section>
            <section className={panel}>
              <h2 className={heading}>{t('Beiträge ({{postCount}})', { postCount: plot.postCount })}</h2>
              <HolonetPage key={postsVersion} plotId={plot.id} />
            </section>
            <section className={panel}>
              <h2 className={heading}>{t('Schreiber')}</h2>
              <div className="divide-y divide-swu-border/60">
                {plot.members.map((member) => <div key={member.userId} className="flex items-center justify-between p-2 text-xs"><span className="flex items-center gap-2"><PlayerAvatar name={member.username} avatar={member.avatar} faction={member.faction} className="size-8" /><Link to={`/players/${member.userId}`} className="text-swu-primary"><PlayerName name={member.username} /> (#{member.userId})</Link><PmLink playerId={member.userId} playerName={member.username} className="ml-1 align-middle" /></span>{manages && active && member.userId !== plot.creatorId && <button className={button} aria-label={t('{{username}} entfernen', { username: member.username })} onClick={() => void removeMember(member.userId)}>{t('Entfernen')}</button>}</div>)}
              </div>
            </section>
          </main>
          <aside className={`${panel} h-fit text-xs`}>
            <h2 className={heading}>{t('Status')}</h2>
            <div className="space-y-2 p-3">
              <p>{t('Ersteller:')}{' '}<PlayerName name={plot.creatorName} /></p>
              <p>{t('Beginn: {{value}}', { value: new Date(plot.startedAt).toLocaleString(localeTag()) })}</p>
              <p>{active ? t('Plot ist aktiv') : t('Beendet: {{value}}', { value: new Date(plot.endedAt!).toLocaleString(localeTag()) })}</p>
              {manages && active && <><button className={button} onClick={() => setEditing((value) => !value)}>{t('Bearbeiten')}</button><button className="ml-2 border border-red-500/60 px-3 py-1 text-red-300" onClick={() => void end()}>{t('Plot beenden')}</button><label className="mt-4 block">{t('Spieler-ID')}<input className={`${input} mt-1`} inputMode="numeric" value={memberId} onChange={(event) => setMemberId(event.target.value.replace(/\D/g, ''))} /></label><button className={`${primary} mt-2`} disabled={!memberId} onClick={() => void addMember()}>{t('Schreiber hinzufügen')}</button><label className="mt-4 block">{t('Beitrag-ID')}<input className={`${input} mt-1`} inputMode="numeric" value={postId} onChange={(event) => setPostId(event.target.value.replace(/\D/g, ''))} /></label><button className={`${primary} mt-2`} disabled={!postId} onClick={() => void addPost()}>{t('Beitrag hinzufügen')}</button>{postResult && <p role={postResult.ok ? 'status' : 'alert'} className={postResult.ok ? 'mt-2 text-green-300' : 'mt-2 text-red-300'}>{postResult.text}</p>}</>}
            </div>
          </aside>
        </div>
      </section>
    </div>
  );
}
