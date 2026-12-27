import { Link } from 'react-router-dom';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { commodityImage } from '../../lib/assets';
import { Tooltip, TooltipTable } from '../Tooltip';
import { formatNumber } from '../../lib/format';
import { api } from '../../services/api';
import { CargoDisposeDialog } from './CargoDisposeDialog';
import { stripShipNameBbCode } from '@swuniverse/shared';
import { useToastSetter } from '../Toast';
import { t } from '../../lib/i18n';

export interface CargoItem {
  id: number;
  commodityId: number;
  amount: number;
  commodityName?: string | null;
}

const cargoRequests = new Map<number, Promise<CargoItem[]>>();

function loadShipCargo(shipId: number) {
  let request = cargoRequests.get(shipId);
  if (!request) {
    request = api.get<CargoItem[]>(`/spacecraft/${shipId}/cargo`);
    cargoRequests.set(shipId, request);
    void request.catch(() => {
      if (cargoRequests.get(shipId) === request) cargoRequests.delete(shipId);
    });
  }
  return request;
}

export function ShipStorageTooltip({
  shipId,
  shipName,
  imageSrc,
  cargoMax,
  to,
}: {
  shipId: number;
  shipName: string;
  imageSrc: string;
  cargoMax: number;
  /** STU fleetInfo: the image links to the ship and opens the storage on hover. */
  to?: string;
}) {
  const [cargoState, setCargoState] = useState<{
    shipId: number;
    items: CargoItem[];
  } | null>(null);
  const [errorState, setErrorState] = useState<{
    shipId: number;
    message: string;
  } | null>(null);
  const loadedShip = useRef<number | null>(null);
  const mounted = useRef(false);
  const activeShip = useRef(shipId);
  activeShip.current = shipId;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const cargo = cargoState?.shipId === shipId ? cargoState.items : null;
  const error = errorState?.shipId === shipId ? errorState.message : null;
  const visibleCargo = (cargo ?? []).filter((item) => item.amount > 0);
  const used = visibleCargo.reduce((sum, item) => sum + item.amount, 0);

  function loadCargo() {
    if (loadedShip.current === shipId) return;
    loadedShip.current = shipId;
    setErrorState(null);
    void loadShipCargo(shipId)
      .then((items) => {
        if (mounted.current && activeShip.current === shipId) {
          setCargoState({ shipId, items });
        }
      })
      .catch((err: unknown) => {
        loadedShip.current = null;
        if (mounted.current && activeShip.current === shipId) {
          setErrorState({
            shipId,
            message:
              err instanceof Error
                ? err.message
                : t('Lagerraum konnte nicht geladen werden'),
          });
        }
      });
  }

  const rows: Array<readonly [ReactNode, ReactNode]> = visibleCargo.map((item) => [
    <span key={item.id} className="inline-flex items-center gap-1">
      <img
        src={commodityImage(item.commodityId)}
        alt=""
        className="size-5 object-contain"
      />
      {item.commodityName ?? t('Ware #{{commodityId}}', { commodityId: item.commodityId })}
    </span>,
    formatNumber(item.amount),
  ]);

  return (
    <Tooltip
      title={t('Lager')}
      onOpen={loadCargo}
      content={
        <div aria-live="polite">
          {cargo === null && !error && <p>{t('Lager wird geladen...')}</p>}
          {error && <p role="alert">{error}</p>}
          {cargo !== null && !error && (
            <>
              {visibleCargo.length > 0 ? (
                <TooltipTable rows={rows} />
              ) : (
                <table className="w-full border-collapse bg-swu-surface text-xs">
                  <tbody>
                    <tr>
                      <td className="border border-swu-border px-1.5 py-1">{t('Lager')}</td>
                      <td className="border border-swu-border px-1.5 py-1 text-right font-mono">{t('Leer')}</td>
                    </tr>
                  </tbody>
                </table>
              )}
              <p className="border-t border-swu-border pt-1 text-right font-mono">
                {t('Lagerraum {{used}}/{{cargoMax}}', { used: formatNumber(used), cargoMax: formatNumber(cargoMax) })}
              </p>
            </>
          )}
        </div>
      }
    >
      {to ? (
        <Link to={to} title={stripShipNameBbCode(shipName)} className="block">
          <img src={imageSrc} alt={stripShipNameBbCode(shipName)} className="h-8 w-auto object-contain" />
        </Link>
      ) : (
        <button
          type="button"
          aria-label={t('Lager von {{shipName}}', { shipName: stripShipNameBbCode(shipName) })}
          className="block cursor-help"
        >
          <img src={imageSrc} alt={stripShipNameBbCode(shipName)} className="h-8 w-auto object-contain" />
        </button>
      )}
    </Tooltip>
  );
}

