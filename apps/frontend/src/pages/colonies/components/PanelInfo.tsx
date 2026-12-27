import { Link } from 'react-router-dom';
import { ShipName } from '../../../components/ShipName';
import type { AnomalyViewDto, ColonyEnvironmentScanDto } from '@swuniverse/shared';

import { BbCodeText } from '../../../components/BbCodeText';
import { PlanetImg } from '../../../components/PlanetImg';
import {
  AnomalyMarkers,
  formatAnomaly,
} from '../../../components/starmap/AnomalyMarker';
import { SettlementBadge, SOLAR_OUTPUT_HINT } from '../../../lib/settlement-rating';
import { swuColonyClock } from '../../../lib/daylight';
import { systemFieldBackground } from '../../../lib/map-terrain';
import {
  buttonImage,
  commodityImage,
  planetThumbnail,
  shipImage,
  starTileImage,
  systemTypeImage,
} from '../../../lib/assets';
import { isColonyShielded, type Colony, type ColonyDetailV2 } from '../types';
import type { SwuColonyEcosystem } from '../useSwuColonyEcosystem';
import { colonyClock, formatSeconds, formatSignedAmount } from '../utils';
import { PanelOrbit } from './PanelOrbit';
import { ColonyConversionNotice } from './ColonyConversionDialog';
import { localeTag, t } from '../../../lib/i18n';

type PanelInfoProps = {
  colony: Colony;
  detail?: ColonyDetailV2;
  environmentScan: ColonyEnvironmentScanDto | null;
  environmentScanError: string | null;
  /** Nur SWU-Kolonien (siehe useSwuColonyEcosystem). */
  ecosystem?: SwuColonyEcosystem | null;
  onOpenOrbitManagement: () => void;
  orbitProps: Omit<
    React.ComponentProps<typeof PanelOrbit>,
    | 'colonyId'
    | 'orbitShips'
    | 'compact'
    | 'showHeading'
    | 'showManagementButton'
  >;
};

/** STU `t_1..4` button icons: Morgen, Tag, Abend, Nacht. */
const DAY_TIME_ICON = { Morgen: 1, Tag: 2, Abend: 3, Nacht: 4 } as const;

const sectionClass = 'border border-swu-border bg-swu-surface px-3 py-2';
const headingClass =
  'mb-1.5 text-[11px] font-bold uppercase tracking-wide text-swu-muted';

