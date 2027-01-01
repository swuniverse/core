import { shipImage } from '../../../lib/assets';
import { t } from '../../../lib/i18n';
import { ShipName } from '../../../components/ShipName';
import type { ColonyDetailV2 } from '../types';

/** What stands in the hangar, one line each like the storage above; details are in the hangar itself. */
export function HangarDock({
  hangar,
  onOpenHangar,
}: {
  hangar?: ColonyDetailV2['hangar'];
  /** Missing while no hangar is active. */
  onOpenHangar?: () => void;
}) {
  const rows = new Map<string, { shipClassId: number; shipClassKey: string; name: string; amount: number }>();
  for (const { shipClassId, shipClassKey, shipClassName, amount, landedShips = [] } of hangar?.startable ?? []) {
    const names = landedShips.map(({ name }) => ({ name, count: 1 }));
    for (const { name, count } of [...names, { name: shipClassName, count: amount - names.length }]) {
      if (count <= 0) continue;
      const key = `${shipClassId}:${name}`;
      rows.set(key, { shipClassId, shipClassKey, name, amount: (rows.get(key)?.amount ?? 0) + count });
    }
  }
  if (rows.size === 0) return null;

  return (
    <section aria-label={t('Schiffe im Hangar')} className="rounded border border-swu-border bg-swu-surface p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="text-[10px] font-bold uppercase tracking-wide text-swu-muted">
          {t('Schiffe im Hangar')}
        </div>
        {onOpenHangar && (
          <button
            type="button"
            onClick={onOpenHangar}
            className="rounded border border-swu-border px-2 py-1 text-[10px] text-swu-primary hover:border-swu-accent"
          >
            {t('Hangar öffnen')}
          </button>
        )}
      </div>
      <div role="list" className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2">
        {[...rows].map(([key, { shipClassId, shipClassKey, name, amount }]) => (
          <div
            key={key}
            role="listitem"
            className="grid min-w-0 grid-cols-[2.5rem_2rem_minmax(0,1fr)] items-center gap-2 rounded border border-swu-border/50 bg-swu-bg/30 px-2 py-1"
          >
            <img src={shipImage(shipClassId, shipClassKey)} alt="" className="h-7 w-10 object-contain" loading="lazy" />
            <span className="text-right font-mono text-xs tabular-nums text-swu-primary">{amount}</span>
            <span className="truncate text-xs text-swu-primary"><ShipName name={name} /></span>
          </div>
        ))}
      </div>
    </section>
  );
}
