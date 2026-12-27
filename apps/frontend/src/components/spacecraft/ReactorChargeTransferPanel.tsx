import { useEffect, useState } from 'react';
import type { SpacecraftReactorTransferTargetDto } from '@swuniverse/shared';
import { stripShipNameBbCode } from '@swuniverse/shared';
import { api } from '../../services/api';
import { ShipName } from '../ShipName';
import { useToastSetter } from '../Toast';
import { NumberInput } from '../NumberInput';
import { t } from '../../lib/i18n';

/** STU `WARPCORE_CHARGE_TRANSFER` settings window: send reactor charge to ships on the field. */
export function ReactorChargeTransferPanel({
  shipId,
  onUpdate,
  onDone,
}: {
  shipId: number;
  onUpdate: () => void;
  onDone: () => void;
}) {
  const [transferTargets, setTransferTargets] = useState<
    SpacecraftReactorTransferTargetDto[] | null
  >(null);
  const [transferAmounts, setTransferAmounts] = useState<
    Record<number, number>
  >({});
  const [transferringCharge, setTransferringCharge] = useState(false);
  const setError = useToastSetter('error');

  useEffect(() => {
    setError(null);
    api
      .get<SpacecraftReactorTransferTargetDto[]>(
        `/spacecraft/${shipId}/reactor-transfer-targets`,
      )
      .then((targets) => {
        setTransferTargets(targets);
        setTransferAmounts(
          Object.fromEntries(targets.map((target) => [target.shipId, 0])),
        );
      })
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : t('Transferziele fehlen')),
      );
  }, [shipId, setError]);

  async function transferReactorCharge() {
    const transfers = Object.entries(transferAmounts)
      .map(([targetShipId, transferAmount]) => ({
        targetShipId: Number(targetShipId),
        amount: transferAmount,
      }))
      .filter((transfer) => transfer.amount > 0);
    if (!transfers.length) return;
    setTransferringCharge(true);
    setError(null);
    try {
      await api.post(`/spacecraft/${shipId}/reactor-charge/transfer`, {
        transfers,
      });
      onUpdate();
      onDone();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('Transfer fehlgeschlagen'));
    } finally {
      setTransferringCharge(false);
    }
  }

  if (!transferTargets) return null;
  return (
    <div className="space-y-1">
      {transferTargets.map((target) => (
        <label key={target.shipId} className="flex items-center gap-2">
          <span className="flex-1">
            <ShipName name={target.name} /> {target.reactorFuel}/{target.reactorFuelMax}
          </span>
          <NumberInput
            aria-label={t('{{name}} Transfermenge', { name: stripShipNameBbCode(target.name) })}
            min={0}
            max={target.reactorFuelMax - target.reactorFuel}
            value={transferAmounts[target.shipId] || ''}
            onChange={(event) =>
              setTransferAmounts((current) => ({
                ...current,
                [target.shipId]: Math.max(
                  0,
                  Math.min(
                    target.reactorFuelMax - target.reactorFuel,
                    Number(event.target.value) || 0,
                  ),
                ),
              }))
            }
            className="w-14 border border-swu-border bg-swu-bg px-1"
          />
        </label>
      ))}
      <button
        type="button"
        disabled={transferringCharge}
        onClick={() => void transferReactorCharge()}
        className="border border-swu-border bg-swu-surface px-2 py-0.5 text-[10px] hover:bg-white/5 disabled:opacity-40"
      >
        {t('Transfer ausführen')}
      </button>
    </div>
  );
}
