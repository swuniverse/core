import { isBonusTerrainTile, terrainName } from '../utils';
import {
  buildingImage,
  colonyDomeImage,
  colonyFieldTileImage,
} from '../../../lib/assets';
import type { ColonyField, TerrainBaseTypes } from '../types';
import {
  BONUS_MARKER_FRAME_CLASS,
  BONUS_MARKER_META,
  BonusMarkerBadge,
  bonusMarkerDescription,
} from '../../../lib/bonus-markers';
import {
  FIELD_TYPE_COLORS,
} from '../constants';
import { classifyBuildingArtEnvironment } from '../../../lib/building-art-environment';
import { buildingArtContextForField } from '../../../lib/terrain-building-art';
import { t } from '../../../lib/i18n';

// STU `cfc`: gelb-schwarzes Absperrband um Baustellen.
const CONSTRUCTION_FRAME_CLASS =
  'border-[3px] [border-image:repeating-linear-gradient(45deg,#facc15_0_5px,#111_5px_10px)_3]';

// Terraforming gets the same band in cyan, so it reads differently from a construction site.
const TERRAFORMING_FRAME_CLASS =
  'border-[3px] [border-image:repeating-linear-gradient(45deg,#22d3ee_0_5px,#0b2530_5px_10px)_3]';

// ─── FieldCell ───────────────────────────────────────────────

