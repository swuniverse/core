import { useState } from 'react';
import { stripShipNameBbCode } from '@swuniverse/shared';
import type { SpacecraftTrackerDto } from '@swuniverse/shared';
import { shipImage } from '../../lib/assets';
import { formatGameDateTime } from '../../lib/format';
import { api } from '../../services/api';
import { HoverIcon } from '../HoverIcon';
import { useToastSetter } from '../Toast';
import { combatActionResult, type CombatReport } from './CombatReportDialog';
import { Bar } from './FleetStatusPanel';
import type { RuntimeSystemState } from './ship-system-presentation';
import { useLiveEffect } from '../../hooks/use-live-effect';
import { t } from '../../lib/i18n';

/** Backend cooldowns are remaining ticks or, like STU, an epoch-ms deadline. */
const EPOCH_MS_COOLDOWN = 1_000_000_000_000;

/** STU `system/TRACKER.twig` in `control_right.twig`: marked target or cooldown. */
export function TrackerPanel({
  shipId,
  system,
  onUpdate,
  onActionResult,
}: {
  shipId: number;
  system: RuntimeSystemState | undefined;
  onUpdate: () => void;
  onActionResult?: (lines: string[], combatReport?: CombatReport) => void;
}) {
  const [tracker, setTracker] = useState<SpacecraftTrackerDto | null>(null);
  const [pending, setPending] = useState(false);
  const setError = useToastSetter('error');
  const hasSystem = system != null;

  useLiveEffect(() => {
    if (!hasSystem) {
      setTracker(null);
      return;
    }
    let alive = true;
    void api
      .get<SpacecraftTrackerDto | null>(`/spacecraft/${shipId}/tracker`)
      .then((value) => alive && setTracker(value))
      .catch(() => alive && setTracker(null));
    return () => {
      alive = false;
    };
  }, [shipId, hasSystem, system?.active]);

  async function deactivate() {
    setPending(true);
    setError(null);
    try {
      await api.delete(`/spacecraft/${shipId}/tracker`);
      setTracker(null);
      onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('Peilsender konnte nicht deaktiviert werden'));
    } finally {
      setPending(false);
    }
  }

  async function attack(targetId: number) {
    setError(null);
    try {
      const report = await api.post<CombatReport>('/combat/attack-tracked', {
        attackerId: shipId,
        targetId,
      });
      onActionResult?.(...combatActionResult(report, shipId));
      onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('Angriff fehlgeschlagen'));
    }
  }

  const cooldown = system?.cooldown ?? 0;
  const cooldownText =
    cooldown >= EPOCH_MS_COOLDOWN
      ? cooldown > Date.now()
        ? t('Gesperrt bis {{value}}', { value: formatGameDateTime(new Date(cooldown).toISOString()) })
        : null
      : cooldown > 0
        ? t('Gesperrt noch {{cooldown}} Ticks', { cooldown })
        : null;
  if (!system || (!tracker && !cooldownText)) return null;
  const name = tracker ? stripShipNameBbCode(tracker.targetName) : '';
  return (
    <section
      aria-labelledby="tracker-panel-heading"
      className="rounded-lg border border-swu-border bg-swu-surface p-3 text-xs"
    >
      <h3
        id="tracker-panel-heading"
        className="mb-2 border-b border-swu-border/60 pb-1 text-center font-bold text-swu-primary"
      >
        <img
          src="/assets/buttons/mark.png"
          alt=""
          aria-hidden="true"
          className="mr-1 inline size-5 align-middle"
        />
        {t('Peilsender')}
      </h3>
      {tracker ? (
        <div className="divide-y divide-swu-border/60 overflow-hidden rounded-md border border-swu-border/60">
          <p className="p-2">
            {t('Markiert: {{name}} · {{ticksRemaining}} Ticks', { name, ticksRemaining: tracker.ticksRemaining })}
          </p>
          <div className="flex items-center justify-between gap-2 p-2">
            <span className="flex items-center gap-2">
              {tracker.canAttack && (
              <button
                type="button"
                onClick={() => void attack(tracker.targetId)}
                aria-label={t('Getarntes Ziel angreifen')}
                title={t('Getarntes Ziel angreifen')}
                className="group"
              >
                <HoverIcon
                  src="/assets/buttons/phaser1.png"
                  hoverSrc="/assets/buttons/phaser2.png"
                />
              </button>
              )}
              <img
                src={shipImage(tracker.shipClassId, tracker.shipClassKey)}
                alt={name}
                className="max-h-10"
              />
            </span>
            <span className="text-swu-muted">
              {tracker.location
                ? `${tracker.location.x}|${tracker.location.y}`
                : t('Position unbekannt')}
            </span>
            <button
              type="button"
              disabled={pending}
              onClick={() => void deactivate()}
              className="border border-swu-border bg-swu-surface px-2 py-0.5 text-[10px] hover:bg-white/5 disabled:opacity-40"
            >
              {t('deaktivieren')}
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1 bg-black p-1">
            <Bar icon="modul_1.png" label={t('Hülle')} color="bg-green-500" current={tracker.hull} max={tracker.hullMax} />
            <Bar icon="modul_2.png" label={t('Schilde')} color="bg-blue-600" current={tracker.shields} max={tracker.shieldsMax} />
            <Bar icon="modul_8.png" label={t('Energie')} color="bg-yellow-400" current={tracker.energy} max={tracker.energyMax} />
          </div>
        </div>
      ) : (
        <p className="text-swu-muted">{cooldownText}</p>
      )}
    </section>
  );
}