export function PanelInfo({
  colony,
  detail,
  environmentScan,
  environmentScanError,
  ecosystem,
  onOpenOrbitManagement,
  orbitProps,
}: PanelInfoProps) {
  const storageIds = new Set(
    (colony.storage ?? []).map((item) => item.commodityId),
  );
  const deposits = detail?.deposits ?? [];
  const depositIds = new Set(deposits.map((deposit) => deposit.commodityId));
  // Deposits have their own row with the amount left; zero balances say nothing (STU shows neither).
  const effects =
    detail?.productionDeltas.filter(
      (delta) =>
        delta.amount !== 0 &&
        !storageIds.has(delta.commodityId) &&
        !depositIds.has(delta.commodityId),
    ) ?? [];

  const social = detail?.social?.local;

  const station = detail?.orbitStation;
  const rotationFactor = detail?.surface?.rotationFactor;
  // SWU colonies follow their ecosystem (same clock as the surface map); STU-generated ones use rotationFactor.
  const swuClock = ecosystem ? swuColonyClock(ecosystem, Date.now()) : null;
  const clock = swuClock
    ? {
        ...swuClock,
        rotationSeconds:
          swuClock.rotationHours == null ? null : swuClock.rotationHours * 3600,
      }
    : rotationFactor
      ? colonyClock(rotationFactor, Math.floor(Date.now() / 1000))
      : null;

  const forecast = detail?.tickForecast;

  return (
    <div className="space-y-2">
      {forecast && (forecast.storageFull || forecast.deactivations.length > 0) && (
        <section
          className="border border-yellow-400/60 bg-swu-surface px-3 py-2 text-xs text-yellow-300"
          aria-label={t('Hinweise zum nächsten Tick')}
        >
          <h3 className={headingClass}>{t('Nächster Tick')}</h3>
          <ul className="space-y-0.5">
            {forecast.storageFull && (
              <li>{t('Lager voll: {{name}} wird nicht vollständig eingelagert.', { name: forecast.storageFull.name })}</li>
            )}
            {forecast.deactivations.map((entry) => (
              <li key={entry.fieldIndex}>
                {t('{{buildingName}} (Feld {{fieldIndex}}) wird im nächsten Tick abgeschaltet: {{reason}}', { buildingName: entry.buildingName, fieldIndex: entry.fieldIndex, reason: entry.reason })}
              </li>
            ))}
          </ul>
        </section>
      )}
      {ecosystem === null && colony.celestialObject?.objectType !== 3 && (
        <ColonyConversionNotice colonyId={colony.id} />
      )}
      {station && (
        <section className={sectionClass}>
          <h3 className={headingClass}>{t('Station im Orbit')}</h3>
          <div className="flex items-center gap-2">
            <img
              src={shipImage(station.shipClassId, station.shipClassKey)}
              alt=""
              className="h-10 w-10 object-contain"
            />
            <div className="text-sm">
              <ShipName name={station.name} className="text-swu-primary" />
              <div className="text-xs text-swu-muted">{station.shipClassName}</div>
              <div className="text-xs text-swu-muted">
                {t('Besitzer: {{ownerName}}', { ownerName: station.ownerName ?? t('Unbekannt') })}
              </div>
            </div>
          </div>
        </section>
      )}
      <section className={sectionClass}>
        <h3 className={headingClass}>{t('Schiffe im Orbit')}</h3>
        <PanelOrbit
          {...orbitProps}
          colonyId={colony.id}
          orbitShips={detail?.orbitShips ?? []}
          foreignOrbitShips={detail?.foreignOrbitShips ?? []}
          compact
          showHeading={false}
          showManagementButton={false}
        />
      </section>

      <div className="grid gap-2 lg:grid-cols-[minmax(0,1.2fr)_auto_minmax(0,1fr)]">
        <section className={sectionClass}>
          <h3 className={headingClass}>{t('Planet')}</h3>
          <button
            type="button"
            onClick={onOpenOrbitManagement}
            className="mb-2 w-full border border-swu-accent/60 px-2 py-1 text-xs text-swu-accent hover:border-swu-accent"
          >
            {t('Orbitalmanagement')}
          </button>
          {colony.celestialObject && (
            <>
              <div className="flex items-center gap-2">
                {colony.celestialObject.classId && (
                  <PlanetImg
                    classId={colony.celestialObject.classId}
                    name={colony.celestialObject.name}
                    objectType={colony.celestialObject.objectType}
                    shielded={isColonyShielded(colony)}
                    className="h-16 w-16 shrink-0 object-contain"
                    emojiClassName="text-5xl"
                  />
                )}
                <div className="text-sm">
                  <div className="text-swu-primary">
                    {colony.celestialObject.name || <BbCodeText text={colony.name} as="span" inlineOnly />}
                  </div>
                  {colony.posX != null && colony.posY != null && (
                    <div className="font-mono text-[10px] text-swu-muted">
                      {colony.posX}|{colony.posY}
                    </div>
                  )}
                </div>
              </div>
              {clock && (
                <div className="mt-2 space-y-0.5 text-sm text-swu-primary">
                  <div className="flex items-center gap-2">
                    <img
                      src={buttonImage(`t_${DAY_TIME_ICON[clock.dayTime]}`)}
                      alt={t(clock.dayTime)}
                      title={t(clock.dayTime)}
                    />
                    <span>{clock.time ? t('{{time}} Uhr', { time: clock.time }) : t(clock.dayTime)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <img
                      src={buttonImage('classm')}
                      alt={t('Eigenrotationsdauer')}
                      title={t('Eigenrotationsdauer')}
                    />
                    <span>
                      {clock.rotationSeconds == null
                        ? t('Gebundene Rotation')
                        : formatSeconds(clock.rotationSeconds)}
                    </span>
                  </div>
                </div>
              )}
              {ecosystem && (
              <div className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
                <span className="text-swu-muted">{t('Ökosystem')}</span>
                <span className="text-swu-primary">
                  {ecosystem.primaryBiome ?? t('Unbekannt')}
                  {ecosystem.secondaryBiome ? ` / ${ecosystem.secondaryBiome}` : ''}
                </span>
                {ecosystem.temperatureRangeK && (
                  <>
                    <span className="text-swu-muted">{t('Temperatur')}</span>
                    <span className="text-swu-primary">
                      {Math.round(ecosystem.temperatureRangeK[0])} –{' '}
                      {Math.round(ecosystem.temperatureRangeK[1])} K
                    </span>
                  </>
                )}
                {ecosystem.tidalLocked && ecosystem.terminatorShiftHours != null && (
                  <>
                    <span className="text-swu-muted">{t('Terminator')}</span>
                    <span className="text-swu-primary">
                      {t('pendelt alle {{terminatorShiftHours}} Stunden', { terminatorShiftHours: ecosystem.terminatorShiftHours })}
                    </span>
                  </>
                )}
                {ecosystem.settlement && (
                  <>
                    <span className="text-swu-muted">{t('Bedingungen')}</span>
                    <span>
                      <SettlementBadge settlement={ecosystem.settlement} />
                    </span>
                  </>
                )}
                {ecosystem.solarOutputTJ != null && (
                  <>
                    <span className="text-swu-muted" title={t(SOLAR_OUTPUT_HINT)}>{t('Solareintrag')}</span>
                    <span className="text-swu-accent" title={t(SOLAR_OUTPUT_HINT)}>
                      {t('{{solarOutputTJ}} TJ', { solarOutputTJ: ecosystem.solarOutputTJ.toLocaleString(localeTag()) })}
                    </span>
                  </>
                )}
              </div>
              )}
              {colony.celestialObject.description && (
                <BbCodeText
                  text={colony.celestialObject.description}
                  className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-swu-muted"
                />
              )}
            </>
          )}
        </section>

        <SystemScan
          environmentScan={environmentScan}
          error={environmentScanError}
        />

        <section className={sectionClass}>
          <h3 className={headingClass}>{t('Sternensystem')}</h3>
          {colony.starSystem ? (
            <div className="flex items-center gap-2">
              <img
                src={systemTypeImage(colony.starSystem.systemTypeId)}
                alt=""
                className="h-10 w-10 object-contain"
              />
              <div>
                <Link
                  to={`/database/systems/${colony.starSystem.id}`}
                  className="text-sm text-swu-accent hover:underline"
                >
                  {colony.starSystem.name}
                </Link>
                {colony.starSystem.cx != null &&
                  colony.starSystem.cy != null && (
                    <div className="font-mono text-[10px] text-swu-muted">
                      {t('Sektor {{cx}}|{{cy}}', { cx: colony.starSystem.cx, cy: colony.starSystem.cy })}
                    </div>
                  )}
                {colony.starSystem.systemTypeName && (
                  <div className="mt-2 text-sm">
                    <span className="text-swu-muted">{t('Typ:')}{' '}</span>
                    <span className="text-swu-primary">
                      {colony.starSystem.systemTypeName}
                    </span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <p className="text-xs text-swu-muted">{t('Nicht verfügbar.')}</p>
          )}
        </section>
      </div>

      {detail && (
        <section data-tutorial="colony-population" className={sectionClass}>
          <h3 className={headingClass}>{t('Bevölkerung')}</h3>
          <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 xl:grid-cols-5">
            <PopulationValue label={t('Gesamt')} value={detail.population.current} />
            <PopulationValue
              label={t('Arbeiter')}
              value={detail.population.workers}
            />
            <PopulationValue
              label={t('Verfügbar')}
              value={detail.population.available}
            />
            <PopulationValue
              label={t('Wohnraum')}
              value={`${detail.population.housingFree ?? detail.population.housing} (${detail.population.housingMax ?? detail.population.max})`}
            />
            <PopulationValue
              label={t('Entwicklung')}
              value={formatSignedAmount(detail.population.growth)}
            />
          </div>
        </section>
      )}

      {detail?.planetaryDefense && detail.planetaryDefense.length > 0 && (
        <section className={sectionClass}>
          <h3 className={headingClass}>{t('Planetare Verteidigung')}</h3>
          <div className="space-y-1 text-xs">
            {detail.planetaryDefense.map((defense) => (
              <div
                key={`${defense.fieldIndex}-${defense.functionId}`}
                className="flex justify-between"
              >
                <span className="text-swu-muted">
                  {t('Feld {{fieldIndex}}: {{buildingName}}', { fieldIndex: defense.fieldIndex, buildingName: defense.buildingName })}
                </span>
                <span className="text-swu-primary">{defense.functionName}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {detail?.asteroidExhausted && (
        <div className="border border-amber-500/40 bg-amber-950/20 px-4 py-3 text-xs text-amber-200">
          {t('Dieser Asteroid ist für deinen Account vollständig erschöpft. Weitere Abbaugebäude bleiben deaktiviert; eine spätere Neubesiedlung liefert keine Rohstoffe.')}
        </div>
      )}

      {(effects.length > 0 || deposits.length > 0 || social) && (
        <section className={sectionClass}>
          <h3 className={headingClass}>{t('Effekte')}</h3>
          <div className="grid grid-cols-1 gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
            {effects.map((effect) => (
              <div key={effect.commodityId} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-swu-muted">
                  <CommodityIcon commodityId={effect.commodityId} name={effect.name} />
                  {effect.name}
                </span>
                <span
                  className={
                    effect.amount >= 0 ? 'text-green-400' : 'text-red-400'
                  }
                >
                  {formatSignedAmount(effect.amount)}
                </span>
              </div>
            ))}
            {social && (
              <div
                className="flex items-center justify-between gap-2"
                title={t('Grundversorgung aller Kolonien geteilt durch die Bevölkerung aller Kolonien. Bestimmt Zuzug und Crew.')}
              >
                <span className="flex items-center gap-1.5 text-swu-muted">
                  <CommodityIcon commodityId={social.lifeStandard.commodityId} name={t('Grundversorgung')} />
                  {t('Grundversorgung (Account)')}
                </span>
                <span
                  className={
                    social.accountLifeStandard.percent >= 100
                      ? 'text-green-400'
                      : 'text-amber-300'
                  }
                >
                  {social.accountLifeStandard.percent} %
                </span>
              </div>
            )}
            {social && social.misery > 0 && (
              <div
                className="flex items-center justify-between gap-2"
                title={t('Arbeit: {{fromWorkers}} ({{workers}} Arbeiter / 10), Upgrades: {{fromUpgrades}}, Kuppeln: {{fromHousing}}', { fromWorkers: social.miseryBreakdown.fromWorkers, workers: social.miseryBreakdown.workers, fromUpgrades: social.miseryBreakdown.fromUpgrades, fromHousing: social.miseryBreakdown.fromHousing })}
              >
                <span className="flex items-center gap-1.5 text-swu-muted">
                  <span className="h-5 w-5 shrink-0" aria-hidden />
                  {t('Elend{{value}}', { value: social.miseryActive ? '' : ` ${t('(wirkt noch nicht)')}` })}
                </span>
                <span className="text-red-400">{formatSignedAmount(-social.misery)}</span>
              </div>
            )}
            {deposits.map((deposit) => (
              <div
                key={deposit.commodityId}
                className="flex items-center justify-between gap-2"
              >
                <span
                  className={`flex items-center gap-1.5 ${
                    deposit.depleted ? 'text-red-400' : 'text-swu-muted'
                  }`}
                >
                  <CommodityIcon commodityId={deposit.commodityId} name={deposit.name} />
                  {deposit.name}
                </span>
                <span className="ml-auto text-swu-primary">
                  {deposit.amountLeft.toLocaleString(localeTag())}
                </span>
                {deposit.delta !== 0 && (
                  <span
                    className={
                      deposit.delta < 0 ? 'text-red-400' : 'text-green-400'
                    }
                  >
                    {formatSignedAmount(deposit.delta)}
                  </span>
                )}
                {deposit.delta === 0 && deposit.inflow != null && deposit.inflow > 0 && (
                  <span
                    className="text-swu-muted"
                    title={t('Nachschub pro Tick, vollständig abgebaut')}
                  >
                    {formatSignedAmount(deposit.inflow)} / {formatSignedAmount(-deposit.inflow)}
                  </span>
                )}
              </div>
            ))}
          </div>
          {deposits.length > 0 && colony.celestialObject?.objectType === 3 && (
            <p className="mt-1.5 text-[10px] text-swu-muted">
              {t('Asteroidenlagerstätten · accountgebunden')}
            </p>
          )}
        </section>
      )}
    </div>
  );
}

function CommodityIcon({ commodityId, name }: { commodityId: number; name: string }) {
  return (
    <img
      src={commodityImage(commodityId)}
      alt=""
      className="h-5 w-5 shrink-0 object-contain"
      loading="lazy"
    />
  );
}

function SystemScan({
  environmentScan,
  error,
}: {
  environmentScan: ColonyEnvironmentScanDto | null;
  error: string | null;
}) {
  const xs = environmentScan
    ? range(environmentScan.bounds.minX, environmentScan.bounds.maxX)
    : [];
  const ys = environmentScan
    ? range(environmentScan.bounds.minY, environmentScan.bounds.maxY)
    : [];
  const fields = new Map(
    environmentScan?.fields.map((field) => [`${field.x}|${field.y}`, field]) ??
      [],
  );
  const signatures = new Map(
    environmentScan?.signatures.map((signature) => [
      `${signature.x}|${signature.y}`,
      signature.visibleCount,
    ]) ?? [],
  );
  const anomalies = new Map<string, AnomalyViewDto[]>();
  for (const anomaly of environmentScan?.anomalies ?? []) {
    const coordinate = `${anomaly.x}|${anomaly.y}`;
    anomalies.set(coordinate, [...(anomalies.get(coordinate) ?? []), anomaly]);
  }
  const shields = new Set(
    environmentScan?.colonyShields
      .filter((shield) => shield.shielded)
      .map((shield) => `${shield.x}|${shield.y}`) ?? [],
  );

  return (
    <section className={sectionClass}>
      <h3 className={headingClass}>{t('Umgebungsscan')}</h3>
      {error ? (
        <p className="text-xs text-red-400">{error}</p>
      ) : environmentScan ? (
        <div className="space-y-3">
          <div
            className="mx-auto grid w-fit gap-px bg-swu-border"
            style={{
              gridTemplateColumns: `1.5rem repeat(${xs.length}, 2.5rem)`,
            }}
          >
          <div aria-hidden="true" className="bg-swu-surface" />
          {xs.map((x) => (
            <div
              key={`x-${x}`}
              className="flex h-5 items-center justify-center bg-swu-surface font-mono text-[9px] text-swu-muted"
            >
              {x}
            </div>
          ))}
          {ys.flatMap((y) => [
            <div
              key={`y-${y}`}
              className="flex h-10 items-center justify-center bg-swu-surface font-mono text-[9px] text-swu-muted"
            >
              {y}
            </div>,
            ...xs.map((x) => {
              const coordinate = `${x}|${y}`;
              return (
                <ScanCell
                  key={coordinate}
                  x={x}
                  y={y}
                  field={fields.get(coordinate)}
                  signatureCount={signatures.get(coordinate) ?? 0}
                  shielded={shields.has(coordinate)}
                  anomalies={anomalies.get(coordinate)}
                />
              );
            }),
          ])}
          </div>
          {environmentScan.anomalies.length > 0 && (
            <ul className="space-y-0.5 text-xs text-fuchsia-300">
              {environmentScan.anomalies.map((anomaly, index) => (
                <li key={`${anomaly.x}|${anomaly.y}-${anomaly.type}-${index}`}>
                  {anomaly.x}|{anomaly.y}: {formatAnomaly(anomaly)}
                </li>
              ))}
            </ul>
          )}
          <SectorSignatures scan={environmentScan} />
        </div>
      ) : (
        <p className="text-xs text-swu-muted">{t('Umgebungsscan nicht verfügbar')}</p>
      )}
    </section>
  );
}

function SectorSignatures({ scan }: { scan: ColonyEnvironmentScanDto }) {
  const hasFaded =
    scan.fadedSignatures.uncloaked > 0 || scan.fadedSignatures.cloaked > 0;
  if (scan.sectorSignatures.length === 0 && !hasFaded) {
    return <p className="text-xs text-swu-muted">{t('Keine fremden Signaturen')}</p>;
  }

  return (
    <div className="space-y-2 text-xs">
      {scan.sectorSignatures.length > 0 && (
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-swu-border text-left text-swu-muted">
              <th className="py-1 pr-2 font-medium">{t('Rumpf')}</th>
              <th className="py-1 pr-2 font-medium">{t('Schiffsname')}</th>
              <th className="py-1 font-medium">{t('Alter')}</th>
            </tr>
          </thead>
          <tbody>
            {scan.sectorSignatures.map((signature) => (
              <tr
                key={signature.spacecraftId}
                className="border-b border-swu-border/40"
              >
                <td className="py-1 pr-2 text-swu-primary">
                  {signature.shipClassName ?? '?'}
                </td>
                <td className="py-1 pr-2 text-swu-primary">
                  <ShipName name={signature.spacecraftName ?? '?'} />
                </td>
                <td className="py-1 text-swu-muted">
                  {formatSignatureAge(signature.createdAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {hasFaded && (
        <div>
          <div className="font-medium text-swu-muted">{t('Verblasste Signaturen')}</div>
          <div className="flex gap-4 text-swu-primary">
            {scan.fadedSignatures.uncloaked > 0 && (
              <span>{t('Ungetarnt: {{uncloaked}}', { uncloaked: scan.fadedSignatures.uncloaked })}</span>
            )}
            {scan.fadedSignatures.cloaked > 0 && (
              <span>{t('Getarnt: {{cloaked}}', { cloaked: scan.fadedSignatures.cloaked })}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function formatSignatureAge(createdAt: string) {
  const minutes = Math.max(
    0,
    Math.floor((Date.now() - new Date(createdAt).getTime()) / 60_000),
  );
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h`;
}

function ScanCell({
  x,
  y,
  field,
  signatureCount,
  shielded,
  anomalies,
}: {
  x: number;
  y: number;
  field?: ColonyEnvironmentScanDto['fields'][number];
  signatureCount: number;
  shielded: boolean;
  anomalies?: AnomalyViewDto[];
}) {
  const object = field?.celestialObject;
  const background =
    field && object?.classId
      ? systemFieldBackground({ id: field.fieldTypeId, key: '' }, x, y)
      : null;
  const image = object?.classId
    ? planetThumbnail(object.classId)
    : field
      ? starTileImage(field.fieldTypeId)
      : null;
  const details = [
    field?.fieldTypeName ?? t('Nicht verfügbar'),
    object?.name,
    signatureCount > 0
      ? `${signatureCount} ${signatureCount === 1 ? t('Signatur') : t('Signaturen')}`
      : null,
    shielded ? t('Kolonieschild') : null,
    ...(anomalies ?? []).map((anomaly) => t('Anomalie: {{anomaly}}', { anomaly: formatAnomaly(anomaly) })),
  ].filter(Boolean);
  const label = `${x}|${y}: ${details.join(', ')}`;

  return (
    <div
      aria-label={label}
      title={label}
      className="relative flex h-10 w-10 items-center justify-center bg-swu-bg text-[9px] text-swu-muted"
    >
      {background?.image && (
        <img
          src={background.image}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          style={{ opacity: background.alpha, filter: background.filter }}
        />
      )}
      {image ? (
        <img src={image} alt="" className="relative h-full w-full object-contain" />
      ) : (
        '–'
      )}
      {shielded && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 border border-swu-accent/80"
        />
      )}
      <AnomalyMarkers anomalies={anomalies} />
      {signatureCount > 0 && (
        <span className="absolute inset-0 z-20 grid place-items-center font-bold text-white drop-shadow-[0_1px_1px_black]">
          {signatureCount}
        </span>
      )}
    </div>
  );
}

function PopulationValue({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) {
  return (
    <div>
      <div className="text-[10px] text-swu-muted">{label}</div>
      <div className="font-mono text-swu-primary">{value}</div>
    </div>
  );
}

function range(start: number, end: number) {
  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}
