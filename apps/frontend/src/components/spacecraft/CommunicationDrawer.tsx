import { useCallback, useState } from 'react';
import { BbCodeText } from '../BbCodeText';
import { formatGameDateTime } from '../../lib/format';
import type {
  SpacecraftCommunicationLogPageDto,
  SpacecraftCommunicationRecipientDto,
  SpacecraftDistressSignalDto,
} from '@swuniverse/shared';
import { api } from '../../services/api';
import { useToastSetter } from '../Toast';
import { useLiveEffect } from '../../hooks/use-live-effect';
import { t } from '../../lib/i18n';

type Tab = 'broadcast' | 'log' | 'distress';

export function CommunicationDrawer({
  shipId,
  onClose,
}: {
  shipId: number;
  onClose?: () => void;
}) {
  const [tab, setTab] = useState<Tab>('broadcast');
  const [recipients, setRecipients] = useState<
    SpacecraftCommunicationRecipientDto[]
  >([]);
  const [logs, setLogs] = useState<SpacecraftCommunicationLogPageDto['data']>(
    [],
  );
  const [distress, setDistress] = useState<SpacecraftDistressSignalDto | null>(
    null,
  );
  const [text, setText] = useState('');
  const [editingLogId, setEditingLogId] = useState<number | null>(null);
  const [isPrivate, setIsPrivate] = useState(false);
  const [pending, setPending] = useState(false);
  const setFeedback = useToastSetter('info');

  const refresh = useCallback(async () => {
    const [recipientData, logData, distressData] = await Promise.all([
      api.get<SpacecraftCommunicationRecipientDto[]>(
        `/spacecraft/${shipId}/communications/recipients`,
      ),
      api.get<SpacecraftCommunicationLogPageDto>(
        `/spacecraft/${shipId}/communications/logs`,
      ),
      api.get<SpacecraftDistressSignalDto | null>(
        `/spacecraft/${shipId}/communications/distress`,
      ),
    ]);
    setRecipients(recipientData);
    setLogs(logData.data);
    setDistress(distressData);
  }, [shipId]);

  useLiveEffect(() => {
    void refresh().catch(() =>
      setFeedback(t('Kommunikation konnte nicht geladen werden')),
    );
  }, [refresh, setFeedback]);

  const submit = async () => {
    if (!text.trim()) return;
    setPending(true);
    setFeedback(null);
    try {
      if (tab === 'broadcast') {
        await api.post(`/spacecraft/${shipId}/communications/broadcast`, {
          body: text,
        });
        setFeedback(t('Broadcast gesendet'));
      } else if (tab === 'log') {
        if (editingLogId) {
          await api.patch(
            `/spacecraft/${shipId}/communications/logs/${editingLogId}`,
            { body: text, isPrivate },
          );
        } else {
          await api.post(`/spacecraft/${shipId}/communications/logs`, {
            body: text,
            isPrivate,
          });
        }
        setEditingLogId(null);
        setIsPrivate(false);
        setFeedback(t('Logbucheintrag gespeichert'));
      } else {
        await api.post(`/spacecraft/${shipId}/communications/distress`, {
          message: text,
        });
        onClose?.();
        return;
      }
      setText('');
      await refresh();
    } catch (error) {
      setFeedback(
        error instanceof Error ? error.message : t('Aktion fehlgeschlagen'),
      );
    } finally {
      setPending(false);
    }
  };

  const editLog = (
    entry: SpacecraftCommunicationLogPageDto['data'][number],
  ) => {
    setEditingLogId(entry.id);
    setText(entry.body);
    setIsPrivate(entry.isPrivate);
    setFeedback(null);
  };

  const deleteLog = async (entryId: number) => {
    setPending(true);
    setFeedback(null);
    try {
      await api.delete(`/spacecraft/${shipId}/communications/logs/${entryId}`);
      if (editingLogId === entryId) {
        setEditingLogId(null);
        setText('');
        setIsPrivate(false);
      }
      await refresh();
      setFeedback(t('Logbucheintrag gelöscht'));
    } catch (error) {
      setFeedback(
        error instanceof Error
          ? error.message
          : t('Logbucheintrag konnte nicht gelöscht werden'),
      );
    } finally {
      setPending(false);
    }
  };

  const stopDistress = async () => {
    setPending(true);
    try {
      await api.delete(`/spacecraft/${shipId}/communications/distress`);
      setDistress(null);
      setFeedback(t('Notruf beendet'));
    } catch (error) {
      setFeedback(
        error instanceof Error
          ? error.message
          : t('Notruf konnte nicht beendet werden'),
      );
    } finally {
      setPending(false);
    }
  };

  return (
    <section
      className="rounded-lg border border-swu-border bg-swu-surface p-3"
      aria-label={t('Kommunikation')}
    >
      <div
        role="tablist"
        aria-label={t('Kommunikationsbereiche')}
        className="mb-3 flex gap-1"
      >
        {(['broadcast', 'log', 'distress'] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className="rounded border border-swu-border px-2 py-1 text-xs text-swu-primary"
          >
            {value === 'broadcast'
              ? t('Broadcast')
              : value === 'log'
                ? t('Logbuch')
                : t('Notruf')}
          </button>
        ))}
      </div>
      {tab === 'broadcast' && (
        <p className="mb-2 text-[11px] text-swu-muted">
          {t('Empfänger im Radius: {{total}}', { total: recipients.length || t('keine') })}
        </p>
      )}
      {tab === 'log' && logs.length > 0 && (
        <ul className="mb-2 max-h-48 space-y-2 overflow-auto text-[11px]">
          {logs.map((entry) => (
            <li key={entry.id} className="border border-swu-border bg-black/20">
              <div className="flex items-center border-b border-swu-border/60">
                <time className="flex-1 px-2 py-1 text-center font-bold text-swu-primary">
                  {formatGameDateTime(entry.createdAt)}
                  {entry.isPrivate && (
                    <span className="ml-1 font-normal text-swu-muted">
                      {t('(privat)')}
                    </span>
                  )}
                </time>
                <button
                  type="button"
                  onClick={() => editLog(entry)}
                  disabled={pending}
                  className="border-l border-swu-border p-1"
                  aria-label={t('Logbucheintrag bearbeiten')}
                  title={t('Logbucheintrag bearbeiten')}
                >
                  <img
                    src="/assets/buttons/info1.png"
                    alt=""
                    className="size-4"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => void deleteLog(entry.id)}
                  disabled={pending}
                  className="border-l border-swu-border p-1"
                  aria-label={t('Logbucheintrag löschen')}
                  title={t('Logbucheintrag löschen')}
                >
                  <span
                    aria-hidden="true"
                    className="text-base leading-none text-swu-muted"
                  >
                    ×
                  </span>
                </button>
              </div>
              <p className="px-2 py-1 text-swu-primary"><BbCodeText text={entry.body} as="span" inlineOnly /></p>
            </li>
          ))}
        </ul>
      )}
      {tab === 'distress' && distress ? (
        <div className="border border-swu-border bg-black/20">
          <h3 className="border-b border-swu-border px-2 py-1 text-center text-xs font-bold text-swu-primary">
            {t('Aktuelles Notrufsignal')}
          </h3>
          <p role="status" className="px-2 py-2 text-sm text-red-300">
            <BbCodeText text={distress.message} as="span" inlineOnly />
          </p>
          <div className="border-t border-swu-border px-2 py-1">
            <button
              type="button"
              disabled={pending}
              onClick={() => void stopDistress()}
              className="border border-swu-accent px-2 py-1 text-xs text-swu-primary"
            >
              {t('Notruf beenden')}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <label className="block text-xs text-swu-muted">
            {tab === 'broadcast'
              ? t('Broadcast-Text')
              : tab === 'log'
                ? t('Logbucheintrag')
                : t('Notruftext')}
            <textarea
              aria-describedby={
                tab === 'distress' ? 'distress-length' : undefined
              }
              value={text}
              maxLength={tab === 'distress' ? 250 : 5000}
              onChange={(event) => setText(event.target.value)}
              className="mt-1 min-h-20 w-full rounded border border-swu-border bg-swu-bg p-2 text-swu-primary"
            />
          </label>
          {tab === 'log' && (
            <label className="flex items-center gap-1 text-[11px] text-swu-muted">
              <input
                type="checkbox"
                checked={isPrivate}
                onChange={(event) => setIsPrivate(event.target.checked)}
              />
              {t('Privat (nicht in Scans und fremden Profilen sichtbar)')}
            </label>
          )}
          {tab === 'distress' && (
            <p id="distress-length" className="text-[11px] text-swu-muted">
              {t('{{total}}/250 Zeichen', { total: text.length })}
            </p>
          )}
          <button
            type="button"
            disabled={pending || !text.trim()}
            onClick={() => void submit()}
            className="rounded border border-swu-accent px-3 py-1 text-xs text-swu-primary disabled:opacity-40"
          >
            {pending
              ? t('Bitte warten…')
              : tab === 'broadcast'
                ? t('Senden')
                : tab === 'log'
                  ? editingLogId
                    ? t('Änderung speichern')
                    : t('Logeintrag schreiben')
                  : t('Notruf senden')}
          </button>
        </div>
      )}
    </section>
  );
}
