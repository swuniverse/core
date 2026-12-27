import type { ReactNode } from 'react';
import type { ColonyBuildingPreviewDto } from '@swuniverse/shared';
import {
  buildingImage,
  buttonImage,
  COLONY_WORKERS_ICON,
  colonyFieldTileImage,
  commodityImage,
} from '../../../lib/assets';
import type {
  BuildingDef,
  ColonyField,
  ColonyStorageItem,
  CommodityDef,
} from '../types';
import {
  formatBuildTime,
  formatSignedAmount,
  getEffectiveBuildingForField,
  maxAffordable,
} from '../utils';
import { buildingArtContextForField } from '../../../lib/terrain-building-art';
import { FIELD_TYPE_NAMES, TILE_TYPE_NAMES } from '../constants';
import { FloatingPanel, type FloatingPanelPosition } from './FloatingPanel';
import { t } from '../../../lib/i18n';

const getCommodityLabel = (
  commodityMap: Record<number, CommodityDef>,
  id: number,
) => commodityMap[id]?.name || commodityMap[id]?.nameShort || t('Ware #{{id}}', { id });

export function BuildInspector({
  selectedBuilding,
  hoveredBuildField,
  buildingMap,
  commodityMap,
  storage,
  energy,
  deactivateAfterBuild,
  onDeactivateAfterBuildChange,
  onClearSelection,
  preview = null,
  previewStatus = 'loading',
  suitableFields = [],
  initialPosition,
  timeState,
}: {
  selectedBuilding: BuildingDef | null;
  hoveredBuildField: ColonyField | null;
  buildingMap: Record<number, BuildingDef>;
  commodityMap: Record<number, CommodityDef>;
  storage: ColonyStorageItem[];
  energy: number;
  deactivateAfterBuild: boolean;
  onDeactivateAfterBuildChange: (value: boolean) => void;
  onClearSelection: () => void;
  preview?: ColonyBuildingPreviewDto | null;
  previewStatus?: 'loading' | 'ready' | 'error';
  suitableFields?: ColonyField[];
  initialPosition?: FloatingPanelPosition;
  timeState?: 'day' | 'night';
}) {
  if (!selectedBuilding) return null;
  const detail = hoveredBuildField
    ? getEffectiveBuildingForField(
        selectedBuilding,
        hoveredBuildField,
        buildingMap,
      )
    : selectedBuilding;
  const replaced = hoveredBuildField?.buildingId
    ? buildingMap[hoveredBuildField.buildingId]
    : null;
  const affordable = maxAffordable(detail, storage, energy);
  const terrains = new Map<string, ColonyField>();
  for (const field of suitableFields) {
    const tile = field.terrainTileId ?? field.fieldType;
    const name =
      TILE_TYPE_NAMES[tile] ||
      FIELD_TYPE_NAMES[field.fieldType] ||
      String(tile);
    const existing = terrains.get(name);
    if (!existing || (existing.hasDome && !field.hasDome)) {
      terrains.set(name, field);
    }
  }
  const costs = (detail.resourceCosts ?? []).filter((cost) => cost.amount > 0);
  const production = detail.production;
  const storageBonus = detail.lager || detail.bonuses.storage;
  const hasEffects = !!(
    detail.bevUse ||
    detail.bevPro ||
    detail.bonuses.energy ||
    storageBonus
  );

  return (
    <FloatingPanel
      title={detail.name}
      summary={t('Bauzeit {{value}}', { value: formatBuildTime(detail.costs.buildTime || 0) })}
      initialPosition={initialPosition}
      onClose={onClearSelection}
    >
      <div className="space-y-3 text-xs">
        <div className="flex items-center gap-3">
          <img
            src={buildingImage(
              detail.id,
              timeState,
              hoveredBuildField
                ? buildingArtContextForField(hoveredBuildField)
                : undefined,
            )}
            alt=""
            className="h-16 w-16 shrink-0 object-contain"
          />
          <div className="min-w-0 space-y-1">
            <div className="text-swu-primary">
              {t('Baubar')}{' '}
              <span className="font-mono font-bold text-swu-accent">
                {affordable === Infinity ? '∞' : affordable}×
              </span>
            </div>
            <p className="text-swu-muted">
              {hoveredBuildField
                ? t('Vorschau für Feld {{fieldIndex}}', { fieldIndex: hoveredBuildField.fieldIndex })
                : t('Markiertes Feld zum Bauen anklicken.')}
            </p>
            {detail.id !== selectedBuilding.id && (
              <p className="text-yellow-400">
                {t('Bonusfeld-Version von {{name}}', { name: selectedBuilding.name })}
              </p>
            )}
            {replaced && (
              <p className="text-orange-400">{t('Ersetzt: {{name}}', { name: replaced.name })}</p>
            )}
          </div>
        </div>

        <section
          aria-label={t('Geeignete Bauflächen')}
          className="border-t border-swu-border/40 pt-2"
        >
          <h3 className="mb-1.5 font-bold text-swu-muted">
            {t('Bauflächen dieser Kolonie')}
          </h3>
          {terrains.size ? (
            <div className="flex flex-wrap gap-2">
              {[...terrains].map(([name, field]) => {
                const tile = field.terrainTileId ?? field.fieldType;
                const label = `${name}${field.hasDome ? ` ${t('mit Kuppel')}` : ''}`;
                return (
                  <span
                    key={name}
                    title={label}
                    aria-label={label}
                    className="flex items-center gap-1 text-swu-primary"
                  >
                    <img
                      src={colonyFieldTileImage(tile, timeState)}
                      alt={label}
                      className="h-6 w-6 rounded-sm object-cover"
                    />
                  </span>
                );
              })}
            </div>
          ) : (
            <p className="text-swu-muted">{t('Keine geeigneten Felder vorhanden.')}</p>
          )}
        </section>

        <div className="grid grid-cols-2 gap-3 border-t border-swu-border/40 pt-2">
          <section aria-label={t('Baukosten')} className="min-w-0 space-y-1">
            <h3 className="mb-1.5 font-bold text-swu-muted">{t('Baukosten')}</h3>
            <p className="text-[10px] text-swu-muted">{t('Vorhanden / benötigt')}</p>
            {(detail.epsCost ?? 0) > 0 && (
              <CostRow
                label={t('Energie')}
                icon={commodityImage(0)}
                amount={detail.epsCost ?? 0}
                available={energy}
              />
            )}
            {costs.map((cost) => (
              <CostRow
                key={cost.commodityId}
                label={getCommodityLabel(commodityMap, cost.commodityId)}
                icon={commodityImage(cost.commodityId)}
                amount={cost.amount}
                available={
                  storage.find((item) => item.commodityId === cost.commodityId)
                    ?.amount ?? 0
                }
              />
            ))}
            {!costs.length && !detail.epsCost && (
              <p className="text-swu-muted">{t('Keine Baukosten')}</p>
            )}
          </section>
          <div className="min-w-0 space-y-3">
            <section aria-label={t('Produktion')} className="space-y-1">
              <h3 className="mb-1.5 font-bold text-swu-muted">{t('Produktion')}</h3>
              {!!detail.epsProc && (
                <MetricRow
                  label={t('Energie')}
                  icon={commodityImage(0)}
                  value={<SignedValue amount={detail.epsProc} />}
                />
              )}
              {production.map((item) => (
                <MetricRow
                  key={item.commodityId}
                  label={getCommodityLabel(commodityMap, item.commodityId)}
                  icon={commodityImage(item.commodityId)}
                  value={<SignedValue amount={item.amount} />}
                />
              ))}
              {!production.length && !detail.epsProc && (
                <p className="text-swu-muted">{t('Keine Produktion')}</p>
              )}
            </section>
            {hasEffects && (
              <section aria-label={t('Auswirkungen')} className="space-y-1">
                <h3 className="mb-1.5 font-bold text-swu-muted">
                  {t('Auswirkungen')}
                </h3>
                {!!detail.bevUse && (
                  <MetricRow
                    label={t('Arbeiter')}
                    icon={COLONY_WORKERS_ICON}
                    value={<SignedValue amount={-detail.bevUse} />}
                  />
                )}
                {!!detail.bevPro && (
                  <MetricRow
                    label={t('Wohnraum')}
                    icon={commodityImage(1101)}
                    value={<SignedValue amount={detail.bevPro} />}
                  />
                )}
                {!!detail.bonuses.energy && (
                  <MetricRow
                    label={t('Energiespeicher')}
                    icon={buttonImage('eps')}
                    value={<SignedValue amount={detail.bonuses.energy} />}
                  />
                )}
                {!!storageBonus && (
                  <MetricRow
                    label={t('Lagerraum')}
                    icon={buttonImage('lager')}
                    value={<SignedValue amount={storageBonus} />}
                  />
                )}
              </section>
            )}
          </div>
        </div>

        <section
          aria-label={t('Vorschau Koloniebilanz')}
          className="space-y-1 border-t border-swu-border/40 pt-2"
        >
          <h3 className="mb-1.5 font-bold text-swu-muted">
            {t('Vorschau Koloniebilanz')}
          </h3>
          {preview &&
            ![
              preview.energy,
              preview.housing,
              preview.workers,
              preview.storage,
              ...preview.commodities,
            ].some((change) => change && change.current !== change.preview) && (
              <p className="text-swu-muted">
                {t('Keine Änderung der Koloniebilanz.')}
              </p>
            )}
          {preview ? (
            <>
              <BalanceRow
                label={t('Energie')}
                icon={commodityImage(0)}
                change={preview.energy}
                signed
              />
              <BalanceRow
                label={t('Wohnraum')}
                icon={commodityImage(1101)}
                change={preview.housing}
              />
              <BalanceRow
                label={t('Arbeiter')}
                icon={COLONY_WORKERS_ICON}
                change={preview.workers}
              />
              {preview.storage && (
                <BalanceRow
                  label={t('Lagerraum')}
                  icon={buttonImage('lager')}
                  change={preview.storage}
                />
              )}
              {preview.commodities.map((item) => (
                <BalanceRow
                  key={item.commodityId}
                  label={item.name}
                  icon={commodityImage(item.commodityId)}
                  change={item}
                  signed
                />
              ))}
            </>
          ) : (
            <p
              role="status"
              className={
                previewStatus === 'error' ? 'text-red-400' : 'text-swu-muted'
              }
            >
              {previewStatus === 'error'
                ? t('Vorschau konnte nicht geladen werden.')
                : t('Vorschau wird geladen…')}
            </p>
          )}
        </section>

        {preview && (preview.limits.colony || preview.limits.account) && (
          <section
            aria-label={t('Limits')}
            className="space-y-1 border-t border-swu-border/40 pt-2"
          >
            <h3 className="mb-1.5 font-bold text-swu-muted">{t('Limits')}</h3>
            {preview.limits.colony && (
              <LimitRow label={t('Kolonie')} limit={preview.limits.colony} />
            )}
            {preview.limits.account && (
              <LimitRow label={t('Account')} limit={preview.limits.account} />
            )}
          </section>
        )}
        <label className="flex cursor-pointer items-center gap-2 border-t border-swu-border/40 pt-2 text-swu-primary">
          <input
            type="checkbox"
            aria-label={t('Nach Fertigstellung deaktivieren')}
            checked={deactivateAfterBuild}
            onChange={(event) =>
              onDeactivateAfterBuildChange(event.target.checked)
            }
            className="h-4 w-4 accent-swu-accent"
          />
          {t('Nach Fertigstellung deaktivieren')}
        </label>
      </div>
    </FloatingPanel>
  );
}

