import { useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import type { DatabaseHullDetailDto } from '@swuniverse/shared';
import { PageHeader } from '../components/PageHeader';
import { commodityImage, shipImage } from '../lib/assets';
import { formatNumber } from '../lib/format';
import { api } from '../services/api';
import { useLiveEffect } from '../hooks/use-live-effect';
import { t } from '../lib/i18n';

const MODULE_TYPE_LABELS: Record<string, string> = {
  get HULL() { return t('Hülle'); },
  get SHIELDS() { return t('Schilde'); },
  get COMPUTER() { return t('Computer'); },
  get SUBLIGHT_DRIVE() { return t('Sublichtantrieb'); },
  get SENSORS() { return t('Sensoren'); },
  get HYPERDRIVE() { return t('Hyperantrieb'); },
  get REACTOR() { return t('Reaktor'); },
  get EPS() { return t('Energie'); },
  get ENERGY_WEAPON() { return t('Energiewaffe'); },
  get TORPEDO_BANK() { return t('Torpedobank'); },
  get SPECIAL() { return t('Spezial'); },
};

const KIND = {
  SHIP: { path: 'ship-classes', get catalog() { return t('Schiffsrümpfe'); } },
  STATION: { path: 'station-classes', get catalog() { return t('Stationsrümpfe'); } },
} as const;

function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.round((seconds % 3600) / 60);
  return hours ? `${hours} h ${minutes} min` : `${minutes} min`;
}

/** STU `shiprump.twig`: hull image and value table of a discovered hull. */
export function DatabaseHullDetailPage({ kind }: { kind: DatabaseHullDetailDto['kind'] }) {
  const { key } = useParams<{ key: string }>();
  const [detail, setDetail] = useState<DatabaseHullDetailDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { path, catalog } = KIND[kind];

  useLiveEffect((background) => {
    if (!key) return;
    if (!background) setDetail(null);
    setError(null);
    api
      .get<DatabaseHullDetailDto>(`/database/${path}/${encodeURIComponent(key)}`)
      .then(setDetail)
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : t('Rumpf konnte nicht geladen werden')),
      );
  }, [key, path]);

  const segments = [
    { label: t('Datenbank'), to: '/database' },
    { label: catalog, to: `/database?view=${path}` },
    { label: detail?.name ?? '…' },
  ];
  if (error) {
    return (
      <div className="space-y-3 p-4 sm:p-6">
        <PageHeader segments={segments} />
        <p role="alert" className="text-red-300">{error}</p>
      </div>
    );
  }
  if (!detail) return <p className="p-4 text-swu-muted sm:p-6">{t('Rumpf wird geladen...')}</p>;

  const rows: Array<[string, ReactNode]> = [
    [t('Fraktion'), detail.factionName ?? '—'],
    [t('Kategorie'), `${detail.category} · ${detail.role}`],
    ...(detail.moduleLevel != null ? [[t('Modullevel'), detail.moduleLevel] as [string, ReactNode]] : []),
    [t('Flugkosten'), detail.flightEnergyCost],
    [t('Lagerraum'), formatNumber(detail.cargoCapacity)],
    [t('Hülle'), formatNumber(detail.hull)],
    [t('Schilde'), formatNumber(detail.shield)],
    [t('Torpedokapazität'), detail.torpedoCapacity],
    [t('Sensorreichweite'), detail.sensorRange],
    [t('min. Crew'), detail.crewMin],
    [t('max. Crew'), detail.crewMax],
    [t('Energiekapazität'), formatNumber(detail.epsCapacity)],
    ...(detail.requiredWorkbees != null
      ? [[t('Benötigte Arbeitsdroiden'), detail.requiredWorkbees] as [string, ReactNode]]
      : []),
    [
      t('Baukosten'),
      <div key="costs" className="space-y-0.5">
        {detail.buildEnergyCost != null && <div>{t('Energie {{buildEnergyCost}}', { buildEnergyCost: formatNumber(detail.buildEnergyCost) })}</div>}
        {detail.buildCosts.map((cost) => (
          <div key={cost.commodityId} className="flex items-center gap-1">
            <img src={commodityImage(cost.commodityId)} alt="" className="h-4 w-4" />
            {formatNumber(cost.amount)} {cost.commodityName}
          </div>
        ))}
        {detail.buildEnergyCost == null && detail.buildCosts.length === 0 && '—'}
      </div>,
    ],
    [t('Bauzeit'), detail.buildTimeSeconds ? formatDuration(detail.buildTimeSeconds) : t('sofort')],
  ];

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <PageHeader segments={segments} />
      <div className="max-w-2xl border border-swu-border bg-black/30">
        <h1 className="border-b border-swu-border px-2 py-1 font-bold text-swu-primary">{t('Rumpfdetails')}</h1>
        <div className="flex justify-center border-b border-swu-border p-3">
          <img src={shipImage(detail.id, detail.key)} alt={detail.name} className="max-h-40 object-contain" />
        </div>
        <table className="w-full text-sm">
          <tbody>
            {rows.map(([label, value]) => (
              <tr key={label} className="border-t border-swu-border/60">
                <th scope="row" className="w-48 px-2 py-1 text-left font-normal text-swu-muted">{label}</th>
                <td className="px-2 py-1 text-swu-primary">{value}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {detail.modules.length > 0 && (
          <table className="w-full border-t border-swu-border text-sm">
            <thead>
              <tr className="text-left text-xs text-swu-muted">
                <th className="px-2 py-1">{t('Modul')}</th>
                <th>{t('Level')}</th>
                <th>{t('Pflicht')}</th>
              </tr>
            </thead>
            <tbody>
              {detail.modules.map((module) => (
                <tr key={module.type} className="border-t border-swu-border/60">
                  <td className="px-2 py-1">{MODULE_TYPE_LABELS[module.type] ?? module.type}</td>
                  <td>{module.minLevel === module.maxLevel ? module.minLevel : `${module.minLevel}–${module.maxLevel}`}</td>
                  <td>{module.mandatory ? t('ja') : t('nein')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
