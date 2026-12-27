import { useState } from 'react';
import { ShipName } from '../ShipName';
import type { SpacecraftTargetScanDto } from '@swuniverse/shared';
import { LogbookEntries } from './LogbookEntries';
import { SYSTEM_ASSETS } from './ShipControlCenter';
import { SHIP_SYSTEM_PRESENTATION } from './ship-system-presentation';
import { t } from '../../lib/i18n';
import { catalogText } from '../../lib/server-text';

const MODULE_ASSETS: Record<string, string> = {
  REACTOR: 'modul_screen_1.png',
  SHIELDS: 'modul_screen_2.png',
  WEAPONS: 'modul_screen_3.png',
  ENERGY_WEAPON: 'modul_screen_3.png',
  TORPEDO_BANK: 'modul_screen_4.png',
  SUBLIGHT_ENGINE: 'modul_screen_5.png',
  WARPDRIVE: 'modul_screen_6.png',
  SENSORS: 'modul_screen_7.png',
  SPECIAL: 'modul_screen_8.png',
};

export function TargetScanDialog({
  result,
  onClose,
}: {
  result: SpacecraftTargetScanDto;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'details' | 'logbook' | 'crew'>('details');
  // STU showshipscan.twig: details only with healthy matrix sensors on an uncloaked scanner.
  const details = result.details;
  const modules = details?.modules ?? [];
  const reactorPercent =
    details && details.reactorFuelMax > 0
      ? percent(details.reactorFuel, details.reactorFuelMax)
      : null;
  const alertAsset =
    details?.alertState === 'GREEN'
      ? 'alert1_1.png'
      : details?.alertState === 'YELLOW'
        ? 'alert2_1.png'
        : 'alert3_1.png';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('Scan')}
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"
    >
      <section className="w-full max-w-lg border border-swu-border bg-swu-bg text-xs shadow-xl">
        <header className="flex items-center justify-between border-b border-swu-border px-3 py-2">
          <h3 className="font-bold text-swu-primary">{t('Scan')}</h3>
          <button type="button" onClick={onClose} aria-label={t('Scan schließen')}>
            {t('Schließen')}
          </button>
        </header>
        <div
          role="tablist"
          aria-label={t('Scanbereiche')}
          className="flex gap-1 border-b border-swu-border px-3 py-1"
        >
          {(['details', 'logbook', 'crew'] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              onClick={() => setTab(value)}
              className={`border border-swu-border px-2 py-0.5 ${tab === value ? 'text-swu-primary' : 'text-swu-muted'}`}
            >
              {value === 'details'
                ? t('Details')
                : value === 'logbook'
                  ? t('Logbuch')
                  : t('Crew')}
            </button>
          ))}
          {result.logbook.length > 0 && (
            <span className="ml-auto inline-flex items-center gap-1 text-swu-muted">
              <img src="/assets/buttons/log.png" alt="" className="size-4" />
              {t('Logbuch verfügbar')}
            </span>
          )}
        </div>
        {tab === 'logbook' && (
          <div className="max-h-96 overflow-auto p-2">
            <LogbookEntries entries={result.logbook} />
          </div>
        )}
        {tab === 'crew' && (
          <div className="max-h-96 space-y-2 overflow-auto p-2">
            {result.crewPositions.map((position) => (
              <section key={position.slot} className="border border-swu-border">
                <h5 className="border-b border-swu-border px-2 py-1 font-bold text-swu-primary">
                  {position.slot} · {position.crew.length}
                  {position.target != null && `/${position.target}`}
                </h5>
                {position.crew.length === 0 ? (
                  <p className="px-2 py-1 text-swu-muted">{t('Keine Crew')}</p>
                ) : (
                  <ul>
                    {position.crew.map((member) => (
                      <li key={member.id} className="px-2 py-0.5">
                        {member.rankLabel} {member.name}
                        {member.speciesLabel && <span className="text-swu-muted"> · {member.speciesLabel}</span>}
                        {member.ownerName && (
                          <span className="text-swu-muted">
                            {' '}
                            ({member.ownerName})
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
        )}
        {tab === 'details' && (
          <>
            <h4 className="border-b border-swu-border px-3 py-1 text-center font-bold text-swu-primary">
              {t('Details ·')}{' '}<ShipName name={result.name} />
            </h4>
            <div className="p-2">
              {result.discovery?.discovered && (
                <p className="mb-2 border border-emerald-400/50 bg-emerald-400/10 p-2 text-emerald-200">
                  {t('Neuer Datenbankeintrag: {{name}} (+{{prestigeAwarded}} Ansehen)', { name: result.discovery.name, prestigeAwarded: result.discovery.prestigeAwarded })}
                </p>
              )}
              {details && (
                <div className="grid grid-cols-[1fr_1fr] border border-swu-border">
                  <ScanRow label={t('Lebenszeichen')} value={details.crew} />
                  <ScanRow
                    label={t('Alarmstufe')}
                    value={
                      <img
                        src={`/assets/buttons/${alertAsset}`}
                        alt={t('Alarmstufe {{alertState}}', { alertState: details.alertState })}
                        className="size-5"
                      />
                    }
                  />
                  <ScanRow label={t('Schilde')} value={`${percent(details.shields, details.shieldsMax)}%`} />
                  <ScanRow label={t('Energie')} value={details.energy ?? 0} />
                  <ScanRow label={t('Ersatzbatterie')} value={details.battery ?? 0} />
                  {reactorPercent != null && (
                    <ScanRow label={t('Reaktor')} value={`${reactorPercent}%`} />
                  )}
                  {details.tractoredBy && (
                    <span className="col-span-2 border-b border-swu-border p-1">
                      {t('Das Schiff ist im Traktorstrahl von der')}{' '}<ShipName name={details.tractoredBy} />
                    </span>
                  )}
                </div>
              )}
              {modules.length > 0 && (
                <div className="mt-3 grid grid-cols-[1fr_2fr] border border-swu-border">
                  <span className="border-r border-swu-border p-1 font-bold text-swu-muted">
                    {t('Verbaute Module')}
                  </span>
                  <div className="flex flex-wrap gap-1 p-1">
                    {modules.map((module, index) => (
                      <img
                        key={`${module.moduleType}-${index}`}
                        src={`/assets/buttons/${MODULE_ASSETS[module.category] ?? 'modul_screen_1.png'}`}
                        alt={catalogText(module.moduleType)}
                        title={`${catalogText(module.moduleType)} · ${module.integrity}%`}
                        className={`size-6 border object-contain ${module.integrity >= 75 ? 'border-emerald-400' : module.integrity >= 40 ? 'border-amber-400' : 'border-red-400'} ${module.isActive ? '' : 'opacity-40'}`}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
            <h4 className="border-y border-swu-border px-3 py-1 text-center font-bold text-swu-primary">
              {t('Systemzustand')}
            </h4>
            <div className="flex flex-wrap gap-x-2 gap-y-1 p-2">
              {Object.entries(result.runtimeSystems).map(([key, state]) => {
                const system = SHIP_SYSTEM_PRESENTATION.get(key as never);
                return (
                  <span
                    key={key}
                    className="inline-flex items-center gap-1"
                    title={system?.label ?? key}
                  >
                    <img
                      src={`/assets/system/${SYSTEM_ASSETS[key] ?? '1.png'}`}
                      alt={system?.label ?? key}
                      className={`size-6 border object-contain ${state.integrity >= 75 ? 'border-emerald-400' : state.integrity >= 40 ? 'border-amber-400' : 'border-red-400'} ${state.active ? '' : 'opacity-40'}`}
                    />
                    <span className="font-mono">{state.integrity}%</span>
                  </span>
                );
              })}
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function ScanRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <>
      <span className="border-b border-r border-swu-border p-1 text-swu-muted">
        {label}
      </span>
      <span className="flex items-center border-b border-swu-border p-1 font-mono text-swu-primary">
        {value}
      </span>
    </>
  );
}

function percent(value: number, max: number): number {
  return max > 0 ? Math.round((value / max) * 100) : 0;
}