export function ShipStoragePanel({
  shipId,
  cargoMax,
  refreshKey = 0,
  hyperdriveActive = false,
  onChanged,
}: {
  shipId: number;
  cargoMax: number;
  refreshKey?: number;
  hyperdriveActive?: boolean;
  onChanged?: () => void;
}) {
  const [cargo, setCargo] = useState<CargoItem[]>([]);
  const [disposeOpen, setDisposeOpen] = useState(false);
  const showResult = useToastSetter('info');
  const [error, setError] = useState<string | null>(null);
  const visibleCargo = cargo.filter((item) => item.amount > 0);
  const used = visibleCargo.reduce((sum, item) => sum + item.amount, 0);

  useEffect(() => {
    let active = true;
    setError(null);
    void api
      .get<CargoItem[]>(`/spacecraft/${shipId}/cargo`)
      .then((items) => {
        if (active) setCargo(items);
      })
      .catch(
        (err: unknown) =>
          active &&
          setError(
            err instanceof Error
              ? err.message
              : t('Lagerraum konnte nicht geladen werden'),
          ),
      );
    return () => {
      active = false;
    };
  }, [shipId, refreshKey]);

  return (
    <section
      data-tutorial="ship-storage"
      className="w-full max-w-sm border border-swu-border bg-swu-surface text-xs"
      aria-labelledby="ship-storage-heading"
    >
      <h3
        id="ship-storage-heading"
        className="border-b border-swu-border px-3 py-1 text-center font-bold text-swu-primary"
      >
        <img
          src="/assets/buttons/lager.png"
          alt=""
          className="mr-1 inline size-4 object-contain"
        />
        {t('Lagerraum {{used}}/{{cargoMax}}', { used, cargoMax })}
      </h3>
      <div className="flex flex-wrap gap-x-3 gap-y-1 p-2">
        {visibleCargo.map((item) => {
          const label = `${item.commodityName ?? t('Ware #{{commodityId}}', { commodityId: item.commodityId })}: ${item.amount}`;
          return (
            <div
              key={item.id}
              aria-label={label}
              title={label}
              className="inline-flex items-center gap-1 text-swu-primary"
            >
              <img
                src={commodityImage(item.commodityId)}
                alt=""
                className="size-6 object-contain"
              />
              <span className="font-mono">{item.amount}</span>
            </div>
          );
        })}
        {!error && visibleCargo.length === 0 && (
          <p className="text-swu-muted">{t('Lagerraum leer.')}</p>
        )}
        {error && (
          <p role="alert" className="text-red-300">
            {error}
          </p>
        )}
      </div>
      <div className="border-t border-swu-border p-2">
        <button
          type="button"
          disabled={hyperdriveActive || !visibleCargo.length || !!error}
          onClick={() => setDisposeOpen(true)}
          className="border border-swu-border px-2 py-1 disabled:opacity-40"
        >
          {t('Waren entsorgen')}
        </button>
        {hyperdriveActive && (
          <p className="mt-1 text-swu-muted">
            {t('Entsorgung im Hyperraum nicht möglich.')}
          </p>
        )}
      </div>
      {disposeOpen && !hyperdriveActive && (
        <CargoDisposeDialog
          key={shipId}
          shipId={shipId}
          cargo={cargo}
          onClose={() => setDisposeOpen(false)}
          onComplete={(result) => {
            setCargo(result.cargo);
            showResult(result.messages.join('\n'));
            cargoRequests.delete(shipId);
            onChanged?.();
          }}
        />
      )}
    </section>
  );
}
