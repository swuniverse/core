import '../starmap/holo-map.css';
import { HyperspaceExit } from '../starmap/HyperspaceExit';
import { Fragment } from 'react';
import { PlanetImg } from '../PlanetImg';
import { starTileImage } from '../../lib/assets';
import { spaceAtlasTile, nebulaEdgeMask, isNebulaTerrain, systemFieldBackground } from '../../lib/map-terrain';
import { getSystemFieldStyle } from '../spacecraft/field-styles';
import {
  buildStarTileLayers,
  getStarTileIdAt,
  isStarObject,
} from '../../lib/starmap-render';
import { t } from '../../lib/i18n';

export type SystemRasterField = {
  id: number;
  sx: number;
  sy: number;
  fieldType: { id: number; key: string; name: string };
  celestialObject: {
    id: number;
    objectType: number;
    name: string | null;
    description: string | null;
    posX: number;
    posY: number;
    classId: number | null;
    isColonizable: boolean;
  } | null;
};

export type SystemRasterDetail = {
  systemTypeId: number;
  maxX: number;
  maxY: number;
  fields: SystemRasterField[];
};

const OBJECT_TYPE_LABELS: Record<number, string> = {
  get 1() { return t('Planet'); },
  get 2() { return t('Mond'); },
  get 3() { return t('Asteroidenfeld'); },
};

