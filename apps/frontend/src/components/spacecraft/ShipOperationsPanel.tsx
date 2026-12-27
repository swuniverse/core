import { useEffect, useState } from 'react';
import {
  SPACECRAFT_CREW_POSITION_LABELS,
  type SpacecraftCrewManagementDto,
  type SpacecraftCrewPosition,
  type SpacecraftDetailDto,
  type SpacecraftEnergyFlowDto,
} from '@swuniverse/shared';
import { api } from '../../services/api';
import { SYSTEM_ASSETS } from './ShipControlCenter';
import { SHIP_SYSTEM_PRESENTATION } from './ship-system-presentation';
import { useToastSetter } from '../Toast';
import { CrewAssignmentManagement } from './CrewAssignmentManagement';
import { useLiveEffect } from '../../hooks/use-live-effect';
import { t } from '../../lib/i18n';

interface Props {
  shipId: number;
  showDetails: boolean;
  onCloseDetails: () => void;
  showEnergy: boolean;
  onCloseEnergy: () => void;
}

export function ShipOperationsPanel({
  shipId,
  showDetails,
  onCloseDetails,
  showEnergy,
  onCloseEnergy,
}: Props) {
  const [details, setDetails] = useState<SpacecraftDetailDto | null>(null);
  const [flow, setFlow] = useState<SpacecraftEnergyFlowDto | null>(null);
  const [crew, setCrew] = useState<SpacecraftCrewManagementDto | null>(null);
  const [showCrew, setShowCrew] = useState(false);
  const setError = useToastSetter('error');

  useEffect(() => {
    setDetails(null);
    setFlow(null);
    setCrew(null);
    setShowCrew(false);
  }, [shipId]);

  useEffect(() => {
    if (!showDetails) setDetails(null);
  }, [showDetails]);

  useLiveEffect((background) => {
    if (!showDetails || (details && !background)) return;
    api
      .get<SpacecraftDetailDto>(`/spacecraft/${shipId}/details`)
      .then(setDetails)
      .catch((err: unknown) =>
        setError(
          err instanceof Error
            ? err.message
            : t('Details konnten nicht geladen werden'),
        ),
      );
  }, [details, shipId, showDetails, setError]);

  useLiveEffect((background) => {
    if (!showEnergy || (flow && !background)) return;
    api
      .get<SpacecraftEnergyFlowDto>(`/spacecraft/${shipId}/energy-flow`)
      .then(setFlow)
      .catch((err: unknown) =>
        setError(
          err instanceof Error
            ? err.message
            : t('Energiefluss konnte nicht geladen werden'),
        ),
      );
  }, [flow, shipId, showEnergy, setError]);

  const loadCrew = async () => {
    try {
      setCrew(await api.get<SpacecraftCrewManagementDto>(`/spacecraft/${shipId}/crew`));
      setShowCrew(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('Crew konnte nicht geladen werden'),
      );
    }
  };

  return (
    <>
      {showDetails && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('Schiffsinformationen')}
          className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onCloseDetails();
          }}
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded border border-swu-border bg-swu-bg p-4 shadow-xl">
            <div className="flex justify-between gap-2">
              <h3 className="text-sm font-bold text-swu-primary">
                {t('Schiffsinformationen')}
              </h3>
              <button
                type="button"
                onClick={onCloseDetails}
                aria-label={t('Dialog schließen')}
                className="text-xs text-swu-muted"
              >
                {t('Schließen')}
              </button>
            </div>
            {details && (
              <div className="mt-2 grid gap-4 text-xs md:grid-cols-2">
                <InfoSection
                  title={t('Zustand')}
                  rows={[
                    [t('Hülle'), `${details.hull}/${details.hullMax}`],
                    [t('Schilde'), `${details.shields}/${details.shieldsMax}`],
                    [t('Energie'), `${details.energy}/${details.energyMax}`],
                    [t('Batterie'), `${details.battery}/${details.batteryMax}`],
                  ]}
                />
                <section>
                  <InfoSection
                    title={t('Crew')}
                    rows={[
                      [t('Besatzung'), `${details.crew} / ${details.crewMax || 'kA'}`],
                      [t('Minimal-Crew'), `${details.crewRequired ?? 0}`],
                      ...(details.crewRoster ?? [])
                        .filter((member) => !member.guest)
                        .map((member) => [member.name, `${crewPositionLabel(member.position)} · ${member.rankLabel ?? member.rank}`]),
                    ]}
                  />
                  {details.crewRoster?.some((member) => member.guest) && (
                    <InfoSection
                      title={t('Gast-Crew')}
                      rows={details.crewRoster
                        .filter((member) => member.guest)
                        .map((member) => [member.name, `${crewPositionLabel(member.position)} · ${member.rankLabel ?? member.rank}`])}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => void loadCrew()}
                    className="mt-2 border border-swu-border px-2 py-1 text-swu-primary"
                  >
                    {t('Crewposten verwalten')}
                  </button>
                </section>
                <InfoSection
                  title={t('Informationen')}
                  rows={[
                    [
                      t('Reaktorleistung'),
                      `${details.effectiveStats?.reactorOutput ?? details.reactorOutput}`,
                    ],
                    [
                      t('Sensorreichweite'),
                      `${details.effectiveStats?.sensorRange ?? '—'}`,
                    ],
                    [
                      t('Frachtkapazität'),
                      `${details.effectiveStats?.cargoMax ?? details.cargoMax ?? 0}`,
                    ],
                  ]}
                />
                <section>
                  <h4 className="font-bold text-swu-primary">{t('Systemstatus')}</h4>
                  <ul>
                    {Object.entries(details.runtimeSystems).map(
                      ([key, value]) => {
                        const system = SHIP_SYSTEM_PRESENTATION.get(
                          key as never,
                        );
                        return (
                          <li key={key} className="flex items-center gap-1">
                            <img
                              src={`/assets/system/${SYSTEM_ASSETS[key] ?? '1.png'}`}
                              alt=""
                              className="size-4 border border-emerald-400 object-contain"
                            />
                            {system?.label ?? key}: {value?.integrity ?? 0}%
                          </li>
                        );
                      },
                    )}
                  </ul>
                </section>
              </div>
            )}
          </div>
        </div>
      )}

      {showCrew && crew && (
        <CrewAssignmentManagement
          shipId={shipId}
          crew={crew}
          onChange={(next) => {
            setCrew(next);
            setDetails(null);
          }}
          onClose={() => setShowCrew(false)}
        />
      )}

      {showEnergy && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('Energieverbrauch')}
          className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onCloseEnergy();
          }}
        >
          <section className="w-full max-w-sm border border-swu-border bg-swu-bg shadow-xl">
            <header className="flex items-center justify-between border-b border-swu-border px-3 py-2">
              <h3 className="text-sm font-bold text-swu-primary">
                {t('Energieverbrauch')}
              </h3>
              <button
                type="button"
                onClick={onCloseEnergy}
                aria-label={t('Dialog schließen')}
                className="text-swu-muted"
              >
                {t('Schließen')}
              </button>
            </header>
            {flow && (
              <div className="p-3 text-xs">
                <InfoSection
                  title={t('Energie')}
                  rows={[
                    [t('Energie'), `${flow.energy.current}/${flow.energy.max}`],
                    [t('Reaktor'), `${flow.reactorOutput}`],
                    [t('Produktion'), `${flow.epsProduction}`],
                    [t('Verbrauch'), `${flow.totalSystemConsumption}`],
                    [t('Netto'), `${flow.netEps}`],
                  ]}
                />
                <h4 className="mt-3 font-bold text-swu-primary">
                  {t('Systemverbrauch')}
                </h4>
                <ul>
                  {flow.systems.map((row) => (
                    <li key={row.systemKey} className="flex justify-between">
                      <span>{row.label}</span>
                      <span>{t('{{epsPerTick}} Energie', { epsPerTick: row.epsPerTick })}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>
      )}
    </>
  );
}

function crewPositionLabel(position: string) {
  return t(SPACECRAFT_CREW_POSITION_LABELS[position as SpacecraftCrewPosition] ?? position);
}

function InfoSection({ title, rows }: { title: string; rows: string[][] }) {
  return (
    <section>
      <h4 className="font-bold text-swu-primary">{title}</h4>
      <dl>
        {rows.map(([label, value]) => (
          <div key={`${label}-${value}`} className="flex justify-between gap-3">
            <dt className="text-swu-muted">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
