import { useCallback, useEffect, useRef, useState } from 'react';
import type { SpacecraftReactorTransferTargetDto } from '@swuniverse/shared';
import { api } from '../../services/api';
import { SignatureMaskRow } from './SignatureMaskRow';
import { ShipName } from '../ShipName';
import { stripShipNameBbCode } from '@swuniverse/shared';
import { combatReportsLines, type CombatReport } from './CombatReportDialog';
import { useToastSetter } from '../Toast';
import { NumberInput } from '../NumberInput';
import type { ReactorDistributionControls } from './useReactorDistribution';

interface ReactorPanelProps {
  shipId: number;
  battery: number;
  batteryMax: number;
  reactorFuel: number;
  reactorFuelMax: number;
  /** STU getReactorLoadStyle: load below one tick of output turns red. */
  reactorOutput?: number;
  distribution: ReactorDistributionControls;
  hyperdriveActive: boolean;
  inSystem: boolean;
  canTransferReactorCharge?: boolean;
  /** STU control_right.twig: reactor block only with a reactor system. */
  hasReactor?: boolean;
  /** STU control_right.twig: warp block only with a warp drive (`hasWarpDrive`). */
  hasWarpdrive?: boolean;
  /** Set for a fleet leader: STU "Flotte" checkboxes send the command to every member. */
  fleetMembers?: Array<{ id: number; name: string }>;
  onUpdate: () => void;
  /** Alert fight after switching the hyperdrive off. */
  onActionResult?: (lines: string[]) => void;
}

type FleetCommand = 'reactor' | 'split' | 'battery';
const FLEET_COMMAND_LABELS: Record<FleetCommand, string> = {
  reactor: 'Reaktor aufladen',
  split: 'Reaktorverteilung',
  battery: 'Ersatzbatterie entladen',
};

