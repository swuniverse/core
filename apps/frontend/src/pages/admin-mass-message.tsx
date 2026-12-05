import { useEffect, useState } from 'react';
import {
  Faction,
  type AdminBroadcastAudienceDto,
  type AdminBroadcastResultDto,
  type AdminBroadcastTarget,
  type AdminBroadcastMedium,
} from '@swuniverse/shared';
import { BbCodeText } from '../components/BbCodeText';
import { PageHeader } from '../components/PageHeader';
import { ActionResult, useActionResult } from '../components/ActionResult';
import { getErrorMessage } from '../lib/errors';
import { api } from '../services/api';

const TARGET_LABELS: Record<AdminBroadcastTarget, string> = {
  ALL: 'Alle Spieler',
  [Faction.REBEL_ALLIANCE]: 'Rebellenallianz',
  [Faction.GALACTIC_EMPIRE]: 'Galaktisches Imperium',
};

const inputClass = 'mt-1 w-full border border-swu-border bg-swu-bg p-2 text-swu-text';
const buttonClass = 'border border-swu-primary px-3 py-1 text-swu-primary disabled:opacity-50';
const headingClass = 'text-sm font-bold uppercase tracking-wider text-swu-muted';

function NewsControl() {
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [links, setLinks] = useState('');
  const [isChangelog, setIsChangelog] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setStatus(null);
    setError(null);
    try {
      await api.post('/news', {
        title,
        text,
        links: links.split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
        isChangelog,
      });
      setTitle('');
      setText('');
      setLinks('');
      setIsChangelog(false);
      setStatus('News veröffentlicht.');
    } catch (reason) {
      setError(getErrorMessage(reason, 'News konnte nicht veröffentlicht werden.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="News erstellen" className="space-y-3 border border-swu-border bg-swu-surface/70 p-4">
      <h2 className={headingClass}>News erstellen</h2>
      <label className="block text-xs text-swu-muted">
        Titel
        <input aria-label="Titel" className={inputClass} value={title} onChange={(event) => setTitle(event.target.value)} />
      </label>
      <label className="block text-xs text-swu-muted">
        Text mit BBCode
        <textarea aria-label="Text mit BBCode" className={`${inputClass} min-h-32`} value={text} onChange={(event) => setText(event.target.value)} />
      </label>
      <label className="block text-xs text-swu-muted">
        Links (einer pro Zeile)
        <textarea aria-label="Links" className={`${inputClass} min-h-20`} value={links} onChange={(event) => setLinks(event.target.value)} />
      </label>
      <label className="flex gap-2 text-xs text-swu-muted">
        <input type="checkbox" checked={isChangelog} onChange={(event) => setIsChangelog(event.target.checked)} /> Changelog
      </label>
      <button type="button" className={buttonClass} disabled={busy || !title.trim() || !text.trim()} onClick={() => void submit()}>
        Veröffentlichen
      </button>
      {status && <p className="text-sm text-swu-positive">{status}</p>}
      {error && <p role="alert" className="text-sm text-swu-negative">{error}</p>}
    </section>
  );
}

function Order66Control() {
  const [message, setMessage] = useState('');
  const [faction, setFaction] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const audience = faction === Faction.REBEL_ALLIANCE ? 'alle REBELLEN' : faction === Faction.GALACTIC_EMPIRE ? 'alle IMPERIALEN' : 'ALLE Spieler';

  async function send() {
    if (!window.confirm(`Nachricht an ${audience} senden? Sie erscheint als Overlay, bis sie bestätigt wird.`)) return;
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      await api.post('/order-broadcasts', { message, ...(faction ? { faction } : {}) });
      setMessage('');
      setDone(true);
    } catch (reason) {
      setError(getErrorMessage(reason, 'Nachricht konnte nicht gesendet werden.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Order 66" className="space-y-3 border border-swu-border bg-swu-surface/70 p-4">
      <h2 className={headingClass}>Order 66</h2>
      <p className="text-xs text-swu-muted">Zeigt den Spielern beim Login ein Overlay mit dieser Nachricht, bis sie bestätigt wird.</p>
      <textarea
        aria-label="Order-66-Nachricht"
        className={inputClass}
        value={message}
        maxLength={2000}
        rows={3}
        placeholder="Nachricht an alle Spieler"
        onChange={(event) => setMessage(event.target.value)}
      />
      <select aria-label="Empfänger" className={inputClass} value={faction} onChange={(event) => setFaction(event.target.value)}>
        <option value="">Alle Spieler</option>
        <option value={Faction.REBEL_ALLIANCE}>Nur Rebellen</option>
        <option value={Faction.GALACTIC_EMPIRE}>Nur Imperium</option>
      </select>
      <button type="button" className={buttonClass} disabled={busy || !message.trim()} onClick={() => void send()}>
        {busy ? 'Sendet …' : 'Senden'}
      </button>
      {done && <p className="text-sm text-swu-positive">Gesendet</p>}
      {error && <p role="alert" className="text-sm text-swu-negative">{error}</p>}
    </section>
  );
}

export function AdminMassMessagePage() {
  const [broadcastId, setBroadcastId] = useState(() => crypto.randomUUID());
  const [target, setTarget] = useState<AdminBroadcastTarget>('ALL');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [medium, setMedium] = useState<AdminBroadcastMedium>('PM');
  const [audience, setAudience] = useState<AdminBroadcastAudienceDto | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const result = useActionResult();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setAudience(null);
    api
      .get<AdminBroadcastAudienceDto>(`/messages/admin/broadcast/audience?target=${target}`)
      .then((next) => {
        setAudience(next);
      })
      .catch((reason) => setError(getErrorMessage(reason, 'Empfänger konnten nicht ermittelt werden.')));
  }, [target]);

  const valid = subject.trim().length >= 1 && subject.trim().length <= 255 && body.trim().length >= 5;

  async function send() {
    setSending(true);
    setError(null);
    try {
      const sent = await api.post<AdminBroadcastResultDto>('/messages/admin/broadcast', {
        broadcastId,
        subject: subject.trim(),
        body: body.trim(),
        target,
        medium,
      });
      result.show([
        medium === 'EMAIL'
          ? `${sent.emailsSent} von ${sent.recipients} E-Mails versendet.`
          : `Persönliche Nachricht an ${sent.recipients} Spieler verschickt.`,
      ]);
      setSubject('');
      setBody('');
      setBroadcastId(crypto.randomUUID());
    } catch (reason) {
      setError(getErrorMessage(reason, 'Die Nachricht konnte nicht verschickt werden.'));
    } finally {
      setSending(false);
      setConfirming(false);
    }
  }

  return (
    <main className="space-y-4 p-4 sm:p-6">
      <PageHeader segments={[{ label: 'Admin', to: '/admin' }, { label: 'Nachrichten' }]} />
      <ActionResult messages={result.messages} onClose={result.clear} />
      {error && <p role="alert" className="border border-swu-negative px-3 py-2 text-sm text-swu-negative">{error}</p>}
      <section aria-label="Massennachricht" className="grid gap-4 border border-swu-border bg-swu-surface/70 p-4 lg:grid-cols-2">
        <div className="space-y-3">
          <h2 className={headingClass}>Massennachricht</h2>
          <label className="block text-xs text-swu-muted">
            Zielgruppe
            <select className={inputClass} value={target} onChange={(event) => setTarget(event.target.value as AdminBroadcastTarget)}>
              {(Object.keys(TARGET_LABELS) as AdminBroadcastTarget[]).map((key) => (
                <option key={key} value={key}>{TARGET_LABELS[key]}</option>
              ))}
            </select>
          </label>
          <p className="text-xs text-swu-muted">
            {audience
              ? `${audience.recipients} Spieler, davon ${audience.emailRecipients} mit E-Mail-Adresse`
              : 'Ermittle Empfänger …'}
          </p>
          <label className="block text-xs text-swu-muted">
            Betreff
            <input className={inputClass} maxLength={255} value={subject} onChange={(event) => setSubject(event.target.value)} />
          </label>
          <label className="block text-xs text-swu-muted">
            Nachricht
            <textarea className={`${inputClass} h-48`} value={body} onChange={(event) => setBody(event.target.value)} />
          </label>
          <label className="block text-xs text-swu-muted">
            Versandmedium
            <select className={inputClass} value={medium} onChange={event => setMedium(event.target.value as AdminBroadcastMedium)}>
              <option value="PM">Persönliche Nachricht</option>
              <option value="EMAIL">E-Mail</option>
            </select>
          </label>
          <button
            type="button"
            className="border border-swu-primary px-3 py-1 text-swu-primary disabled:opacity-50"
            disabled={!valid || !audience || (medium === 'EMAIL' ? audience.emailRecipients : audience.recipients) === 0 || sending}
            onClick={() => setConfirming(true)}
          >
            Nachricht senden
          </button>
        </div>
        <div>
          <h2 className="mb-2 text-xs font-bold text-swu-primary">Vorschau</h2>
          <div className="min-h-48 border border-swu-border bg-swu-bg p-3 text-sm">
            <p className="mb-2 font-bold">{medium === 'PM' ? `Betreff: ${subject}` : subject || 'Betreff'}</p>
            <BbCodeText text={body} />
          </div>
        </div>
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <NewsControl />
        <Order66Control />
      </div>
      {confirming && audience && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 grid place-items-center bg-black/70">
          <div className="w-96 border border-swu-border bg-swu-surface p-4">
            <h2 className="text-swu-primary">An {medium === 'EMAIL' ? audience.emailRecipients : audience.recipients} Spieler senden?</h2>
            <p className="my-3 text-sm text-swu-muted">
              {TARGET_LABELS[target]}
              {medium === 'EMAIL' ? ', per E-Mail' : ', als persönliche Nachricht'}
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirming(false)}>Abbrechen</button>
              <button type="button" disabled={sending} onClick={() => void send()}>Jetzt senden</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
