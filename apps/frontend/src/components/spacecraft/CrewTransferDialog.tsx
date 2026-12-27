import { useCallback, useState } from 'react';
import {
  stripShipNameBbCode,
  type CrewTransferQuoteDto,
  type CrewTransferSideDto,
  type TransferEntityRefDto,
  type TransferResultDto,
} from '@swuniverse/shared';
import { api } from '../../services/api';
import { useToastSetter } from '../Toast';
import { NO_CREW_TRANSFERRED } from './CrewSelectionTransfer';
import { useLiveEffect } from '../../hooks/use-live-effect';
import { t } from '../../lib/i18n';
import { serverText } from '../../lib/server-text';

type Props = {
  source: TransferEntityRefDto;
  target: TransferEntityRefDto;
  /** true: source → target (STU `isUnload`). */
  isUnload: boolean;
  onTransfer: () => void;
};

const quoteUrl = (source: TransferEntityRefDto, target: TransferEntityRefDto, isUnload: boolean) =>
  `/transfer/quote?transferType=CREW&sourceType=${source.type}&sourceId=${source.id}&targetType=${target.type}&targetId=${target.id}&isUnload=${isUnload}`;

const name = (side: CrewTransferSideDto) => stripShipNameBbCode(side.name);

/** STU `good/crew.twig` + `crewActions.twig`: slider up to the maximum, "max" and "Beamen", direction toggle. */
export function CrewTransferPanel({ source, target, isUnload: initialUnload, onTransfer }: Props) {
  const [isUnload, setIsUnload] = useState(initialUnload);
  const [quote, setQuote] = useState<CrewTransferQuoteDto | null>(null);
  const [amount, setAmount] = useState(0);
  const [pending, setPending] = useState(false);
  const setError = useToastSetter('error');
  const setNotice = useToastSetter('info');

  const refresh = useCallback(async () => {
    const next = await api.get<CrewTransferQuoteDto>(quoteUrl(source, target, isUnload));
    setQuote(next);
    setAmount((current) => Math.min(current, next.maximum));
  }, [isUnload, source, target]);

  useLiveEffect(() => {
    void refresh().catch((err: unknown) => setError(err instanceof Error ? err.message : t('Transferdaten fehlen')));
  }, [refresh, setError]);

  const beam = async (requested: number) => {
    if (requested < 1) return;
    setPending(true);
    try {
      const result = await api.post<TransferResultDto>('/transfer', {
        source, target, isUnload, transferType: 'CREW', amount: requested,
      });
      setNotice(result.message);
      setAmount(0);
      await refresh();
      onTransfer();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Crewtransfer fehlgeschlagen'));
    } finally {
      setPending(false);
    }
  };

  if (!quote) return <p className="p-3 text-xs text-swu-muted">{t('Lade Crewdaten…')}</p>;
  const ship = [quote.target, quote.source].find((side) => side.type === 'SHIP');
  const colony = [quote.source, quote.target].find((side) => side.type === 'COLONY');
  return (
    <div className="space-y-2 p-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-bold text-swu-primary">
          {isUnload
            ? t('Crew zu {{target}} transferieren', { target: name(quote.target) })
            : t('Crew von {{target}} transferieren', { target: name(quote.target) })}
        </h3>
        <button type="button" onClick={() => setIsUnload((value) => !value)} disabled={pending} className="border border-swu-border px-2">
          {t('Richtung wechseln')}
        </button>
      </div>
      {ship && (
        <p>
          {t('{{ship}}: Aktuelle Crewanzahl {{crew}} · Minimalcrew {{minimum}} · Maximalcrew {{capacity}}', { ship: name(ship), crew: ship.crew, minimum: ship.minimum, capacity: ship.capacity })}
        </p>
      )}
      {colony && (
        <p>
          {t('{{colony}}: {{ownCrew}} Crew · {{free}} frei', { colony: name(colony), ownCrew: colony.ownCrew, free: Math.max(0, colony.capacity - colony.crew) })}
        </p>
      )}
      {/* STU shows the slider at 0 when nothing can move; only real blockers are errors. */}
      {quote.reason && quote.reason !== serverText(NO_CREW_TRANSFERRED) && quote.maximum < 1 ? (
        <p className="text-red-300">{quote.reason}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="range"
            aria-label={t('Crewmenge')}
            min={0}
            max={quote.maximum}
            value={amount}
            onChange={(event) => setAmount(Number(event.target.value))}
          />
          <span aria-live="polite">{amount}</span>
          <button type="button" disabled={pending || amount < 1} onClick={() => void beam(amount)} className="border border-swu-accent px-2 text-swu-primary disabled:opacity-40">
            {t('Transferieren')}
          </button>
          <button type="button" disabled={pending || quote.maximum < 1} onClick={() => void beam(quote.maximum)} className="border border-swu-border px-2 disabled:opacity-40">
            {t('max')}
          </button>
        </div>
      )}
    </div>
  );
}

/** STU `ShowTransfer` for crew, opened from the colony screen ("Crew zu/von Schiff beamen"). */
export function CrewTransferDialog({ onClose, ...props }: Props & { onClose: () => void }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={t('Crew transferieren')} className="fixed inset-0 z-[60] grid place-items-center bg-black/80 p-4">
      <section className="w-full max-w-lg border border-swu-border bg-swu-bg shadow-xl">
        <header className="flex items-center justify-end border-b border-swu-border px-3 py-2">
          <button type="button" onClick={onClose} className="text-xs text-swu-muted">
            {t('Schließen')}
          </button>
        </header>
        <CrewTransferPanel {...props} />
      </section>
    </div>
  );
}