export function ReactorPanel({
  shipId,
  battery,
  batteryMax,
  reactorFuel,
  reactorFuelMax,
  reactorOutput = 0,
  distribution,
  hyperdriveActive,
  inSystem,
  canTransferReactorCharge = false,
  hasReactor = true,
  hasWarpdrive = true,
  fleetMembers,
  onUpdate,
  onActionResult,
}: ReactorPanelProps) {
  const [fleetFlags, setFleetFlags] = useState<Record<FleetCommand, boolean>>({
    reactor: false,
    split: false,
    battery: false,
  });
  const showFleetResult = useToastSetter('info');
  const forFleet = (command: FleetCommand) =>
    fleetMembers && fleetFlags[command] ? fleetMembers : null;

  /** STU runs fleet commands ship by ship; one failure never blocks the others. */
  async function runForFleet(
    members: Array<{ id: number; name: string }>,
    title: string,
    request: (id: number) => Promise<unknown>,
  ) {
    const failures: string[] = [];
    for (const member of members) {
      try {
        await request(member.id);
      } catch (err: unknown) {
        failures.push(
          `${stripShipNameBbCode(member.name)}: ${err instanceof Error ? err.message : 'fehlgeschlagen'}`,
        );
      }
    }
    showFleetResult([`Flottenbefehl ausgeführt: ${title}`, ...failures].join('\n'));
  }

  const fleetBox = (command: FleetCommand) =>
    fleetMembers && (
      <label className="ml-auto inline-flex items-center gap-1 text-[10px] text-swu-muted">
        <input
          type="checkbox"
          aria-label={`Flottenbefehl ${FLEET_COMMAND_LABELS[command]}`}
          checked={fleetFlags[command]}
          onChange={(event) =>
            setFleetFlags((current) => ({
              ...current,
              [command]: event.target.checked,
            }))
          }
        />
        Flotte
      </label>
    );
  const [engineering, setEngineering] = useState<'reactor' | 'battery' | null>(
    null,
  );
  const [amount, setAmount] = useState(1);
  const [batteryAmount, setBatteryAmount] = useState(1);
  const [warpToggleHover, setWarpToggleHover] = useState(false);
  const [transferTargets, setTransferTargets] = useState<
    SpacecraftReactorTransferTargetDto[] | null
  >(null);
  const [transferAmounts, setTransferAmounts] = useState<
    Record<number, number>
  >({});
  const [transferringCharge, setTransferringCharge] = useState(false);
  const setError = useToastSetter('error');
  const { reactorWarpSplit: split, reactorAutoCarryOver: autoCarryOver } =
    distribution.value;
  const { flow, preview, commit, cancelPreview } = distribution;
  const splitFleet = fleetFlags.split ? fleetMembers ?? null : null;
  const pointer = useRef<number | null>(null);
  const draftSplit = useRef<number | null>(null);
  const keyboardTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function clearKeyboardTimer() {
    if (keyboardTimer.current !== null) clearTimeout(keyboardTimer.current);
    keyboardTimer.current = null;
  }

  const commitSplit = useCallback(() => {
    clearKeyboardTimer();
    if (draftSplit.current === null) return;
    const nextSplit = draftSplit.current;
    draftSplit.current = null;
    commit(
      { reactorWarpSplit: nextSplit, reactorAutoCarryOver: autoCarryOver },
      splitFleet,
    );
  }, [autoCarryOver, commit, splitFleet]);

  useEffect(() => {
    function endDrag(event: PointerEvent) {
      if (pointer.current === null || event.pointerId !== pointer.current) return;
      pointer.current = null;
      commitSplit();
    }
    function cancelDrag(event?: PointerEvent) {
      if (
        pointer.current === null ||
        (event && event.pointerId !== pointer.current)
      ) return;
      pointer.current = null;
      draftSplit.current = null;
      cancelPreview();
    }
    const onWindowBlur = () => cancelDrag();
    // The pointer can be released outside the slider, especially on desktop.
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', cancelDrag);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', cancelDrag);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [cancelPreview, commitSplit]);

  useEffect(() => clearKeyboardTimer, []);

  function previewSplit(nextSplit: number) {
    draftSplit.current = nextSplit;
    preview({
      reactorWarpSplit: nextSplit,
      reactorAutoCarryOver: autoCarryOver,
    });
    if (pointer.current !== null) return;
    clearKeyboardTimer();
    keyboardTimer.current = setTimeout(commitSplit, 150);
  }

  async function transferEngineering(
    action: 'reactor/load' | 'battery/discharge',
    requested: number | 'MAX',
  ) {
    const command = action.startsWith('reactor') ? 'reactor' : 'battery';
    setEngineering(command);
    setError(null);
    try {
      const members = forFleet(command);
      if (members) {
        await runForFleet(
          members,
          command === 'reactor'
            ? 'Aufladung des Reaktors'
            : 'Ersatzbatterie entladen',
          (id) =>
            api.post(`/spacecraft/${id}/${action}`, { amount: requested }),
        );
      } else {
        await api.post(`/spacecraft/${shipId}/${action}`, {
          amount: requested,
        });
      }
      onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Transfer fehlgeschlagen');
    } finally {
      setEngineering(null);
    }
  }

  async function openReactorTransfer() {
    setError(null);
    try {
      const targets = await api.get<SpacecraftReactorTransferTargetDto[]>(
        `/spacecraft/${shipId}/reactor-transfer-targets`,
      );
      setTransferTargets(targets);
      setTransferAmounts(
        Object.fromEntries(targets.map((target) => [target.shipId, 0])),
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Transferziele fehlen');
    }
  }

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
      setTransferTargets(null);
      onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Transfer fehlgeschlagen');
    } finally {
      setTransferringCharge(false);
    }
  }

  async function toggleHyperdrive() {
    setError(null);
    try {
      const result = await api.patch<{ combatReports?: CombatReport[] }>(`/spacecraft/${shipId}/systems/WARPDRIVE`, {
        active: !hyperdriveActive,
      });
      const lines = combatReportsLines(result?.combatReports);
      if (lines.length) onActionResult?.(lines);
      onUpdate();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Hyperantrieb konnte nicht umgeschaltet werden',
      );
    }
  }

  const productionLabel = (value: number | undefined) =>
    value == null ? '–' : value > 0 ? `+${value}` : String(value);
  // STU FusionCore vs. WarpCore: ships with a hyperdrive carry the warp core.
  const reactorIcon = hasWarpdrive ? 'warpk.png' : 'fusrkt.png';
  // STU ReactorWrapper::getReactorLoadStyle
  const reactorLoadClass =
    reactorFuel < reactorOutput
      ? 'text-red-500'
      : reactorFuelMax > 0 && reactorFuel / reactorFuelMax <= 0.3
        ? 'text-yellow-400'
        : 'text-swu-primary';
  // STU onOffToggle.twig: active shows icon 1, inactive icon 2, hover swaps.
  const warpToggleIcon =
    hyperdriveActive === warpToggleHover ? 'warp2.png' : 'warp1.png';

  const row = 'flex flex-wrap items-center gap-2 p-2';
  const header =
    'border-b border-swu-border/60 bg-black/30 px-2 py-1 text-center font-bold text-swu-primary';

  if (!hasReactor && !hasWarpdrive && batteryMax <= 0) return null;
  return (
    <section aria-labelledby="reactor-panel-heading" className="space-y-2 text-xs">
      {(hasReactor || hasWarpdrive) && (
        <div className="overflow-hidden rounded-md border border-swu-border bg-swu-surface divide-y divide-swu-border/60">
          <h3 id="reactor-panel-heading" className={header}>
            <img
              src={`/assets/buttons/${reactorIcon}`}
              alt=""
              aria-hidden="true"
              className="mr-1 inline size-5 align-middle"
            />
            Reaktor + Antrieb
          </h3>

          {hasReactor && (
            <div className={row}>
              <img
                src={`/assets/buttons/${reactorIcon}`}
                alt=""
                title={hasWarpdrive ? 'Hyperkern' : 'Fusionsreaktor'}
                className="size-5"
              />
              <span className={`font-mono ${reactorLoadClass}`}>
                {reactorFuel}/{reactorFuelMax}
              </span>
              <EngineeringControls
                label="aufladen"
                amountLabel="Reaktor laden Menge"
                pending={engineering === 'reactor'}
                amount={amount}
                onAmount={setAmount}
                onSubmit={(value) => transferEngineering('reactor/load', value)}
              />
              {canTransferReactorCharge && (
                <button
                  type="button"
                  onClick={() => void openReactorTransfer()}
                  className="border border-swu-border bg-swu-surface px-2 py-0.5 text-[10px] hover:bg-white/5"
                >
                  Reaktorladung übertragen
                </button>
              )}
              {fleetBox('reactor')}
            </div>
          )}

          {transferTargets && (
            <div className="space-y-1 p-2">
              {transferTargets.map((target) => (
                <label key={target.shipId} className="flex items-center gap-2">
                  <span className="flex-1">
                    <ShipName name={target.name} /> {target.reactorFuel}/{target.reactorFuelMax}
                  </span>
                  <NumberInput
                    aria-label={`${stripShipNameBbCode(target.name)} Transfermenge`}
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
                Transfer ausführen
              </button>
            </div>
          )}

          {hasWarpdrive && (
            <div className={row}>
              <img
                src="/assets/buttons/wkp2.png"
                alt=""
                title="Zuwachs zum Hyperantrieb"
                className="size-5"
              />
              <span className="font-mono text-swu-primary">
                {productionLabel(flow?.warpProduction)}
              </span>
              <input
                aria-label="Reaktorverteilung EPS-Anteil"
                type="range"
                min={0}
                max={100}
                value={split}
                onPointerDown={(event) => {
                  if (pointer.current !== null || event.button > 0) return;
                  clearKeyboardTimer();
                  pointer.current = event.pointerId;
                }}
                onBlur={() => {
                  if (pointer.current === null) commitSplit();
                }}
                onChange={(event) =>
                  previewSplit(event.currentTarget.valueAsNumber)
                }
                className="h-5 min-w-20 max-w-[132px] flex-1 cursor-pointer touch-pan-y accent-swu-accent"
              />
              <img
                src="/assets/buttons/battp2.png"
                alt=""
                title="Zuwachs zum EPS"
                className="size-5"
              />
              <span className="font-mono text-swu-primary">
                {productionLabel(flow?.epsProduction)}
              </span>
              <label
                title="Überschüssige Energie wird in andere Speicher übertragen"
                className="ml-4 inline-flex items-center gap-1"
              >
                <img
                  src="/assets/buttons/transfer.png"
                  alt=""
                  aria-hidden="true"
                  className="h-5 w-auto"
                />
                <input
                  type="checkbox"
                  checked={autoCarryOver}
                  onChange={(event) => {
                    clearKeyboardTimer();
                    draftSplit.current = null;
                    commit(
                      {
                        reactorWarpSplit: split,
                        reactorAutoCarryOver: event.target.checked,
                      },
                      splitFleet,
                    );
                  }}
                  aria-label="Überschüssige Energie übertragen"
                  className="accent-swu-accent"
                />
              </label>
              {fleetBox('split')}
            </div>
          )}

          {/* STU isWarpPossible: warp drive present and outside a system. */}
          {hasWarpdrive && !inSystem && (
            <div className={row}>
              <button
                type="button"
                onClick={() => void toggleHyperdrive()}
                onMouseEnter={() => setWarpToggleHover(true)}
                onMouseLeave={() => setWarpToggleHover(false)}
                className="inline-flex items-center gap-1 text-swu-primary hover:text-swu-accent"
              >
                <img
                  src={`/assets/buttons/${warpToggleIcon}`}
                  alt=""
                  aria-hidden="true"
                  className="size-5"
                />
                Hyperantrieb {hyperdriveActive ? 'deaktivieren' : 'aktivieren'}
              </button>
            </div>
          )}

          {hasWarpdrive && !inSystem && (
            <SignatureMaskRow shipId={shipId} onRefresh={onUpdate} />
          )}
        </div>
      )}

      {batteryMax > 0 && (
        <div className="overflow-hidden rounded-md border border-swu-border bg-swu-surface divide-y divide-swu-border/60">
          <h3 className={header}>
            <img
              src="/assets/buttons/batt.png"
              alt=""
              title="Ersatzbatterie"
              className="mr-1 inline size-5 align-middle"
            />
            Ersatzbatterie {battery} / {batteryMax}
          </h3>
          <div className={row}>
            <span className="text-swu-muted">Einheiten</span>
            <EngineeringControls
              label="entladen"
              amountLabel="Batterie entladen Menge"
              pending={engineering === 'battery'}
              amount={batteryAmount}
              onAmount={setBatteryAmount}
              onSubmit={(value) =>
                transferEngineering('battery/discharge', value)
              }
            />
            {fleetBox('battery')}
          </div>
        </div>
      )}
    </section>
  );
}

function EngineeringControls({
  label,
  amountLabel,
  pending,
  amount,
  onAmount,
  onSubmit,
}: {
  label: string;
  amountLabel: string;
  pending: boolean;
  amount: number;
  onAmount: (amount: number) => void;
  onSubmit: (amount: number | 'MAX') => Promise<void>;
}) {
  return (
    <div className="flex flex-wrap gap-1">
      <label className="sr-only" htmlFor={`${amountLabel}-amount`}>
        Menge
      </label>
      <NumberInput
        id={`${amountLabel}-amount`}
        aria-label={amountLabel}
        min={1}
        value={amount || ''}
        onChange={(event) =>
          onAmount(Math.max(1, Number(event.target.value) || 1))
        }
        className="w-12 border border-swu-border bg-swu-bg px-1 text-xs"
      />
      <button
        type="button"
        disabled={pending}
        onClick={() => void onSubmit(amount)}
        className="border border-swu-border bg-swu-surface px-2 py-0.5 text-[10px] hover:bg-white/5 disabled:opacity-40"
      >
        {pending ? 'läuft…' : label}
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() => void onSubmit('MAX')}
        className="border border-swu-border bg-swu-surface px-2 py-0.5 text-[10px] hover:bg-white/5 disabled:opacity-40"
      >
        max
      </button>
    </div>
  );
}
