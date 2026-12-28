import { useState } from 'react';
import { formatSignedAmount, getEffectiveBuildingForField } from '../utils';
import type { BuildingDef, ColonyField, TerrainBaseTypes } from '../types';
import { FieldCell } from './FieldCell';
import { surfaceTimeState } from '../../../lib/daylight';
import type { SwuColonyEcosystem } from '../useSwuColonyEcosystem';
import { t } from '../../../lib/i18n';

const DEFAULT_COLUMNS = 10;

type ColonyMapProps = {
  readOnly?: boolean;
  showEnergy?: boolean;
  orbitFields: ColonyField[];
  surfaceFields: ColonyField[];
  undergroundFields: ColonyField[];
  selectedField: ColonyField | null;
  highlightedFields: Set<number>;
  replacementFields: Set<number>;
  isBuildMode: boolean;
  selectedBuilding?: BuildingDef | null;
  buildingMap: Record<number, BuildingDef>;
  terrainBaseTypes?: TerrainBaseTypes;
  getBuildPreviewTitle: (field: ColonyField) => string | undefined;
  onFieldClick: (field: ColonyField) => void;
  onFieldMouseEnter: (field: ColonyField) => void;
  onFieldMouseLeave: () => void;
  energy: { current: number; max: number; delta?: number };
  /** Nur SWU-Kolonien: steuert die Tag/Nacht-Kacheln der Oberflaeche. */
  ecosystem?: SwuColonyEcosystem | null;
  /** Gemeinsamer Zeitpunkt für Karte und feldbezogene Bauvorschauen. */
  daylightNow?: number;
  /** Breite von Oberflaeche und Untergrund (Monde sind schmaler als 10). */
  surfaceWidth?: number;
  shield?: { current: number; max: number };
};

function ColonyMapSection({
  title,
  tone,
  fields,
  columns,
  children,
}: {
  title: string;
  tone: string;
  fields: ColonyField[];
  columns: number;
  children: React.ReactNode;
}) {
  if (fields.length === 0) return null;
  const built = fields.filter((field) => field.buildingId).length;
  return (
    <section className="rounded border border-swu-border/60 bg-swu-bg/25 p-2">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div
          className={`text-[10px] font-bold uppercase tracking-wide ${tone}`}
        >
          {title}
        </div>
        <div className="text-[9px] text-swu-muted">
          {t('{{total}} Felder · {{built}} bebaut', { total: fields.length, built })}
        </div>
      </div>
      <div
        className={`grid min-w-[400px] gap-px ${columns === 10 ? 'grid-cols-10' : ''}`}
        style={
          columns === 10
            ? undefined
            : { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }
        }
      >
        {children}
      </div>
    </section>
  );
}

