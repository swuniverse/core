import { shipImage } from '../../../lib/assets';
import { t } from '../../../lib/i18n';
import { catalogText } from '../../../lib/server-text';
import { ShipName } from '../../../components/ShipName';
import type { ColonyDetailV2 } from '../types';

/** What stands in the hangar, next to the storage: every landed ship, then the new hulls of each class. */
export function HangarDock({
  hangar,
  onOpenHangar,
}: {
  hangar?: ColonyDetailV2['hangar'];
  /** Missing while no hangar is active. */
  onOpenHangar?: () => void;
}) {
  const classes = (hangar?.startable ?? []).filter(({ amount }) => amount > 0);
  const landed = classes.flatMap((item) =>
    (item.landedShips ?? []).map((ship) => ({
      id: ship.key,
      item,
      name: ship.name,
      amount: 1,
      info: item.shipClassName,
      modules: ship.modules.map((module) => `${catalogText(module.name)} ${module.level}`).join(', '),
      lockReason: ship.startLockReason,
    })),
  );
  const fresh = classes
    .map((item) => ({
      id: `new-${item.shipClassId}`,
      item,
      name: item.shipClassName,
      amount: item.amount - (item.landedShips?.length ?? 0),
      info: t('Neuer Rumpf mit Standardausrüstung'),
      modules: '',
      lockReason: item.startLockReason,
    }))
    .filter(({ amount }) => amount > 0);
  const rows = [...landed, ...fresh];
  if (rows.length === 0) return null;

  return (
    <section aria-label={t('Schiffe im Hangar')} className="rounded border border-swu-border bg-swu-surface p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-wide text-swu-muted">
            {t('Schiffe im Hangar')}
          </div>
          <div className="mt-0.5 text-xs text-swu-primary">
            {t('{{landed}} gelandet · {{fresh}} neue Rümpfe', {
              landed: landed.length,
              fresh: fresh.reduce((sum, { amount }) => sum + amount, 0),
            })}
          </div>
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
      <div role="list" className="mt-3 grid gap-x-4 gap-y-1 sm:grid-cols-2">
        {rows.map(({ id, item, name, amount, info, modules, lockReason }) => (
          <div
            key={id}
            role="listitem"
            className="grid min-w-0 grid-cols-[2rem_2rem_minmax(0,1fr)] items-center gap-2 rounded border border-swu-border/50 bg-swu-bg/30 px-2 py-1"
          >
            <img
              src={shipImage(item.shipClassId, item.shipClassKey)}
              alt=""
              className="h-7 w-7 object-contain"
              loading="lazy"
            />
            <span className="text-right font-mono text-xs tabular-nums text-swu-primary">{amount}</span>
            <div className="min-w-0">
              <div className="truncate text-xs text-swu-primary"><ShipName name={name} /></div>
              <div className="text-[10px] text-swu-muted">{info}</div>
              {modules && <div className="text-[10px] text-swu-muted">{t('Module: {{modules}}', { modules })}</div>}
              {lockReason && <div className="text-[10px] text-yellow-300">{lockReason}</div>}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