function MetricRow({
  label,
  icon,
  value,
}: {
  label: string;
  icon?: string;
  value: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-2">
      <span className="flex min-w-0 items-center gap-1 text-swu-muted">
        {icon && (
          <img src={icon} alt="" className="h-4 w-4 shrink-0 object-contain" />
        )}
        <span className="break-words">{label}</span>
      </span>
      <span className="shrink-0 whitespace-nowrap font-mono tabular-nums text-swu-primary">
        {value}
      </span>
    </div>
  );
}

function SignedValue({ amount }: { amount: number }) {
  return (
    <span
      className={
        amount < 0 ? 'text-red-400' : amount > 0 ? 'text-green-400' : undefined
      }
    >
      {formatSignedAmount(amount)}
    </span>
  );
}

function CostRow({
  label,
  icon,
  amount,
  available,
}: {
  label: string;
  icon?: string;
  amount: number;
  available: number;
}) {
  return (
    <MetricRow
      label={label}
      icon={icon}
      value={
        <span
          className={available < amount ? 'text-red-400' : undefined}
          title={
            available < amount ? t('Es fehlen {{amount}}', { amount: amount - available }) : undefined
          }
        >
          {available} / {amount}
        </span>
      }
    />
  );
}

function LimitRow({
  label,
  limit,
}: {
  label: string;
  limit: { current: number; max: number };
}) {
  return (
    <MetricRow
      label={label}
      value={
        <span
          className={limit.current >= limit.max ? 'text-red-400' : undefined}
        >
          {limit.current}/{limit.max}
        </span>
      }
    />
  );
}

function BalanceRow({
  label,
  icon,
  change,
  signed = false,
}: {
  label: string;
  icon?: string;
  change: { current: number; preview: number };
  signed?: boolean;
}) {
  const delta = change.preview - change.current;
  if (delta === 0) return null;
  return (
    <MetricRow
      label={label}
      icon={icon}
      value={
        <span
          title={t('Bisher {{value}}', { value: signed ? formatSignedAmount(change.current) : change.current })}
        >
          {signed ? <SignedValue amount={change.preview} /> : change.preview}
          {' ('}
          <SignedValue amount={delta} />
          {')'}
        </span>
      }
    />
  );
}