export function ColonyMap({
  readOnly = false,
  showEnergy = true,
  orbitFields,
  surfaceFields,
  undergroundFields,
  energy,
  shield,
  selectedField,
  highlightedFields,
  replacementFields,
  isBuildMode,
  selectedBuilding,
  buildingMap,
  terrainBaseTypes,
  getBuildPreviewTitle,
  onFieldClick,
  onFieldMouseEnter,
  onFieldMouseLeave,
  ecosystem,
  daylightNow = Date.now(),
  surfaceWidth: surfaceWidthProp,
}: ColonyMapProps) {
  const [hoveredFieldIndex, setHoveredFieldIndex] = useState<number | null>(
    null,
  );
  // Orbit besteht aus zwei Reihen (Planeten 10 Spalten, Monde 6).
  const orbitColumns =
    orbitFields.length >= 2
      ? Math.round(orbitFields.length / 2)
      : DEFAULT_COLUMNS;
  const surfaceWidth =
    surfaceWidthProp && surfaceWidthProp > 0
      ? surfaceWidthProp
      : DEFAULT_COLUMNS;
  const timeStateOf = (field: ColonyField) =>
    colonyFieldTimeState({
      field,
      ecosystem,
      orbitFields,
      surfaceFields,
      surfaceWidth,
      now: daylightNow,
    });

  const renderField = (field: ColonyField) => (
    <FieldCell
      key={field.fieldIndex}
      field={field}
      terrainBaseTypes={terrainBaseTypes}
      readOnly={readOnly}
      buildingId={field.buildingId ?? undefined}
      buildingName={
        field.buildingId
          ? buildingMap[field.buildingId]?.nameShort ||
            buildingMap[field.buildingId]?.name
          : undefined
      }
      isSelected={selectedField?.fieldIndex === field.fieldIndex}
      isHighlighted={highlightedFields.has(field.fieldIndex)}
      isReplacement={replacementFields.has(field.fieldIndex)}
      isBuildMode={isBuildMode}
      isFieldActive={field.isActive}
      previewBuildingId={
        selectedBuilding &&
        isBuildMode &&
        !readOnly &&
        !field.locked &&
        hoveredFieldIndex === field.fieldIndex &&
        highlightedFields.has(field.fieldIndex)
          ? getEffectiveBuildingForField(selectedBuilding, field, buildingMap, terrainBaseTypes)
              .id
          : undefined
      }
      buildPreviewTitle={getBuildPreviewTitle(field)}
      timeState={timeStateOf(field)}
      onMouseEnter={() => {
        if (selectedBuilding) setHoveredFieldIndex(field.fieldIndex);
        onFieldMouseEnter(field);
      }}
      onMouseLeave={() => {
        setHoveredFieldIndex(null);
        onFieldMouseLeave();
      }}
      onClick={() => onFieldClick(field)}
    />
  );

  return (
    <div
      data-tutorial="colony-surface"
      className="rounded border border-swu-border bg-swu-surface p-2 shadow-[0_12px_40px_rgba(0,0,0,0.18)]"
    >
      {showEnergy && (
        <div data-tutorial="colony-energy" className="mb-2 border-b border-swu-border/60 pb-2">
          <div className="mb-1 flex items-center justify-between gap-2 text-[10px]">
            <span className="font-bold uppercase tracking-wide text-swu-muted">
              {t('Energie')}
            </span>
            <span className="font-mono text-swu-warning">
              {energy.current}/{energy.max}
              {energy.delta != null && (
                <span
                  className={
                    energy.delta >= 0
                      ? 'ml-1 text-green-400'
                      : 'ml-1 text-red-400'
                  }
                >
                  {formatSignedAmount(energy.delta)}
                </span>
              )}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded border border-swu-border/60 bg-swu-bg">
            <div
              className="h-full bg-swu-warning transition-[width]"
              style={{
                width: `${energy.max > 0 ? Math.min(100, Math.max(0, (energy.current / energy.max) * 100)) : 0}%`,
              }}
            />
          </div>
          {shield && (
            <div className="mt-2 border-t border-swu-border/40 pt-2">
              <div className="mb-1 flex items-center justify-between gap-2 text-[10px]">
                <span className="font-bold uppercase tracking-wide text-swu-muted">
                  <span aria-hidden="true" className="mr-1 text-swu-accent">
                    ◇
                  </span>
                  {t('Schildstärke')}
                </span>
                <span className="font-mono text-swu-accent">
                  {shield.current}/{shield.max}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label={t('Schildstärke')}
                aria-valuemin={0}
                aria-valuenow={shield.current}
                aria-valuemax={shield.max}
                className="h-2 overflow-hidden rounded border border-swu-border/60 bg-swu-bg"
              >
                <div
                  className="h-full bg-swu-accent transition-[width]"
                  style={{
                    width: `${Math.min(100, Math.max(0, (shield.current / shield.max) * 100))}%`,
                  }}
                />
              </div>
            </div>
          )}
        </div>
      )}
      {isBuildMode && (
        <div className="mb-2 flex justify-end border-b border-swu-border/40 pb-2">
          <div className="rounded border border-swu-accent/40 bg-swu-accent/10 px-2 py-1 text-[10px] font-bold text-swu-accent">
            {t('Baumodus')}
          </div>
        </div>
      )}
      <div className="space-y-2 overflow-x-auto">
        <ColonyMapSection
          title={t('Orbit')}
          tone="text-swu-orbit"
          fields={orbitFields}
          columns={orbitColumns}
        >
          {orbitFields.map(renderField)}
        </ColonyMapSection>
        <ColonyMapSection
          title={t('Oberfläche')}
          tone="text-swu-success"
          fields={surfaceFields}
          columns={surfaceWidth}
        >
          {surfaceFields.map(renderField)}
        </ColonyMapSection>
        <ColonyMapSection
          title={t('Untergrund')}
          tone="text-swu-underground"
          fields={undergroundFields}
          columns={surfaceWidth}
        >
          {undergroundFields.map(renderField)}
        </ColonyMapSection>
      </div>
    </div>
  );
}

export function colonyFieldTimeState({
  field,
  ecosystem,
  orbitFields,
  surfaceFields,
  surfaceWidth,
  now,
}: {
  field: ColonyField;
  ecosystem?: SwuColonyEcosystem | null;
  orbitFields: ColonyField[];
  surfaceFields: ColonyField[];
  surfaceWidth: number;
  now: number;
}): 'day' | 'night' | undefined {
  if (!ecosystem) return undefined;
  if (field.layer === 'UNDERGROUND') return 'night';

  const fields =
    field.layer === 'ORBIT'
      ? orbitFields
      : field.layer === 'SURFACE'
        ? surfaceFields
        : null;
  const index = fields?.findIndex(
    (candidate) => candidate.fieldIndex === field.fieldIndex,
  );
  if (index == null || index < 0) return undefined;

  const orbitColumns =
    orbitFields.length >= 2
      ? Math.round(orbitFields.length / 2)
      : DEFAULT_COLUMNS;
  const width = field.layer === 'ORBIT' ? orbitColumns : surfaceWidth;
  return surfaceTimeState(ecosystem, index % width, width, now);
}