export function FieldCell({
  field,
  terrainBaseTypes,
  readOnly = false,
  buildingName,
  buildingId,
  isSelected,
  isHighlighted,
  isReplacement,
  isBuildMode,
  isFieldActive,
  previewBuildingId,
  buildPreviewTitle,
  timeState,
  onMouseEnter,
  onMouseLeave,
  onClick,
}: {
  field: ColonyField;
  terrainBaseTypes?: TerrainBaseTypes;
  readOnly?: boolean;
  buildingName?: string;
  buildingId?: number;
  isSelected: boolean;
  isHighlighted: boolean;
  isReplacement: boolean;
  isBuildMode: boolean;
  isFieldActive: boolean;
  previewBuildingId?: number;
  buildPreviewTitle?: string;
  /** Nur SWU-Kolonien: Tag (t) oder Nacht (n) Kachel. */
  timeState?: 'day' | 'night';
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  onClick: () => void;
}) {
  const terrainTileId = field.terrainTileId ?? field.fieldType;
  const artContext = buildingArtContextForField(field);
  const environment = classifyBuildingArtEnvironment(artContext);
  const hasGroundShadow = environment === 'default';
  const inactive = buildingId && !field.isBuilding && !isFieldActive;
  const underConstruction = !!buildingId && !!field.isBuilding;
  const progress = field.buildProgressPercent;
  const terraformProgress = field.terraformingProgressPercent;
  const terraformLabel = field.terraformingId
    ? ` (Terraforming${terraformProgress != null ? `, ${terraformProgress} %` : ''})`
    : '';
  const isBonus = isBonusTerrainTile(field, terrainBaseTypes);
  const bonusUsed = isBonus && !!buildingId && !field.isBuilding;
  const marker = field.bonusMarker
    ? BONUS_MARKER_META[field.bonusMarker]
    : undefined;
  const damaged =
    !!buildingId &&
    !field.isBuilding &&
    field.maxIntegrity != null &&
    field.maxIntegrity > 0 &&
    (field.integrity ?? field.maxIntegrity) < field.maxIntegrity;

  // Untergrund vor Forschung "Untergrund-Wissen" verborgen: Backend schickt
  // keine echten Felddaten, hier gibt es nichts darzustellen.
  if (field.locked && !field.adminPreview) {
    return (
      <button
        disabled={readOnly}
        onClick={onClick}
        aria-label={t('Feld {{fieldIndex}}: verborgen', { fieldIndex: field.fieldIndex })}
        className={`relative w-full aspect-square overflow-hidden text-xs flex items-center justify-center border border-gray-500 bg-swu-bg/90
          ${isSelected ? 'ring-2 ring-swu-accent z-10' : ''}`}
        title={t('Erfordert Forschung: Untergrund-Wissen ({{fieldIndex}})', { fieldIndex: field.fieldIndex })}
      >
        <span className="text-swu-muted text-sm opacity-60">🔒</span>
      </button>
    );
  }

  return (
    <button
      disabled={readOnly}
      data-tutorial="colony-field"
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      aria-label={t('Feld {{fieldIndex}}{{value}}{{value2}}{{terraformLabel}}{{value3}}{{value4}}{{value5}}', { fieldIndex: field.fieldIndex, value: buildingName ? ': ' + buildingName : '', value2: underConstruction ? ` ${t('(im Bau{{value}})', { value: progress != null ? `, ${progress} %` : '' })}` : '', terraformLabel, value3: inactive ? ` ${t('(deaktiviert)')}` : '', value4: damaged ? ` ${t('(beschädigt)')}` : '', value5: field.locked ? ` ${t('(Admin-Vorschau, unerforscht)')}` : '' })}
      className={`relative w-full aspect-square overflow-hidden text-xs flex items-center justify-center border border-gray-500
        ${isSelected ? 'ring-2 ring-swu-accent z-10' : ''}
        ${isHighlighted ? `ring-2 ${isReplacement ? 'ring-orange-400/80' : 'ring-swu-accent/60'} animate-pulse z-10` : ''}
        ${inactive ? 'border-red-600' : ''}
        ${damaged && !inactive ? 'border-orange-500' : ''}
        ${!isSelected && !isHighlighted && !inactive && !damaged && isBonus && !bonusUsed ? 'border-yellow-400/70' : ''}
        ${!isSelected && !isHighlighted && !inactive && bonusUsed ? 'border-green-400/70' : ''}
        ${FIELD_TYPE_COLORS[field.fieldType] || 'bg-swu-bg'}
        ${marker && !buildingId && !field.isBuilding && field.bonusMarkerActive !== false && !isSelected && !isHighlighted ? BONUS_MARKER_FRAME_CLASS : ''}
        ${underConstruction ? CONSTRUCTION_FRAME_CLASS : ''}
        ${field.isBuilding && progress == null ? 'animate-pulse' : ''}
        ${field.terraformingId ? `${TERRAFORMING_FRAME_CLASS} ${terraformProgress == null ? 'animate-pulse' : ''}` : ''}
        ${isBuildMode && !isHighlighted ? 'opacity-30' : ''}
        ${isHighlighted ? 'cursor-crosshair' : ''}
        ${field.locked ? 'grayscale opacity-60' : ''}`}
      title={[
        `${terrainName(field)}${isBonus ? ' ★' : ''}${buildingName ? ' — ' + buildingName : ''}${underConstruction ? ` ${t('(im Bau{{value}})', { value: progress != null ? `, ${progress} %` : '' })}` : ''}${inactive ? ` ${t('(deaktiviert)')}` : ''}${damaged ? ` ${t('beschädigt {{integrity}}/{{maxIntegrity}}', { integrity: String(field.integrity), maxIntegrity: String(field.maxIntegrity) })}` : ''}${field.terraformingId ? ` ⟳ Terraforming${terraformProgress != null ? ` ${terraformProgress} %` : ''}` : ''}${field.hasDome ? ` ${t('◠ Kuppel')}` : ''}${field.domeFinishesAt && !field.hasDome ? ` ${t('◠ Kuppel im Bau')}` : ''}${field.locked ? ` ${t('— Admin-Vorschau (Spieler: unerforscht)')}` : ''} (${field.fieldIndex})`,
        marker
          ? `${marker.emoji} ${bonusMarkerDescription(marker, field.bonusMarkerActive !== false)}`
          : undefined,
        isBonus
          ? t('★ Bonusfeld: erlaubt eine verbesserte Bonus-Variante des Gebäudes')
          : undefined,
        buildPreviewTitle,
      ]
        .filter(Boolean)
        .join('\n')}
    >
      <img
        key={`${terrainTileId}-${timeState ?? 'static'}`}
        src={colonyFieldTileImage(terrainTileId, timeState)}
        alt=""
        className="h-full w-full object-cover"
        loading="lazy"
        onError={(event) => {
          // Gibt es die Kachel nur in der anderen Variante (z.B. Orbit-Kacheln
          // OO10-OO40 nur als Nacht), dorthin ausweichen - einmalig.
          if (event.currentTarget.dataset.fallback) return;
          event.currentTarget.dataset.fallback = '1';
          event.currentTarget.src = colonyFieldTileImage(
            terrainTileId,
            timeState === 'night' ? 'day' : 'night',
          );
        }}
      />
      {marker && (
        <BonusMarkerBadge
          emoji={marker.emoji}
          inactive={field.bonusMarkerActive === false}
          title={bonusMarkerDescription(
            marker,
            field.bonusMarkerActive !== false,
          )}
        />
      )}
      {field.terraformingId && (
        <>
          {field.terraformingTargetTileId && terraformProgress != null && terraformProgress > 0 && (
            // Like a construction site: the target tile is revealed from the left as terraforming advances.
            <img
              src={colonyFieldTileImage(field.terraformingTargetTileId, timeState)}
              alt=""
              data-testid="terraform-progress-reveal"
              className="absolute inset-0 h-full w-full object-cover"
              style={{ clipPath: `inset(0 ${100 - terraformProgress}% 0 0)` }}
              loading="lazy"
            />
          )}
          <span className="absolute right-0.5 top-0.5 z-20 rounded bg-cyan-400/90 px-1 text-[9px] font-bold leading-3 text-black">
            ⟳
          </span>
        </>
      )}
      {underConstruction && (
        <>
          <img
            src={buildingImage(buildingId, timeState, artContext)}
            alt=""
            data-testid="construction-ghost"
            className="absolute inset-[5%] w-[90%] h-[90%] object-contain grayscale opacity-35"
            loading="lazy"
          />
          {progress != null && progress > 0 && (
            // Wie STU getOverlayWidth: das fertige Bild wird mit dem Fortschritt von links aufgedeckt.
            <img
              src={buildingImage(buildingId, timeState, artContext)}
              alt=""
              data-testid="build-progress-reveal"
              className="absolute inset-[5%] w-[90%] h-[90%] object-contain"
              style={{ clipPath: `inset(0 ${100 - progress}% 0 0)` }}
              loading="lazy"
            />
          )}
        </>
      )}
      {buildingId && !underConstruction && (
        <>
          {hasGroundShadow && (
            <span
              data-testid="building-ground-shadow"
              className={`absolute inset-[8%] rounded-md ${inactive ? '' : 'bg-black/18 shadow-[0_2px_8px_rgba(0,0,0,0.5)]'}`}
            />
          )}
          {damaged && (
            <span className="absolute left-0.5 top-0.5 h-2 w-2 rounded-full bg-orange-400 shadow-[0_0_6px_rgba(251,146,60,0.9)]" />
          )}
          <img
            src={buildingImage(buildingId, timeState, artContext)}
            alt=""
            className={`absolute inset-[5%] w-[90%] h-[90%] object-contain ${inactive || !hasGroundShadow ? '' : 'drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)] drop-shadow-[0_0_8px_rgba(34,211,238,0.25)]'}`}
            style={{
              filter: inactive ? undefined : 'contrast(1.08) saturate(1.08)',
            }}
            loading="lazy"
          />
        </>
      )}
      {field.hasDome && field.terrainTileId && (
        <img
          src={colonyDomeImage(field.terrainTileId)}
          alt=""
          data-testid="field-dome-overlay"
          className="pointer-events-none absolute inset-0 z-[5] h-full w-full object-cover"
          loading="lazy"
        />
      )}
      {field.domeFinishesAt && !field.hasDome && (
        <span
          className="absolute bottom-0.5 left-0.5 z-20 rounded bg-sky-500/90 px-1 text-[8px] font-bold leading-3 text-black"
          title={t('Kuppel im Bau')}
        >
          ◠
        </span>
      )}
      {previewBuildingId != null && (
        <span className="pointer-events-none absolute inset-0 z-10 bg-swu-bg/30">
          <img
            src={buildingImage(previewBuildingId, timeState, artContext)}
            alt=""
            data-testid="field-build-preview"
            className="absolute inset-[5%] h-[90%] w-[90%] object-contain opacity-75"
          />
        </span>
      )}
      {isReplacement && (
        <span className="absolute bottom-0.5 right-0.5 z-20 rounded bg-orange-500/90 px-1 text-[8px] font-bold leading-3 text-black">
          ↻
        </span>
      )}
    </button>
  );
}
