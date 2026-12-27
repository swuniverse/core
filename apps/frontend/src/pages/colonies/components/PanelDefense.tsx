import { useState } from 'react';
import type { ColonyDetailV2 } from '../types';
import { NumberInput } from '../../../components/NumberInput';
import { t } from '../../../lib/i18n';

// ─── Panel: Verteidigung ─────────────────────────────────────

export function PanelDefense({
  defense,
  inventory: _inventory,
  onLoadColonyShields,
  onSetShieldFrequency,
  onSetDefenseTorpedoType,
  shieldGenerators,
  onToggleShieldGenerator,
}: {
  defense: NonNullable<ColonyDetailV2['defense']>;
  inventory: ColonyDetailV2['inventory'];
  onLoadColonyShields: (amount: number) => Promise<void> | void;
  onSetShieldFrequency: (frequency: number) => Promise<void> | void;
  shieldGenerators: Array<{
    fieldIndex: number;
    isActive: boolean;
    isBuilding?: boolean;
  }>;
  onToggleShieldGenerator: (fieldIndex: number) => Promise<void> | void;
  onSetDefenseTorpedoType: (
    torpedoTypeId: number | null,
  ) => Promise<void> | void;
}) {
  const [shieldAmount, setShieldAmount] = useState(100);
  const [frequency, setFrequency] = useState(defense.shields.frequency ?? 1);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const torpedoItems = defense.availableTorpedoTypes ?? [];
  const shieldGenerator =
    shieldGenerators.length === 1 && !shieldGenerators[0].isBuilding
      ? shieldGenerators[0]
      : null;

  const run = async (key: string, action: () => Promise<void> | void) => {
    setBusy(key);
    setError(null);
    try {
      await action();
    } catch (e: unknown) {
      setError(
        e instanceof Error ? e.message : t('Verteidigungsaktion fehlgeschlagen'),
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-2">
      <div className="bg-swu-surface border border-swu-border rounded px-3 py-2 text-xs space-y-2">
        <div className="text-[10px] font-bold text-swu-muted uppercase">
          {t('Kolonieschilde')}
        </div>
        <div>
          {t('Schilde:')}{' '}
          <span className="text-swu-primary font-mono">
            {defense.shields.current}/{defense.shields.max}
          </span>
        </div>
        {shieldGenerator && (
          <div className="flex items-center justify-between gap-2">
            <span>
              {t('Schildgenerator:')}{' '}
              <span
                className={
                  shieldGenerator.isActive ? 'text-green-400' : 'text-swu-muted'
                }
              >
                {shieldGenerator.isActive ? t('aktiv') : t('inaktiv')}
              </span>
            </span>
            <button
              onClick={() =>
                run('generator', () =>
                  onToggleShieldGenerator(shieldGenerator.fieldIndex),
                )
              }
              disabled={busy === 'generator'}
              className="px-3 py-1 bg-swu-primary/10 border border-swu-border text-swu-primary text-xs rounded disabled:opacity-40"
            >
              {t('Schildgenerator {{value}}', { value: shieldGenerator.isActive ? t('deaktivieren') : t('aktivieren') })}
            </button>
          </div>
        )}
        <div className="flex gap-2">
          <NumberInput
            min={1}
            value={shieldAmount || ''}
            onChange={(e) =>
              setShieldAmount(Math.max(1, Number(e.target.value) || 1))
            }
            className="w-24 px-2 py-1 bg-swu-bg border border-swu-border rounded text-xs text-swu-primary"
          />
          <button
            onClick={() => run('load', () => onLoadColonyShields(shieldAmount))}
            disabled={busy === 'load' || defense.shields.max <= 0}
            className="px-3 py-1 bg-swu-accent/20 border border-swu-accent text-swu-accent text-xs rounded disabled:opacity-40"
          >
            {t('Laden')}
          </button>
        </div>
        <div className="flex gap-2">
          <NumberInput
            value={frequency}
            onChange={(e) => setFrequency(Number(e.target.value) || 1)}
            className="w-24 px-2 py-1 bg-swu-bg border border-swu-border rounded text-xs text-swu-primary"
          />
          <button
            onClick={() =>
              run('frequency', () => onSetShieldFrequency(frequency))
            }
            disabled={busy === 'frequency' || defense.shields.max <= 0}
            className="px-3 py-1 bg-swu-primary/10 border border-swu-border text-swu-primary text-xs rounded disabled:opacity-40"
          >
            {t('Frequenz setzen')}
          </button>
        </div>
      </div>

      <div className="bg-swu-surface border border-swu-border rounded px-3 py-2 text-xs space-y-1">
        <div className="text-[10px] font-bold text-swu-muted uppercase">
          {t('Phalanx')}
        </div>
        <div>
          {t('Energie-Phalanx:')}{' '}
          <span
            className={
              defense.energyPhalanx ? 'text-green-400' : 'text-swu-muted'
            }
          >
            {defense.energyPhalanx ? t('aktiv') : t('inaktiv')}
          </span>
        </div>
        <div>
          {t('Partikel-Phalanx:')}{' '}
          <span
            className={
              defense.particlePhalanx ? 'text-green-400' : 'text-swu-muted'
            }
          >
            {defense.particlePhalanx ? t('aktiv') : t('inaktiv')}
          </span>
        </div>
        <div>
          {t('Anti-Partikel:')}{' '}
          <span
            className={
              defense.antiParticle ? 'text-green-400' : 'text-swu-muted'
            }
          >
            {defense.antiParticle ? t('aktiv') : t('inaktiv')}
          </span>
        </div>
        {defense.particlePhalanx && (
          <select
            value={defense.torpedoTypeId ?? ''}
            onChange={(e) =>
              run('torpedo', () =>
                onSetDefenseTorpedoType(
                  e.target.value ? Number(e.target.value) : null,
                ),
              )
            }
            className="mt-2 px-2 py-1 bg-swu-bg border border-swu-border rounded text-xs text-swu-primary"
          >
            <option value="">{t('Kein Torpedo')}</option>
            {torpedoItems.map((item) => (
              <option key={item.id} value={item.id}>
                {t('{{name}} · Schaden {{baseDamage}} · ×{{amount}}', { name: item.name, baseDamage: item.baseDamage, amount: item.amount ?? 0 })}
              </option>
            ))}
          </select>
        )}
      </div>
      {error && <p className="text-[10px] text-red-400">{error}</p>}
    </div>
  );
}