export function SystemRasterMap({
  detail,
  fromStarmap = false,
  selectedFieldId,
  onSelectField,
}: {
  detail: SystemRasterDetail;
  fromStarmap?: boolean;
  selectedFieldId: number | null;
  onSelectField: (fieldId: number) => void;
}) {
  const fieldsByCoordinate = new Map(
    detail.fields.map((field) => [`${field.sx}:${field.sy}`, field]),
  );
  const starLayers = buildStarTileLayers({
    system: { maxX: detail.maxX, maxY: detail.maxY, systemTypeId: detail.systemTypeId },
    celestialObjects: detail.fields.flatMap((field) =>
      field.celestialObject ? [field.celestialObject] : [],
    ),
  });
  const xValues = Array.from({ length: detail.maxX }, (_, index) => index + 1);
  const yValues = Array.from({ length: detail.maxY }, (_, index) => index + 1);

  return (
    <div
      aria-label={t('Kartographische Systemkarte')}
      className="map-screen relative isolate mx-auto w-full min-w-0 overflow-auto rounded border border-cyan-400/50 bg-black p-1 shadow-[inset_0_0_28px_#0a384e]"
      style={{ maxWidth: `min(${(detail.maxX + 1) * 56}px, ${76 * (detail.maxX + 1) / (detail.maxY + 1)}svh)` }}
    >
      <div
        className="grid font-mono text-cyan-100"
        style={{
          gridTemplateColumns: `repeat(${detail.maxX + 1}, minmax(0, 1fr))`,
        }}
      >
        <div className="sticky left-0 top-0 z-20 flex aspect-square items-center justify-center border-b border-r border-swu-border bg-swu-bg text-[10px] sm:text-xs">
          x|y
        </div>
        {xValues.map((x) => (
          <div
            key={`header-x-${x}`}
            className="sticky top-0 z-10 flex items-center justify-center border-b border-r border-swu-border bg-swu-bg text-[10px] sm:text-xs"
          >
            {x}
          </div>
        ))}

        {yValues.map((y) => (
          <Fragment key={`row-${y}`}>
            <div className="sticky left-0 z-10 flex items-center justify-center border-b border-r border-swu-border bg-swu-bg text-[10px] sm:text-xs">
              {y}
            </div>
            {xValues.map((x) => {
              const field = fieldsByCoordinate.get(`${x}:${y}`);
              const object = field?.celestialObject;
              const starTileId = starLayers
                .map((layer) =>
                  getStarTileIdAt(layer.config, x, y, layer.center.x, layer.center.y),
                )
                .find((tileId): tileId is number => tileId != null);
              const isStar = object ? isStarObject(object.classId) : false;
              const showStarTile = starTileId != null && (!object || isStar);
              const fieldType = field?.fieldType;
              const terrain = field ? systemFieldBackground(fieldType, x, y) : null;
              const space = terrain?.image && spaceAtlasTile(terrain.image);
              const mask = nebulaEdgeMask(fieldType, { top: fieldsByCoordinate.get(`${x}:${y - 1}`)?.fieldType, right: fieldsByCoordinate.get(`${x + 1}:${y}`)?.fieldType, bottom: fieldsByCoordinate.get(`${x}:${y + 1}`)?.fieldType, left: fieldsByCoordinate.get(`${x - 1}:${y}`)?.fieldType });
              const label = field
                ? t('Feld {{x}}:{{y}}: {{value}}', { x, y, value: object?.name ?? fieldType?.name ?? t('Unbekannt') })
                : t('Feld {{x}}:{{y}}: Unkartographiertes Rasterfeld', { x, y });

              return (
                <button
                  key={`${x}:${y}`}
                  type="button"
                  disabled={!field}
                  onClick={() => field && onSelectField(field.id)}
                  aria-label={label}
                  aria-pressed={field != null && selectedFieldId === field.id}
                  className={[
                    'relative flex aspect-square min-w-0 items-center justify-center overflow-hidden text-xs after:absolute after:inset-0 after:border-b after:border-r after:border-cyan-300/20',
                    getSystemFieldStyle(
                      fieldType && isNebulaTerrain(fieldType) ? fieldType.key : 'EMPTY_SPACE',
                    ),
                    selectedFieldId === field?.id
                      ? 'z-10 outline-2 -outline-offset-2 outline-amber-300'
                      : '',
                    !field ? 'cursor-default opacity-50' : 'hover:brightness-125',
                  ].join(' ')}
                >
                  {space ? (
                    <span aria-hidden="true" className="absolute inset-0" style={{
                      backgroundImage: `url("${space.sheet}")`,
                      backgroundSize: '4000% 4000%',
                      backgroundPosition: `${space.column * 100 / 39}% ${space.row * 100 / 39}%`,
                    }} />
                  ) : terrain?.image && (
                    <img src={terrain.image} alt="" className="absolute inset-0 h-full w-full object-cover"
                      style={{ opacity: terrain.alpha, filter: terrain.filter, ...mask }} />
                  )}
                  {showStarTile && (
                    <img
                      src={starTileImage(starTileId)}
                      alt=""
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                  )}
                  {object && !isStar && object.objectType === 3 && (
                    <img
                      src="/assets/planets/800800044s.png"
                      alt=""
                      className="relative z-10 size-[90%] object-contain"
                    />
                  )}
                  {object &&
                    !isStar &&
                    object.objectType !== 3 &&
                    object.classId != null && (
                      <PlanetImg
                        classId={object.classId}
                        name={object.name}
                        objectType={object.objectType}
                        thumbnail
                        className="relative z-10 size-[90%] object-contain"
                        emojiClassName="relative z-10 text-2xl"
                      />
                    )}
                  {object &&
                    !isStar &&
                    object.objectType !== 3 &&
                    object.classId == null && (
                      <span className="relative z-10 text-xl">●</span>
                    )}
                  {!object && fieldType?.key === 'ASTEROID_CLUSTER' && (
                    <img
                      src="/assets/planets/800800044s.png"
                      alt=""
                      className="relative z-10 size-[90%] object-contain"
                    />
                  )}
                </button>
              );
            })}
          </Fragment>
        ))}
      </div>
      {fromStarmap && <HyperspaceExit />}
    </div>
  );
}

export function celestialObjectTypeLabel(objectType: number): string {
  return OBJECT_TYPE_LABELS[objectType] ?? t('Himmelskörper');
}
