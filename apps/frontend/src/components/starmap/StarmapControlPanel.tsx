import { useFrontAccess } from './FrontAccess';
import { FrontDetails } from './CivilWarOverlay';
import type { CivilWarFrontDto } from '@swuniverse/shared';
import { Link } from 'react-router-dom';
import type {
  StarmapGalaxyFieldDto,
  StarmapLayerDto,
  StarmapSystemListItemDto,
} from '@swuniverse/shared';
import {
  territoryOwnerTitle,
  tradePostTitle,
} from '../../lib/starmap-field-info';
import { t } from '../../lib/i18n';

export type StarmapOverlayKey =
  | 'front'
  | 'territory'
  | 'impassable'
  | 'fieldEffects'
  | 'sensorCoverage';
export type StarmapOverlays = Record<StarmapOverlayKey, boolean>;

interface StarmapControlPanelProps {
  layer: Pick<StarmapLayerDto, 'width' | 'height' | 'sectorSize'>;
  showGrid: boolean;
  onToggleGrid: (value: boolean) => void;
  showShips: boolean;
  onToggleShips: (value: boolean) => void;
  frontTarget?: CivilWarFrontDto;
  overlays: StarmapOverlays;
  onToggleOverlay: (overlay: StarmapOverlayKey, value: boolean) => void;
  /** Switch for alliance ships; omitted when the viewer has no alliance. */
  allianceShips?: { visible: boolean; onToggle: (value: boolean) => void };
  /** Switch for partner ships; omitted when the viewer has no alliance. */
  partnerShips?: { visible: boolean; onToggle: (value: boolean) => void };
  selectedSector: { x: number; y: number } | null;
  onSelectSector: (sector: { x: number; y: number } | null) => void;
  selectedField: StarmapGalaxyFieldDto | null;
  selectedSystem: StarmapSystemListItemDto | null;
  onOpenSystem: () => void;
}

const FACTION_LABELS: Record<string, string> = {
  get REBEL() {
    return t('Rebellen');
  },
  get EMPIRE() {
    return t('Imperium');
  },
  get CONTESTED() {
    return t('Umkämpft');
  },
  get NEUTRAL() {
    return t('Neutral');
  },
  get UNKNOWN() {
    return t('Unbekannt');
  },
};

