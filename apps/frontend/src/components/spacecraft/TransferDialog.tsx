import { useCallback, useState } from 'react';
import { stripShipNameBbCode } from '@swuniverse/shared';
import type { SpacecraftTransferQuoteDto, TransferEntityRefDto } from '@swuniverse/shared';
import { CrewTransferPanel } from './CrewTransferDialog';
import { CrewSelectionTransfer } from './CrewSelectionTransfer';
import { commodityImage } from '../../lib/assets';
import { api } from '../../services/api';
import { useToastSetter } from '../Toast';
import { NumberInput } from '../NumberInput';
import { useLiveEffect } from '../../hooks/use-live-effect';

type Direction = 'TO_SHIP' | 'TO_COLONY' | 'TO_TARGET' | 'FROM_TARGET';

interface CargoItem {
  commodityId: number;
  amount: number;
  commodityName?: string | null;
}

export function TransferDialog({
  shipId,
  colonyId,
  colonyName,
  targetShipId,
  targetName,
  direction,
  initiator = 'SHIP',
  crewTransfer = true,
  onClose,
  onTransfer,
}: {
  shipId: number;
  colonyId?: number;
  colonyName?: string;
  targetShipId?: number;
  targetName?: string;
  direction: Direction;
  /** Who pays the transfer energy: the ship (default) or the colony. */
  initiator?: 'SHIP' | 'COLONY';
  /** Crew may only be beamed with own ships (STU `acceptsCrewFrom`). */
  crewTransfer?: boolean;
  onClose: () => void;
  onTransfer: () => void;
}) {
  const isShipTransfer = targetShipId != null;
  const [quote, setQuote] = useState<SpacecraftTransferQuoteDto | null>(null);
  const [shipQuote, setShipQuote] = useState<{
    available: boolean;
    reason: string | null;
    sourceCargo: CargoItem[];
    targetCargo: CargoItem[];
    sourceUsed: number;
    sourceMax: number;
    targetUsed: number;
    targetMax: number;
    sourceTorpedoes: { torpedoTypeId: number; amount: number } | null;
    targetTorpedoes: { torpedoTypeId: number; amount: number } | null;
    torpedoTransferAvailable: boolean;
    torpedoTransferReason: string | null;
  } | null>(null);
  const [shipCargo, setShipCargo] = useState<CargoItem[]>([]);
  const [colonyCargo, setColonyCargo] = useState<CargoItem[]>([]);
  const [amounts, setAmounts] = useState<Record<number, number>>({});
  const [transferType, setTransferType] = useState<
    'CARGO' | 'CREW' | 'TORPEDO' | 'SETTLERS'
  >('CARGO');
  const [crewAmount, setCrewAmount] = useState(1);
  const [shieldFrequency, setShieldFrequency] = useState('');
  const [crewMode, setCrewMode] = useState<'AMOUNT' | 'INDIVIDUAL'>('AMOUNT');
  const [pending, setPending] = useState(false);
  const setError = useToastSetter('error');
  const setNotice = useToastSetter('info');

  const refresh = useCallback(async () => {
    if (isShipTransfer) {
      const nextQuote = await api.get<typeof shipQuote>(
        `/spacecraft/${shipId}/cargo/ship-transfer-quote?targetShipId=${targetShipId}&direction=${direction}`,
      );
      setShipQuote(nextQuote);
      setShipCargo(nextQuote?.sourceCargo ?? []);
      setColonyCargo(nextQuote?.targetCargo ?? []);
      return;
    }
    const nextQuote = await api.get<SpacecraftTransferQuoteDto>(
      `/spacecraft/${shipId}/transfer-quote?colonyId=${colonyId}&initiator=${initiator}&direction=${direction}`,
    );
    setQuote(nextQuote);
    setShipCargo(nextQuote.shipCargo);
    setColonyCargo(nextQuote.colonyCargo);
  }, [colonyId, direction, initiator, isShipTransfer, shipId, targetShipId]);

  useLiveEffect(() => {
    void refresh().catch((err: unknown) =>
      setError(err instanceof Error ? err.message : 'Transferdaten fehlen'),
    );
  }, [refresh, setError]);

  const unload = direction === 'TO_COLONY' || direction === 'TO_TARGET';
  // STU Transfer: the acting side is the source; from the colony screen the colony acts.
  const shipRef: TransferEntityRefDto = { type: 'SHIP', id: shipId };
  const otherRef: TransferEntityRefDto = isShipTransfer
    ? { type: 'SHIP', id: targetShipId ?? 0 }
    : { type: 'COLONY', id: colonyId ?? 0 };
  const colonyActs = !isShipTransfer && initiator === 'COLONY';
  const crewSource = colonyActs ? otherRef : shipRef;
  const crewTarget = colonyActs ? shipRef : otherRef;
  const crewIsUnload = colonyActs ? !unload : unload;
  const items = unload ? shipCargo : colonyCargo;
  const plainTargetName = stripShipNameBbCode(targetName ?? '');
  const plainColonyName = stripShipNameBbCode(colonyName ?? '');
  const title = isShipTransfer
    ? unload
      ? `Fracht an ${plainTargetName} übergeben`
      : `Fracht von ${plainTargetName} übernehmen`
    : unload
      ? `Fracht zur ${plainColonyName} entladen`
      : `Fracht von ${plainColonyName} verladen`;
  const capacity = isShipTransfer
    ? unload
      ? Math.max(0, (shipQuote?.targetMax ?? 0) - (shipQuote?.targetUsed ?? 0))
      : Math.max(0, (shipQuote?.sourceMax ?? 0) - (shipQuote?.sourceUsed ?? 0))
    : direction === 'TO_SHIP'
      ? Math.max(
          0,
          (quote?.cargo?.shipMax ?? 0) - (quote?.cargo?.shipUsed ?? 0),
        )
      : (quote?.cargo?.shipUsed ?? 0);

  async function transferSettlers() {
    const settlers = quote?.settlers;
    if (!settlers) return;
    const amount = Math.min(
      crewAmount,
      unload ? settlers.maxUnload : settlers.maxLoad,
    );
    if (amount < 1) return;
    setPending(true);
    setError(null);
    try {
      await api.post(
        `/spacecraft/${shipId}/settlers/${unload ? 'unload' : 'load'}`,
        { colonyId, amount },
      );
      await refresh();
      onTransfer();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Siedlertransfer fehlgeschlagen',
      );
    } finally {
      setPending(false);
    }
  }

  async function transferTorpedoes() {
    if (!isShipTransfer) return;
    const available = unload
      ? (shipQuote?.sourceTorpedoes?.amount ?? 0)
      : (shipQuote?.targetTorpedoes?.amount ?? 0);
    const amount = Math.min(crewAmount, available);
    if (amount < 1) return;
    setPending(true);
    setError(null);
    try {
      await api.post(`/spacecraft/${shipId}/torpedoes/ship-transfer`, {
        targetShipId,
        amount,
        direction,
      });
      await refresh();
      onTransfer();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Torpedotransfer fehlgeschlagen',
      );
    } finally {
      setPending(false);
    }
  }

  const hasAmounts = items.some((item) => (amounts[item.commodityId] ?? 0) > 0);

  /** STU "Beamen": every filled commodity in one go; one failure does not stop the rest. */
  async function transferAll() {
    setPending(true);
    setError(null);
    setNotice(null);
    const done: string[] = [];
    const failed: string[] = [];
    let remaining = capacity;
    for (const item of items) {
      const amount = Math.min(item.amount, amounts[item.commodityId] ?? 0, remaining);
      if (amount < 1) continue;
      const name = item.commodityName ?? `Ware #${item.commodityId}`;
      try {
        const result = await api.post<{ message?: string } | undefined>(
          isShipTransfer
            ? `/spacecraft/${shipId}/cargo/ship-transfer`
            : `/spacecraft/${shipId}/cargo/${direction === 'TO_SHIP' ? 'load' : 'unload'}`,
          isShipTransfer
            ? { targetShipId, commodityId: item.commodityId, amount, direction }
            : {
                colonyId,
                commodityId: item.commodityId,
                amount,
                initiator,
                ...(quote?.shieldFrequencyRequired ? { frequency: Number(shieldFrequency) } : {}),
              },
        );
        done.push(result?.message ?? `${amount} ${name}`);
        remaining -= amount;
      } catch (err: unknown) {
        failed.push(`${name}: ${err instanceof Error ? err.message : 'Transfer fehlgeschlagen'}`);
      }
    }
    setAmounts({});
    if (done.length) setNotice(done.join('\n'));
    if (failed.length) setError(failed.join('\n'));
    try {
      await refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Transferdaten fehlen');
    }
    if (done.length) onTransfer();
    setPending(false);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !pending) onClose();
      }}
    >
      <section
        className={`w-full border border-swu-border bg-swu-bg shadow-xl ${
          transferType === 'CREW' && crewMode === 'INDIVIDUAL' ? 'max-w-6xl' : 'max-w-lg'
        }`}
      >
        <header className="flex items-center justify-between border-b border-swu-border px-3 py-2">
          <h2 className="text-sm font-bold text-swu-primary">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            className="text-xs text-swu-muted"
          >
            Schließen
          </button>
        </header>
        {transferType === 'CARGO' && (shipQuote?.reason || quote?.reason) && (
          <p className="border-b border-swu-border px-3 py-2 text-xs text-red-300">
            {isShipTransfer ? shipQuote?.reason : quote?.reason}
          </p>
        )}
        {(isShipTransfer || colonyId != null) && (
          <div className="flex border-b border-swu-border text-xs">
            <button
              type="button"
              onClick={() => setTransferType('CARGO')}
              aria-pressed={transferType === 'CARGO'}
              className="px-3 py-1 aria-pressed:text-swu-accent"
            >
              Waren
            </button>
            {(isShipTransfer || crewTransfer) && (
              <button
                type="button"
                onClick={() => setTransferType('CREW')}
                aria-pressed={transferType === 'CREW'}
                className="px-3 py-1 aria-pressed:text-swu-accent"
              >
                Crew
              </button>
            )}
            {!isShipTransfer && quote?.settlers?.enabled && (
              <button
                type="button"
                onClick={() => setTransferType('SETTLERS')}
                aria-pressed={transferType === 'SETTLERS'}
                className="px-3 py-1 aria-pressed:text-swu-accent"
              >
                Siedler
              </button>
            )}
            {isShipTransfer && (
              <button
                type="button"
                onClick={() => setTransferType('TORPEDO')}
                aria-pressed={transferType === 'TORPEDO'}
                className="px-3 py-1 aria-pressed:text-swu-accent"
              >
                Torpedos
              </button>
            )}
          </div>
        )}
        {transferType === 'SETTLERS' && quote?.settlers ? (
          <div className="space-y-2 p-3 text-xs">
            <p>
              Kolonie: {quote.settlers.colonyWorkless} Arbeitslose ·{' '}
              {quote.settlers.colonyPopulation}/
              {quote.settlers.colonyPopulationMax} Bevölkerung · Schiff:{' '}
              {quote.settlers.onShip} Siedler
            </p>
            <label>
              Siedler{' '}
              <NumberInput
                aria-label="Siedlermenge"
                min={1}
                max={unload ? quote.settlers.maxUnload : quote.settlers.maxLoad}
                value={crewAmount || ''}
                onChange={(event) =>
                  setCrewAmount(Math.max(1, Number(event.target.value) || 1))
                }
                className="ml-2 w-16 border border-swu-border bg-black px-1"
              />
            </label>
            <button
              type="button"
              disabled={
                pending ||
                (unload ? quote.settlers.maxUnload : quote.settlers.maxLoad) < 1
              }
              onClick={() => void transferSettlers()}
              className="ml-2 border border-swu-accent px-2 py-0.5 text-swu-primary disabled:opacity-40"
            >
              {unload ? 'Ansiedeln' : 'Aufnehmen'}
            </button>
          </div>
        ) : transferType === 'CREW' ? (
          <>
            <div className="flex gap-1 border-b border-swu-border px-3 py-1 text-xs">
              <button
                type="button"
                onClick={() => setCrewMode('AMOUNT')}
                aria-pressed={crewMode === 'AMOUNT'}
                className="border border-swu-border px-2 aria-pressed:border-swu-accent aria-pressed:text-swu-accent"
              >
                Anzahl
              </button>
              <button
                type="button"
                onClick={() => setCrewMode('INDIVIDUAL')}
                aria-pressed={crewMode === 'INDIVIDUAL'}
                className="border border-swu-border px-2 aria-pressed:border-swu-accent aria-pressed:text-swu-accent"
              >
                Einzelne Crewman
              </button>
            </div>
            {crewMode === 'INDIVIDUAL' ? (
              <CrewSelectionTransfer source={crewSource} target={crewTarget} onTransfer={onTransfer} />
            ) : (
              <CrewTransferPanel
                source={crewSource}
                target={crewTarget}
                isUnload={crewIsUnload}
                onTransfer={onTransfer}
              />
            )}
          </>
        ) : transferType === 'TORPEDO' && isShipTransfer ? (
          <div className="space-y-2 p-3 text-xs">
            <p>
              Quelle: Typ{' '}
              {(unload
                ? shipQuote?.sourceTorpedoes
                : shipQuote?.targetTorpedoes
              )?.torpedoTypeId ?? '—'}{' '}
              ·{' '}
              {(unload
                ? shipQuote?.sourceTorpedoes
                : shipQuote?.targetTorpedoes
              )?.amount ?? 0}{' '}
              · Ziel: Typ{' '}
              {(unload
                ? shipQuote?.targetTorpedoes
                : shipQuote?.sourceTorpedoes
              )?.torpedoTypeId ?? '—'}{' '}
              ·{' '}
              {(unload
                ? shipQuote?.targetTorpedoes
                : shipQuote?.sourceTorpedoes
              )?.amount ?? 0}
            </p>
            <label>
              Menge{' '}
              <NumberInput
                aria-label="Torpedomenge"
                min={1}
                max={
                  unload
                    ? shipQuote?.sourceTorpedoes?.amount
                    : shipQuote?.targetTorpedoes?.amount
                }
                value={crewAmount || ''}
                onChange={(event) =>
                  setCrewAmount(Math.max(1, Number(event.target.value) || 1))
                }
                className="ml-2 w-16 border border-swu-border bg-black px-1"
              />
            </label>
            <button
              type="button"
              disabled={pending || !shipQuote?.torpedoTransferAvailable}
              onClick={() => void transferTorpedoes()}
              className="ml-2 border border-swu-accent px-2 py-0.5 text-swu-primary disabled:opacity-40"
            >
              {unload ? 'Entladen' : 'Verladen'}
            </button>
            {shipQuote?.torpedoTransferReason && (
              <p className="text-red-300">{shipQuote.torpedoTransferReason}</p>
            )}
          </div>
        ) : (
          <div className="min-h-28">
            {items.length === 0 ? (
              <p className="p-3 text-xs text-swu-muted">
                Keine Waren verfügbar.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 p-2 text-xs">
                  {items.map((item) => (
                    <label
                      key={item.commodityId}
                      title={item.commodityName ?? `Ware #${item.commodityId}`}
                      className="flex items-center gap-2"
                    >
                      <img
                        src={commodityImage(item.commodityId)}
                        alt=""
                        className="size-6 object-contain"
                      />
                      <span className="flex-1 font-mono">{item.amount}</span>
                      <NumberInput
                        aria-label={`Menge ${item.commodityName ?? `Ware ${item.commodityId}`}`}
                        min={0}
                        max={item.amount}
                        value={amounts[item.commodityId] ?? ''}
                        onChange={(event) =>
                          setAmounts((current) => ({
                            ...current,
                            [item.commodityId]: Math.max(0, Number(event.target.value) || 0),
                          }))
                        }
                        className="w-16 border border-swu-border bg-black px-1 py-0.5 text-center"
                      />
                    </label>
                  ))}
                </div>
                {quote?.shieldFrequencyRequired && (
                  <label className="flex items-center gap-2 border-t border-swu-border px-2 py-1 text-xs">
                    Schildfrequenz
                    <NumberInput
                      aria-label="Schildfrequenz"
                      min={0}
                      value={shieldFrequency}
                      onChange={(event) => setShieldFrequency(event.target.value)}
                      className="w-24 border border-swu-border bg-black px-1 py-0.5 text-center"
                    />
                  </label>
                )}
                <div className="flex justify-center gap-1 border-t border-swu-border p-2 text-xs">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() =>
                      setAmounts(Object.fromEntries(items.map((item) => [item.commodityId, item.amount])))
                    }
                    className="border border-swu-border px-2 py-0.5"
                  >
                    max
                  </button>
                  <button
                    type="button"
                    disabled={
                      pending ||
                      !hasAmounts ||
                      capacity === 0 ||
                      (quote?.shieldFrequencyRequired === true && shieldFrequency === '') ||
                      shipQuote?.available === false
                    }
                    onClick={() => void transferAll()}
                    className="border border-swu-accent px-2 py-0.5 text-swu-primary disabled:opacity-40"
                  >
                    {unload ? 'Entladen' : 'Verladen'}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
