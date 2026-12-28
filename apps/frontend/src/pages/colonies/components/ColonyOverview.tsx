import { useMemo } from 'react';
import { BbCodeText } from '../../../components/BbCodeText';
import { commodityImage } from '../../../lib/assets';
import { PlanetImg } from '../../../components/PlanetImg';
import { formatBoostDate, formatBoostFactor, formatSignedAmount } from '../utils';
import { isColonyShielded, type Colony, type CommodityDef } from '../types';
import { localeTag, t } from '../../../lib/i18n';

const formatJobTime = (iso: string) =>
  new Date(iso).toLocaleString(localeTag(), {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

export function ColonyOverview({
  colonies,
  commodities,
  onSelect,
}: {
  colonies: Colony[];
  commodities: CommodityDef[];
  onSelect: (id: number) => void;
}) {
  const commodityMap = useMemo(
    () => Object.fromEntries(commodities.map((c) => [c.id, c])),
    [commodities],
  );

  const totalProduction = useMemo(() => {
    const map = new Map<number, number>();
    for (const c of colonies) {
      for (const d of c.productionDeltas ?? []) {
        map.set(d.commodityId, (map.get(d.commodityId) || 0) + d.amount);
      }
    }
    return Array.from(map.entries())
      .filter(([, amount]) => amount !== 0)
      .sort((a, b) => b[1] - a[1]);
  }, [colonies]);

  const allBuildJobs = useMemo(
    () =>
      colonies.flatMap((c) =>
        (c.activeBuildJobs ?? []).map((job) => ({
          ...job,
          colonyName: c.name,
        })),
      ),
    [colonies],
  );

  const allTerraformingJobs = useMemo(
    () =>
      colonies.flatMap((c) =>
        (c.terraformingJobs ?? []).map((job) => ({
          ...job,
          colonyName: c.name,
        })),
      ),
    [colonies],
  );

  const allModuleJobs = useMemo(
    () =>
      colonies.flatMap((c) =>
        (c.moduleJobs ?? []).map((job) => ({ ...job, colonyName: c.name })),
      ),
    [colonies],
  );

  const productionBoost =
    colonies.find((c) => c.productionBoost?.active)?.productionBoost ?? null;
  const foodSupply =
    colonies.find((c) => c.overview?.accountFoodSupply)?.overview?.accountFoodSupply ?? null;

  const statusBar = (current: number, max: number, tone: string) => (
    <span className="inline-flex h-2.5 w-14 overflow-hidden border border-swu-border bg-black/50 align-middle">
      <span
        className={tone}
        style={{
          width: `${Math.min(100, Math.round((current / Math.max(1, max)) * 100))}%`,
        }}
      />
    </span>
  );

  return (
    <div className="space-y-3" data-tutorial="colony-overview">
      <div className="flex items-center gap-2">
        <span
          className="text-sm font-bold text-swu-primary"
          style={{ fontFamily: 'var(--font-swu-display)' }}
        >
          {t('Kolonien')}
        </span>
        <span className="text-[10px] text-swu-muted font-mono">
          {t('/ Übersicht')}
        </span>
      </div>

      {foodSupply && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 border border-swu-border bg-swu-surface px-4 py-2 text-sm"
          data-testid="account-food-supply"
          title={t('Grundversorgung aller Kolonien geteilt durch die Bevölkerung aller Kolonien. Bestimmt Zuzug und Crew auf jeder Kolonie.')}
        >
          <span className="text-swu-muted">{t('Grundversorgung deines Reiches')}</span>
          <span className="font-mono text-swu-text">
            {t('{{absolute}} für {{population}} Bevölkerung ·', { absolute: foodSupply.absolute.toLocaleString(localeTag()), population: foodSupply.population.toLocaleString(localeTag()) })}{' '}
            <span
              className={`font-bold ${
                foodSupply.percent >= 100 ? 'text-green-400' : 'text-amber-300'
              }`}
            >
              {foodSupply.percent} %
            </span>
          </span>
        </div>
      )}

      {productionBoost && (
        <div
          className="space-y-0.5 border border-swu-warning/40 bg-swu-warning/10 px-4 py-2 text-sm text-swu-text"
          data-testid="production-boost"
        >
          <div>
            {t('Für die Aufbauphase bekommst du einen Booster auf die Grundproduktion, der mit der Zeit weniger wird.')}
          </div>
          <div>
            {t('Dein aktueller Booster beträgt:')}{' '}
            <span className="font-bold text-swu-warning">
              {formatBoostFactor(productionBoost.factor)}
            </span>
          </div>
          {productionBoost.nextStepDate && productionBoost.nextFactor != null && (
            <div>
              {productionBoost.nextFactor > 1 ? (
                <>
                  {t('Am {{nextStepDate}} wird der Booster auf', { nextStepDate: formatBoostDate(productionBoost.nextStepDate) })}{' '}
                  <span className="font-bold text-swu-warning">
                    {formatBoostFactor(productionBoost.nextFactor)}
                  </span>{' '}
                  {t('reduziert.')}
                </>
              ) : (
                <>{t('Am {{nextStepDate}} endet der Booster.', { nextStepDate: formatBoostDate(productionBoost.nextStepDate) })}</>
              )}
            </div>
          )}
        </div>
      )}

      <div className="space-y-4">
        <div className="space-y-4">
          <div className="overflow-x-auto border border-swu-border bg-swu-surface">
            <table className="min-w-[1200px] w-full text-sm">
              <thead>
                <tr className="border-b border-swu-border/50 text-xs text-swu-muted">
                  <th className="w-24 px-4 py-3 font-normal" />
                  <th className="text-left px-4 py-3 font-normal">{t('Name')}</th>
                  <th className="px-4 py-3 text-center font-normal">
                    {t('Signaturen')}
                  </th>
                  <th className="px-4 py-3 text-center font-normal">
                    {t('Crewman')}{' '}
                    <img
                      src="/assets/buttons/info2.png"
                      alt=""
                      className="inline size-3"
                    />
                  </th>
                  <th className="px-4 py-3 text-right font-normal">
                    {t('Bevölkerung')}{' '}
                    <img
                      src="/assets/buttons/info2.png"
                      alt=""
                      className="inline size-3"
                    />
                  </th>
                  <th className="px-4 py-3 text-right font-normal">{t('Energie')}</th>
                  <th className="px-4 py-3 text-right font-normal">{t('Lager')}</th>
                </tr>
              </thead>
              <tbody>
                {colonies.map((c) => {
                  const overview = c.overview;
                  const population = overview?.population ?? {
                    current: c.population,
                    max: c.populationMax,
                    immigration: 0,
                  };
                  const energy = overview?.energy ?? {
                    current: c.energy,
                    max: c.energyMax,
                    production: 0,
                  };
                  const storage = overview?.storage ?? {
                    current: c.storageUsed,
                    max: c.storageMax,
                    production: 0,
                  };
                  const location = overview?.location;
                  const status = overview?.status;
                  const crewOverLimit =
                    (c.crewSummary?.assigned ?? 0) >
                    (c.crewSummary?.limit ?? 0);
                  return (
                    <tr
                      key={c.id}
                      onClick={() => onSelect(c.id)}
                      className="cursor-pointer border-b border-swu-border/20 transition-colors hover:bg-swu-accent/5"
                    >
                      <td className="px-4 py-3 text-center">
                        <PlanetImg
                          classId={
                            c.celestialObject?.classId ?? c.colonyClassId ?? 201
                          }
                          name={c.celestialObject?.name}
                          objectType={c.celestialObject?.objectType}
                          shielded={isColonyShielded(c)}
                          className="mx-auto size-14 object-contain"
                        />
                      </td>
                      <td className="px-4 py-3 align-middle">
                        <div className="flex items-center gap-1.5 font-bold text-swu-primary">
                          {status?.blocked && (
                            <img
                              src="/assets/buttons/block2.png"
                              alt={t('Blockiert')}
                              className="size-5"
                            />
                          )}
                          {status?.defended && (
                            <img
                              src="/assets/buttons/defend1.png"
                              alt={t('Verteidigt')}
                              title={t('Verteidigt')}
                              className="size-5"
                            />
                          )}
                          <BbCodeText text={c.name} as="span" inlineOnly />
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-swu-muted">
                          {location?.systemTypeId && (
                            <img
                              src={`/assets/map/systemtypes/${location.systemTypeId}.png`}
                              alt=""
                              className="size-4 object-contain"
                            />
                          )}
                          {location
                            ? t('{{x}}|{{y}} ({{systemName}}-System {{systemX}}|{{systemY}})', { x: location.x, y: location.y, systemName: location.systemName ?? t('Unbekannt'), systemX: location.systemX ?? '?', systemY: location.systemY ?? '?' })
                            : c.locationLabel || t('Unbekannt')}
                        </div>
                        {(c.consumption ?? []).length > 0 && (
                          <ul className="mt-1 space-y-0.5 text-xs text-swu-muted">
                            {(c.consumption ?? []).map((item) => (
                              <li
                                key={item.commodityId}
                                className="flex items-center gap-1"
                              >
                                <img
                                  src={commodityImage(item.commodityId)}
                                  alt=""
                                  className="size-4 object-contain"
                                  loading="lazy"
                                />
                                {commodityMap[item.commodityId]?.name ??
                                  `#${item.commodityId}`}{' '}
                                <span className="font-mono text-red-400">
                                  {formatSignedAmount(item.amount)}
                                </span>{' '}
                                {t('({{rounds}} Runden)', { rounds: item.rounds })}
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center font-mono">
                        <button
                          type="button"
                          title={t('Sektor-Scan öffnen')}
                          aria-label={t('Signaturen von {{name}}: Sektor-Scan öffnen', { name: c.name })}
                          className="text-swu-accent underline"
                          onClick={(event) => {
                            event.stopPropagation();
                            onSelect(c.id);
                          }}
                        >
                          {c.signatureCount ?? 0}
                        </button>
                      </td>
                      <td
                        className={`px-4 py-3 text-center font-mono ${crewOverLimit ? 'text-red-400' : 'text-swu-text'}`}
                      >
                        {c.crewSummary
                          ? `${c.crewSummary.assigned}/${c.crewSummary.limit} (${c.crewSummary.inTraining})`
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-swu-text">
                        <img
                          src="/assets/bev/bev_used_5_1.png"
                          alt=""
                          className="mr-1.5 inline size-6 object-contain"
                        />
                        {population.current}/{population.max} (
                        {formatSignedAmount(population.immigration)})
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-swu-text">
                        {statusBar(
                          energy.current,
                          energy.max,
                          energy.production < 0
                            ? 'bg-red-500'
                            : 'bg-swu-warning',
                        )}{' '}
                        {energy.current}/{energy.max} (
                        {formatSignedAmount(energy.production)})
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-swu-text">
                        {statusBar(
                          storage.current,
                          storage.max,
                          'bg-swu-success',
                        )}{' '}
                        {storage.current}/{storage.max} (
                        {formatSignedAmount(storage.production)})
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {allBuildJobs.length > 0 && (
            <div className="border border-swu-border bg-swu-surface">
              <div className="border-b border-swu-border/50 px-4 py-2 text-xs font-bold uppercase text-swu-muted">
                {t('Aktuelle Bauvorgänge')}
              </div>
              <div className="divide-y divide-swu-border/20">
                {allBuildJobs.map((job, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-3 px-4 py-2 text-xs"
                  >
                    <span className="text-swu-primary font-medium">
                      {job.buildingName}
                    </span>
                    {'progress' in job && typeof job.progress === 'number' && (
                      <div
                        className="flex gap-px w-14 shrink-0"
                        role="progressbar"
                        aria-valuenow={job.progress}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={t('Bau {{buildingName}}', { buildingName: job.buildingName })}
                      >
                        {Array.from({ length: 10 }, (_, si) => {
                          const progress = job.progress as number;
                          return (
                            <div
                              key={si}
                              className={`h-1.5 flex-1 ${si < Math.round(progress / 10) ? 'bg-swu-warning' : 'bg-swu-bg'} ${si === 0 ? 'rounded-l-sm' : ''} ${si === 9 ? 'rounded-r-sm' : ''} border border-swu-border/30`}
                            />
                          );
                        })}
                      </div>
                    )}
                    {job.finishesAt && (
                      <span className="text-swu-muted">
                        {formatJobTime(job.finishesAt)}
                      </span>
                    )}
                    {job.activateAfterBuild != null && (
                      <span className="text-swu-muted">
                        {job.activateAfterBuild
                          ? t('wird nach dem Bau aktiviert')
                          : t('wird nach dem Bau deaktiviert')}
                      </span>
                    )}
                    <span className="text-swu-muted ml-auto">
                      <BbCodeText text={job.colonyName} as="span" inlineOnly />
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {allTerraformingJobs.length > 0 && (
            <div className="border border-swu-border bg-swu-surface">
              <div className="border-b border-swu-border/50 px-4 py-2 text-xs font-bold uppercase text-swu-muted">
                {t('Aktuelle Terraformingvorgänge')}
              </div>
              <div className="divide-y divide-swu-border/20">
                {allTerraformingJobs.map((job, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-3 px-4 py-2 text-xs"
                  >
                    <span className="text-swu-muted"><BbCodeText text={job.colonyName} as="span" inlineOnly /></span>
                    <span className="text-swu-muted">
                      {t('Feld {{fieldIndex}}', { fieldIndex: job.fieldIndex })}
                    </span>
                    <span className="text-swu-primary font-medium">
                      {job.name}
                    </span>
                    {job.progress != null && (
                      <span className="inline-flex items-center gap-1">
                        {statusBar(job.progress, 100, 'bg-swu-accent')}
                        <span className="font-mono">{job.progress} %</span>
                      </span>
                    )}
                    {job.finishesAt && (
                      <span className="text-swu-muted ml-auto">
                        {formatJobTime(job.finishesAt)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {allModuleJobs.length > 0 && (
            <div className="border border-swu-border bg-swu-surface">
              <div className="border-b border-swu-border/50 px-4 py-2 text-xs font-bold uppercase text-swu-muted">
                {t('Modulproduktion')}
              </div>
              <div className="divide-y divide-swu-border/20">
                {allModuleJobs.map((job, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-3 px-4 py-2 text-xs"
                  >
                    <span className="text-swu-muted"><BbCodeText text={job.colonyName} as="span" inlineOnly /></span>
                    <span className="text-swu-primary font-medium">
                      {job.name}
                    </span>
                    <span className="font-mono">{job.amount}x</span>
                    <span className="text-swu-muted ml-auto">
                      {t('mit dem nächsten Tick')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {totalProduction.length > 0 && (
          <div className="w-full lg:ml-auto lg:w-[420px]">
            <div className="border border-swu-border bg-swu-surface">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-swu-border/50 text-xs text-swu-muted">
                    <th className="px-4 py-2 text-left font-normal">{t('Ware')}</th>
                    <th className="px-4 py-2 text-right font-normal">
                      {t('Gesamtproduktion')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {totalProduction.map(([commodityId, amount]) => (
                    <tr
                      key={commodityId}
                      className="border-b border-swu-border/20"
                    >
                      <td className="flex items-center gap-2 px-4 py-2">
                        <img
                          src={commodityImage(commodityId)}
                          alt=""
                          className="size-5 object-contain"
                          loading="lazy"
                        />
                        <span className="text-swu-muted">
                          {commodityMap[commodityId]?.name || `#${commodityId}`}
                        </span>
                      </td>
                      <td
                        className={`px-4 py-2 text-right font-mono ${amount >= 0 ? 'text-green-400' : 'text-red-400'}`}
                      >
                        {formatSignedAmount(amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
