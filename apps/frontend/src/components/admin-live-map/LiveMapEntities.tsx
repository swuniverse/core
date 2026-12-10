import type { ReactNode } from 'react';
import type {
  AdminLiveMapAnomalyDto,
  AdminLiveMapSignatureDto,
  AdminLiveMapSpacecraftDto,
  StarmapGalaxyFieldDto,
} from '@swuniverse/shared';
import {
  directionLabel,
  fieldKey,
  formatAge,
  traceDirection,
  type LiveMapIndex,
  type LiveMapView,
} from '../../lib/admin-live-map';
import { shipImage } from '../../lib/assets';
import { territoryOwnerTitle } from '../../lib/starmap-field-info';
import { BbCodeText } from '../BbCodeText';
import { PlayerName } from '../PlayerName';
import { ShipName } from '../ShipName';

const TOOLTIP_ITEM_LIMIT = 8;
const KIND_LABELS: Record<string, string> = { SHIP: 'Schiff', STATION: 'Station' };

type Cell = { cx: number; cy: number };

/** What the current view shows of one field (STU `getFieldDisplayData`). */
export function fieldDisplay(cell: Cell, index: LiveMapIndex, fields: StarmapGalaxyFieldDto[], view: LiveMapView) {
  const entry = index.fields.get(fieldKey(cell.cx, cell.cy));
  const details = fields.find((f) => f.cx === cell.cx && f.cy === cell.cy)?.details;
  return {
    spacecraft: view.spacecraft ? [...(entry?.spacecraft ?? [])].sort((a, b) => a.id - b.id) : [],
    signatures: view.signatures ? [...(entry?.signatures ?? [])].sort((a, b) => b.time - a.time) : [],
    anomalies: view.anomalies ? (entry?.anomalies ?? []) : [],
    territory: view.territory && details?.territoryOwner ? territoryOwnerTitle(details.territoryOwner) : null,
    impassable: view.impassable && details?.isImpassable === true,
  };
}

export function hasFieldContent(cell: Cell, index: LiveMapIndex, fields: StarmapGalaxyFieldDto[], view: LiveMapView) {
  const data = fieldDisplay(cell, index, fields, view);
  return Boolean(data.spacecraft.length || data.signatures.length || data.anomalies.length || data.territory || data.impassable);
}

function marks(item: { cloaked: boolean; rpgHidden?: boolean }): string {
  return [item.cloaked ? 'getarnt' : null, item.rpgHidden ? 'RPG verborgen' : null]
    .filter(Boolean)
    .map((mark) => ` [${mark}]`)
    .join('');
}

/** Owner as in STU: formatted player name with id, then the alliance. */
function Owner({ item }: { item: { userId: number; userName: string; allianceName: string | null } }) {
  return (
    <>
      <PlayerName playerId={item.userId} name={item.userName} /> ({item.userId})
      {item.allianceName && (
        <>
          {' · '}
          <BbCodeText text={item.allianceName} as="span" inlineOnly />
        </>
      )}
    </>
  );
}

export function anomalyText(item: AdminLiveMapAnomalyDto): string {
  const movement = item.movement
    ? ` | ${item.movement.movementType === 'VARIABLE' ? 'variabel' : 'statisch'} ${item.movement.directionInDegrees}° v${item.movement.velocity}`
    : '';
  return `${item.typeName} | Restticks ${item.remainingTicks}${movement}`;
}

function ContactName({ name, item }: { name: string; item: { cloaked: boolean; rpgHidden?: boolean } }) {
  return (
    <>
      <ShipName name={name} />
      {marks(item)}
    </>
  );
}

function ContactMeta({ item }: { item: AdminLiveMapSpacecraftDto }) {
  return (
    <>
      {item.className ?? '–'} | {KIND_LABELS[item.kind] ?? item.kind} | <Owner item={item} />
      {item.inSystem && item.systemName ? ` | ${item.systemName}` : ''}
    </>
  );
}

function TraceMeta({ item, now }: { item: AdminLiveMapSignatureDto; now: number }) {
  return (
    <>
      {item.className} | <Owner item={item} /> | {formatAge((now - item.time) / 1000)} | Richtung{' '}
      {directionLabel(traceDirection(item))}
    </>
  );
}

/** STU entity button: hull image, highlighted name and a meta line. */
function EntityRow({
  image,
  name,
  meta,
  onSelect,
}: {
  image: string;
  name: ReactNode;
  meta: ReactNode;
  onSelect?: () => void;
}) {
  const content = (
    <>
      <img
        src={image}
        alt=""
        className="h-6 w-8 shrink-0 object-contain"
        onError={(e) => {
          e.currentTarget.style.visibility = 'hidden';
        }}
      />
      <span className="min-w-0">
        <span className="block font-semibold text-swu-accent">{name}</span>
        <span className="block text-[10px] text-swu-muted">{meta}</span>
      </span>
    </>
  );
  return onSelect ? (
    <button
      type="button"
      onClick={onSelect}
      className="flex w-full items-center gap-2 rounded border border-swu-border/60 bg-black/40 px-1.5 py-1 text-left hover:border-swu-accent"
    >
      {content}
    </button>
  ) : (
    <div className="flex items-center gap-2 py-0.5">{content}</div>
  );
}

export function ContactRow({ item, onSelect }: { item: AdminLiveMapSpacecraftDto; onSelect?: () => void }) {
  return (
    <EntityRow
      image={shipImage(item.shipClassId, item.shipClassKey)}
      name={<ContactName name={item.name} item={item} />}
      meta={<ContactMeta item={item} />}
      onSelect={onSelect}
    />
  );
}

export function TraceRow({ item, now, onSelect }: { item: AdminLiveMapSignatureDto; now: number; onSelect?: () => void }) {
  return (
    <EntityRow
      image={shipImage(item.shipClassId, item.shipClassKey)}
      name={<ContactName name={item.spacecraftName} item={item} />}
      meta={<TraceMeta item={item} now={now} />}
      onSelect={onSelect}
    />
  );
}

function TooltipSection<T>({ title, items, render }: { title: string; items: T[]; render: (item: T) => ReactNode }) {
  if (!items.length) return null;
  return (
    <div className="mt-1.5">
      <div className="font-bold text-swu-text">{title}</div>
      {items.slice(0, TOOLTIP_ITEM_LIMIT).map(render)}
      {items.length > TOOLTIP_ITEM_LIMIT && <div>+{items.length - TOOLTIP_ITEM_LIMIT} weitere</div>}
    </div>
  );
}

/** STU `buildFieldTooltip`. */
export function FieldTooltip({
  cell,
  index,
  fields,
  view,
  now,
}: {
  cell: Cell;
  index: LiveMapIndex;
  fields: StarmapGalaxyFieldDto[];
  view: LiveMapView;
  now: number;
}) {
  const data = fieldDisplay(cell, index, fields, view);
  return (
    <div>
      <div className="font-bold text-swu-text">
        Feld {cell.cx} | {cell.cy}
      </div>
      {data.territory && <div>{data.territory}</div>}
      {data.impassable && <div>Unpassierbar</div>}
      <TooltipSection
        title={`Kontakte: ${data.spacecraft.length}`}
        items={data.spacecraft}
        render={(item) => <ContactRow key={item.id} item={item} />}
      />
      <TooltipSection
        title="Anomalien"
        items={data.anomalies}
        render={(item) => <div key={item.id}>{anomalyText(item)}</div>}
      />
      <TooltipSection
        title="Spuren"
        items={data.signatures}
        render={(item) => <TraceRow key={item.id} item={item} now={now} />}
      />
    </div>
  );
}