export function StarmapControlPanel({
  layer,
  showGrid,
  onToggleGrid,
  showShips,
  onToggleShips,
  frontTarget,
  overlays,
  onToggleOverlay,
  allianceShips,
  partnerShips,
  selectedSector,
  onSelectSector,
  selectedField,
  selectedSystem,
  onOpenSystem,
}: StarmapControlPanelProps) {
  const sectorCols = Math.ceil(layer.width / layer.sectorSize);
  const sectorRows = Math.ceil(layer.height / layer.sectorSize);
  const totalSectors = sectorCols * sectorRows;
  const sectorKey = selectedSector
    ? `${selectedSector.x},${selectedSector.y}`
    : '';
  const getSectorInfo = (cx: number, cy: number) => {
    const sx = Math.floor((cx - 1) / layer.sectorSize);
    const sy = Math.floor((cy - 1) / layer.sectorSize);
    return {
      num: sy * sectorCols + sx + 1,
      minCx: sx * layer.sectorSize + 1,
      minCy: sy * layer.sectorSize + 1,
      maxCx: Math.min((sx + 1) * layer.sectorSize, layer.width),
      maxCy: Math.min((sy + 1) * layer.sectorSize, layer.height),
    };
  };

  const unlocked = useFrontAccess();
  return (
    <>
      {selectedField && (
        <div className="rounded-lg border border-swu-border bg-swu-surface p-3 space-y-3">
          {selectedSystem && !selectedSystem.isMapOnly && (
            <button
              onClick={onOpenSystem}
              className="map-enter w-full border border-swu-border rounded px-2 py-2 text-xs text-swu-accent hover:bg-swu-accent/10"
            >
              {t('System öffnen')}
            </button>
          )}
          <div className="space-y-0.5" data-tutorial="map-system-details">
            <p className="text-xs font-bold text-swu-primary">{t('Feld')}</p>

            <p className="text-xs text-swu-muted">
              {t('Feld {{cx}} | {{cy}}', {
                cx: selectedField.cx,
                cy: selectedField.cy,
              })}
            </p>
            <p className="text-xs text-swu-muted">
              {(() => {
                const info = getSectorInfo(selectedField.cx, selectedField.cy);
                return t(
                  'Sektor {{num}} ({{minCx}}|{{minCy}} bis {{maxCx}}|{{maxCy}})',
                  {
                    num: info.num,
                    minCx: info.minCx,
                    minCy: info.minCy,
                    maxCx: info.maxCx,
                    maxCy: info.maxCy,
                  },
                );
              })()}
            </p>
            <p className="text-xs text-swu-muted">
              {selectedField.fieldType.name || t('Weltraum')}
            </p>
            {selectedField.details?.effectTexts.map((text) => (
              <p key={text} className="text-xs text-purple-300">
                {text}
              </p>
            ))}
            {selectedField.details?.isImpassable && (
              <p className="text-xs text-red-400">{t('Unpassierbar')}</p>
            )}
            {selectedField.factionZone &&
              selectedField.factionZone !== 'UNKNOWN' && (
                <p className="text-xs text-swu-muted">
                  {t('Fraktionszone: {{value}}', {
                    value:
                      FACTION_LABELS[selectedField.factionZone] ??
                      selectedField.factionZone,
                  })}
                </p>
              )}
            {selectedField.details?.territoryOwner && (
              <p className="text-xs text-swu-muted">
                {territoryOwnerTitle(selectedField.details.territoryOwner)}
              </p>
            )}
            {selectedField.details?.tradePost && (
              <p className="text-xs text-amber-400">
                {t('Handelsposten:')}{' '}
                <Link
                  to={`/trade?post=${selectedField.details.tradePost.id}`}
                  className="underline hover:text-amber-300"
                >
                  {tradePostTitle(selectedField.details.tradePost)}
                </Link>
              </p>
            )}
            {selectedField.starSystem && (
              <p className="text-xs text-swu-accent">
                {selectedField.starSystem.isMapOnly ? 'POI' : t('System')}:{' '}
                {selectedField.starSystem.name}
              </p>
            )}
            {frontTarget && <FrontDetails target={frontTarget} />}
            {selectedField.details?.region && (
              <>
                <p className="text-xs text-swu-muted">
                  {t('Region: {{name}}', {
                    name: selectedField.details.region.name,
                  })}
                </p>
                {selectedField.details.region.description && (
                  <p className="text-xs italic text-swu-muted">
                    {selectedField.details.region.description}
                  </p>
                )}
              </>
            )}
            {selectedField.details?.databaseSystemId != null && (
              <Link
                to={`/database/systems/${selectedField.details.databaseSystemId}`}
                className="mt-1 block w-full border border-swu-border rounded px-2 py-1 text-center text-xs text-swu-accent hover:bg-swu-accent/10"
              >
                {t('Datenbank')}
              </Link>
            )}
          </div>
        </div>
      )}
      <div
        className="rounded-lg border border-swu-border bg-swu-surface p-3 space-y-3"
        data-tutorial="map-view-controls"
      >
        <h4 className="text-xs font-bold text-swu-muted">{t('Ansicht')}</h4>
        <label className="flex items-center gap-2 text-xs text-swu-muted">
          <input
            type="checkbox"
            checked={showGrid}
            onChange={(event) => onToggleGrid(event.target.checked)}
          />
          {t('Raster')}
        </label>
        <label className="flex items-center gap-2 text-xs text-swu-muted">
          <input
            type="checkbox"
            checked={showShips}
            onChange={(event) => onToggleShips(event.target.checked)}
          />
          {t('Schiffe')}
        </label>
        {(
          [
            ['territory', t('Territorium')],
            ['front', t('Bürgerkrieg')],
            ['impassable', t('Unpassierbar')],
            ['fieldEffects', t('Feldeffekte')],
            ['sensorCoverage', t('Sensorabdeckung')],
          ] as const
        )
          .filter(([overlay]) => overlay !== 'front' || unlocked)
          .map(([overlay, label]) => (
            <label
              data-tutorial={overlay === 'front' ? 'front-toggle' : undefined}
              key={overlay}
              className="flex items-center gap-2 text-xs text-swu-muted"
            >
              <input
                type="checkbox"
                checked={overlays[overlay]}
                onChange={(event) =>
                  onToggleOverlay(overlay, event.target.checked)
                }
              />
              {label}
            </label>
          ))}
        {allianceShips && (
          <label className="flex items-center gap-2 pl-4 text-xs text-swu-muted">
            <input
              type="checkbox"
              checked={allianceShips.visible}
              disabled={!showShips}
              onChange={(event) => allianceShips.onToggle(event.target.checked)}
            />
            {t('Allianzschiffe')}
          </label>
        )}
        {partnerShips && (
          <label className="flex items-center gap-2 pl-4 text-xs text-swu-muted">
            <input
              type="checkbox"
              checked={partnerShips.visible}
              disabled={!showShips}
              onChange={(event) => partnerShips.onToggle(event.target.checked)}
            />
            {t('Partnerschiffe')}
          </label>
        )}
        <div className="flex items-center gap-2">
          <span className="text-xs text-swu-muted">{t('Sektor')}</span>
          <select
            aria-label={t('Sektor')}
            className="flex-1 bg-swu-bg border border-swu-border text-swu-primary text-xs rounded px-1 py-0.5"
            value={sectorKey}
            onChange={(event) => {
              if (!event.target.value) onSelectSector(null);
              else {
                const [x, y] = event.target.value.split(',').map(Number);
                onSelectSector({ x, y });
              }
            }}
          >
            <option value="">—</option>
            {Array.from({ length: totalSectors }, (_, index) => {
              const x = index % sectorCols;
              const y = Math.floor(index / sectorCols);
              return (
                <option key={index} value={`${x},${y}`}>
                  {t('Sektor {{index}}', { index: index + 1 })}
                </option>
              );
            })}
          </select>
        </div>
      </div>
      {!selectedField && (
        <p
          className="px-3 text-xs text-swu-muted"
          data-tutorial="map-system-details"
        >
          {t('Feld anklicken')}
        </p>
      )}
    </>
  );
}
