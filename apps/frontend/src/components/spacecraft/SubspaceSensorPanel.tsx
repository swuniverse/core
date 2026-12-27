import { useEffect, useState } from 'react';
import type { SubspaceSensorDto } from '@swuniverse/shared';
import { api } from '../../services/api';
import { shipImage } from '../../lib/assets';
import { ShipName } from '../ShipName';
import { useToastSetter } from '../Toast';
import { useLiveEffect } from '../../hooks/use-live-effect';
import { localeTag, t } from '../../lib/i18n';

function formatCountdown(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** STU `subspaceScanner.twig`: box under the active subspace scanner (without the minigame). */
export function SubspaceSensorPanel({
  shipId,
  refreshKey,
  onUpdate,
}: {
  shipId: number;
  refreshKey: string;
  onUpdate: () => void;
}) {
  const [data, setData] = useState<SubspaceSensorDto | null>(null);
  const [pending, setPending] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const setError = useToastSetter('error');
  const receive = (result: SubspaceSensorDto) => {
    setNow(Date.now());
    setData(result);
  };
  const load = () =>
    api
      .get<SubspaceSensorDto>(`/spacecraft/${shipId}/subspace-signatures`, { cache: 'no-store' })
      .then(receive);
  useLiveEffect(() => {
    let cancelled = false;
    void api
      .get<SubspaceSensorDto>(`/spacecraft/${shipId}/subspace-signatures`, { cache: 'no-store' })
      .then((result) => {
        if (!cancelled) receive(result);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : t('Subraumsignaturen fehlen'));
      });
    return () => {
      cancelled = true;
    };
  }, [shipId, refreshKey]);

  const analysis = data?.analysis ?? null;
  const completesAt = analysis ? Date.parse(analysis.completesAt) : 0;
  const expiresAt = analysis ? Date.parse(analysis.expiresAt) : 0;
  const ticking = analysis !== null && now < expiresAt;
  useEffect(() => {
    if (!ticking) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ticking]);
  // STU clicks its refresh link once the analysis finishes.
  useEffect(() => {
    if (!analysis || Date.now() >= completesAt) return;
    const timer = setTimeout(() => {
      void load().catch(() => undefined);
      onUpdate();
    }, completesAt - Date.now());
    return () => clearTimeout(timer);
  }, [shipId, completesAt]);

  async function analyze(signatureId: number) {
    setPending(true);
    setError(null);
    try {
      await api.post(`/spacecraft/${shipId}/subspace-analysis/${signatureId}`, {});
      await load();
      onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('Subraumanalyse fehlgeschlagen'));
    } finally {
      setPending(false);
    }
  }

  if (!data) return null;
  return (
    <section aria-label={t('Subraum-Sensor Erfassung')} className="border-b border-swu-border p-2 text-swu-primary">
      <div className="font-bold">{t('Subraum-Sensor Erfassung')}</div>
      {data.systemWarning ? (
        <p>
          {t('Zur Analyse der Subraumspuren sind aktive Matrixsensoren und Subraumfeldsensoren von nöten. Bitte überprüfen Sie die Systemintegrität')}
        </p>
      ) : (
        <>
          {analysis && (
            <div className="flex items-center gap-2 py-1" aria-live="polite">
              <img
                src={shipImage(analysis.signature.shipClassId)}
                alt=""
                title={analysis.signature.shipClassName}
                className="h-6 w-auto"
              />
              {now >= expiresAt ? (
                <span>{t('Hyperantriebsspur nicht mehr verfügbar')}</span>
              ) : (
                <>
                  <span>
                    {t('Hyperantriebsspur von')}{' '}<ShipName name={analysis.signature.spacecraftName} />{' '}
                    {now < completesAt ? t('wird analysiert...') : t('wurde analysiert')}
                  </span>
                  <span className="text-swu-muted">
                    {formatCountdown((now < completesAt ? completesAt : expiresAt) - now)}
                  </span>
                </>
              )}
            </div>
          )}
          {data.signatures.length > 0 ? (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border border-swu-border text-swu-muted">
                  <th className="px-2 py-1">{t('Schiff')}</th>
                  <th className="px-2 py-1">{t('Zuletzt erfasst')}</th>
                </tr>
              </thead>
              <tbody>
                {data.signatures.map((signature) => (
                  <tr key={signature.id} className="border border-swu-border">
                    <td className="px-2 py-1">
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => void analyze(signature.id)}
                        title={t('Analyse starten · 100 Energie')}
                        className="flex items-center gap-2 text-left hover:text-swu-accent disabled:opacity-40"
                      >
                        <img
                          src={shipImage(signature.shipClassId)}
                          alt=""
                          title={signature.shipClassName}
                          className="h-6 w-auto"
                        />
                        <ShipName name={signature.spacecraftName} />
                      </button>
                    </td>
                    <td className="px-2 py-1">
                      {new Date(signature.createdAt).toLocaleString(localeTag())}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-center">{t('Keine Raumschiff-Signaturen im Erfassungsbereich')}</p>
          )}
        </>
      )}
    </section>
  );
}
