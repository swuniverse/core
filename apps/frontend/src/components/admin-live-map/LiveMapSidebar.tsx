import { useMemo, type ReactNode } from 'react';
import type { AdminLiveMapDto, StarmapGalaxyFieldDto } from '@swuniverse/shared';
import {
  SIGNATURE_DEFAULT_AGE_S,
  SIGNATURE_MAX_AGE_S,
  SIGNATURE_MAX_LIMIT,
  filterEntities,
  formatAge,
  formatClock,
  isEntityFilterActive,
  type FilterEntity,
  type LiveMapFilter,
  type LiveMapIndex,
  type LiveMapView,
  type SignatureColorMode,
} from '../../lib/admin-live-map';
import { BbCodeText } from '../BbCodeText';
import { NumberInput } from '../NumberInput';
import { PlayerName } from '../PlayerName';
import { ShipName } from '../ShipName';
import { ContactRow, TraceRow, anomalyText, fieldDisplay } from './LiveMapEntities';

const PANEL_ITEM_LIMIT = 80;

const VIEW_LABELS: Array<[keyof LiveMapView, string]> = [
  ['spacecraft', 'Kontakte'],
  ['signatures', 'Spuren'],
  ['anomalies', 'Anomalien'],
  ['stormMovement', 'Ionensturmrichtung'],
  ['territory', 'Territorium'],
  ['impassable', 'Unpassierbar'],
  ['counts', 'Zahlen'],
];

const COLOR_MODES: Array<[SignatureColorMode, string]> = [
  ['age', 'Alter'],
  ['heatmap', 'Heatmap'],
  ['direction', 'Richtung'],
  ['user', 'User'],
  ['alliance', 'Allianz'],
];

const buttonClass =
  'rounded border border-swu-border bg-black/40 px-2 py-1 text-[11px] text-swu-accent hover:bg-swu-accent/10';
const inputClass = 'rounded border border-swu-border bg-black/60 px-1 py-0.5 text-[11px] text-swu-accent';

interface Props {
  data: AdminLiveMapDto | null;
  index: LiveMapIndex | null;
  fields: StarmapGalaxyFieldDto[];
  view: LiveMapView;
  onView: (view: LiveMapView) => void;
  filter: LiveMapFilter;
  onFilter: (filter: LiveMapFilter) => void;
  colorMode: SignatureColorMode;
  onColorMode: (mode: SignatureColorMode) => void;
  limitInput: string;
  onLimitInput: (value: string) => void;
  onApplyLimit: () => void;
  follow: boolean;
  onFollow: (follow: boolean) => void;
  selectedShipId: number | null;
  selectedField: { cx: number; cy: number } | null;
  onSelectShip: (id: number) => void;
  onClearSelection: () => void;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-1.5 border-b border-swu-border/50 pb-3">
      <h3 className="text-xs font-bold text-swu-text">{title}</h3>
      {children}
    </section>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <div className="text-[11px] text-swu-muted">{children}</div>;
}

export function LiveMapSidebar(props: Props) {
  const { data, filter, onFilter, view } = props;
  const entities = useMemo(
    () => (data ? filterEntities(data, filter, data.generatedAt) : { users: [], alliances: [] }),
    [data, filter],
  );
  const toggle = (set: ReadonlySet<number>, id: number, on: boolean) => {
    const next = new Set(set);
    if (on) next.add(id);
    else next.delete(id);
    return next;
  };

  return (
    <aside aria-label="Livekarte Steuerung" className="w-full space-y-3 overflow-y-auto rounded border border-swu-border bg-black/40 p-2 text-xs md:w-64 md:shrink-0">
      <Section title="Ansicht">
        {VIEW_LABELS.map(([key, label]) => (
          <label key={key} className="flex cursor-pointer items-center gap-2 text-swu-text">
            <input
              type="checkbox"
              checked={view[key]}
              onChange={(e) => props.onView({ ...view, [key]: e.target.checked })}
              className="accent-swu-accent"
            />
            {label}
          </label>
        ))}
        <label className="flex items-center gap-2 text-swu-text">
          Spur-Alter
          <input
            type="range"
            aria-label="Spur-Alter"
            min={SIGNATURE_DEFAULT_AGE_S}
            max={SIGNATURE_MAX_AGE_S}
            step={900}
            value={filter.maxSignatureAge}
            onChange={(e) => onFilter({ ...filter, maxSignatureAge: Number(e.target.value) })}
            className="flex-1 accent-swu-accent"
          />
        </label>
        <Note>{formatAge(filter.maxSignatureAge)}</Note>
        <div className="grid grid-cols-2 gap-1">
          <button type="button" className={buttonClass} onClick={() => onFilter({ ...filter, signatureSince: Date.now() })}>
            Spuren ab jetzt
          </button>
          <button type="button" className={buttonClass} onClick={() => onFilter({ ...filter, signatureSince: 0 })}>
            Spurenfilter löschen
          </button>
        </div>
        <Note>
          {filter.signatureSince > 0 ? `Spuren seit ${formatClock(filter.signatureSince)}` : 'Spuren ohne Startzeit-Threshold'}
        </Note>
        <div className="grid grid-cols-2 gap-1">
          <button type="button" className={buttonClass} onClick={() => onFilter({ ...filter, contactMovementSince: Date.now() })}>
            Kontaktzahlen ab jetzt
          </button>
          <button type="button" className={buttonClass} onClick={() => onFilter({ ...filter, contactMovementSince: 0 })}>
            Kontaktfilter löschen
          </button>
        </div>
        <Note>
          {filter.contactMovementSince > 0
            ? `Kontaktzahlen zählen nur Schiffe mit Bewegung seit ${formatClock(filter.contactMovementSince)}`
            : 'Kontaktzahlen zählen alle sichtbaren Schiffe'}
        </Note>
        <label className="flex items-center gap-2 text-swu-text">
          Spurenlimit
          <NumberInput
            min={1}
            max={SIGNATURE_MAX_LIMIT}
            step={1000}
            value={props.limitInput}
            onChange={(e) => props.onLimitInput(e.target.value)}
            className={`${inputClass} min-w-0 flex-1`}
          />
        </label>
        <button type="button" className={`${buttonClass} w-full`} onClick={props.onApplyLimit}>
          Limit laden
        </button>
        <label className="flex items-center gap-2 text-swu-text">
          Spurfarbe
          <select
            value={props.colorMode}
            onChange={(e) => props.onColorMode(e.target.value as SignatureColorMode)}
            className={`${inputClass} flex-1`}
          >
            {COLOR_MODES.map(([mode, label]) => (
              <option key={mode} value={mode}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </Section>

      <Section title="Auswahl">
        <label className="flex cursor-pointer items-center gap-2 text-swu-text">
          <input
            type="checkbox"
            checked={props.follow}
            onChange={(e) => props.onFollow(e.target.checked)}
            className="accent-swu-accent"
          />
          Live folgen
        </label>
        <div className="text-[11px] text-swu-warning">{selectedLabel(props)}</div>
        <button type="button" className={`${buttonClass} w-full`} onClick={props.onClearSelection}>
          Auswahl leeren
        </button>
      </Section>

      <Section title="Feld">
        <FieldPanel {...props} />
      </Section>

      <Section title="Filter">
        <Note>
          {isEntityFilterActive(filter)
            ? `Filter: ${filter.userIds.size} User, ${filter.allianceIds.size} Allianzen`
            : 'Alle Kontakte und Spuren sichtbar'}
        </Note>
        <button
          type="button"
          className={`${buttonClass} w-full`}
          onClick={() => onFilter({ ...filter, userIds: new Set(), allianceIds: new Set() })}
        >
          Filter leeren
        </button>
      </Section>

      <Section title="Allianzen">
        <EntityList
          kind="Allianzen"
          items={entities.alliances}
          selected={filter.allianceIds}
          onToggle={(id, on) => onFilter({ ...filter, allianceIds: toggle(filter.allianceIds, id, on) })}
        />
      </Section>

      <Section title="User">
        <EntityList
          kind="User"
          items={entities.users}
          withId
          selected={filter.userIds}
          onToggle={(id, on) => onFilter({ ...filter, userIds: toggle(filter.userIds, id, on) })}
        />
      </Section>
    </aside>
  );
}

function selectedLabel({ data, selectedShipId, selectedField, follow }: Props): ReactNode {
  if (selectedShipId === null)
    return selectedField ? `Feld ${selectedField.cx}|${selectedField.cy}` : 'Keine Auswahl';
  const ship = data?.spacecraft.find((s) => s.id === selectedShipId);
  const traces = data
    ? [...data.selectedShipSignatures, ...data.flightSignatures].filter((s) => s.spacecraftId === selectedShipId)
    : [];
  const latest = [...traces].sort((a, b) => b.time - a.time)[0];
  const name = ship?.name ?? latest?.spacecraftName;
  const position = ship
    ? `Position ${ship.cx}|${ship.cy}`
    : latest
      ? `letzte Spur ${latest.cx}|${latest.cy}`
      : 'keine Position';
  return (
    <>
      {name ? <ShipName name={name} /> : 'Schiff'}
      {` | ${position} | Kurspunkte ${new Set(traces.map((t) => t.id)).size} | Follow ${follow ? 'an' : 'aus'} | Update 4s`}
    </>
  );
}

function FieldPanel({ data, index, fields, view, selectedField, onSelectShip }: Props) {
  if (!selectedField || !index) return <Note>Feld anklicken</Note>;
  const shown = fieldDisplay(selectedField, index, fields, view);
  const now = data?.generatedAt ?? Date.now();
  const more = (count: number) =>
    count > PANEL_ITEM_LIMIT ? <Note>+{count - PANEL_ITEM_LIMIT} weitere</Note> : null;
  return (
    <div className="space-y-1">
      <div className="font-bold text-swu-text">
        Feld {selectedField.cx} | {selectedField.cy}
      </div>
      <Note>Kontakte {shown.spacecraft.length}</Note>
      {shown.territory && <Note>{shown.territory}</Note>}
      {shown.impassable && <Note>Unpassierbar</Note>}
      {shown.spacecraft.length > 0 && <div className="pt-1 font-semibold text-swu-primary">Kontakte</div>}
      {shown.spacecraft.slice(0, PANEL_ITEM_LIMIT).map((s) => (
        <ContactRow key={`c${s.id}`} item={s} onSelect={() => onSelectShip(s.id)} />
      ))}
      {more(shown.spacecraft.length)}
      {shown.signatures.length > 0 && <div className="pt-1 font-semibold text-swu-primary">Spuren</div>}
      {shown.signatures.slice(0, PANEL_ITEM_LIMIT).map((s) => (
        <TraceRow key={`s${s.id}`} item={s} now={now} onSelect={() => onSelectShip(s.spacecraftId)} />
      ))}
      {more(shown.signatures.length)}
      {shown.anomalies.length > 0 && <div className="pt-1 font-semibold text-swu-primary">Anomalien</div>}
      {shown.anomalies.map((a) => (
        <Note key={a.id}>{anomalyText(a)}</Note>
      ))}
      {!shown.spacecraft.length && !shown.signatures.length && !shown.anomalies.length && (
        <Note>Keine Kontakte, Spuren oder Anomalien für die aktuelle Filterung</Note>
      )}
    </div>
  );
}

function EntityList({
  kind,
  items,
  selected,
  withId,
  onToggle,
}: {
  kind: string;
  items: FilterEntity[];
  selected: ReadonlySet<number>;
  withId?: boolean;
  onToggle: (id: number, on: boolean) => void;
}) {
  if (items.length === 0) return <Note>Keine {kind} in den Daten</Note>;
  return (
    <div className="divide-y divide-swu-border/40">
      {items.map((item) => (
        <label key={item.id} className="flex cursor-pointer items-start gap-2 py-1">
          <input
            type="checkbox"
            checked={selected.has(item.id)}
            onChange={(e) => onToggle(item.id, e.target.checked)}
            className="mt-0.5 accent-swu-accent"
          />
          <span className="min-w-0 break-words">
            <span className="block text-swu-text">
              {withId ? (
                <>
                  <PlayerName playerId={item.id} name={item.name} /> ({item.id})
                </>
              ) : (
                <BbCodeText text={item.name} as="span" inlineOnly />
              )}
            </span>
            <span className="block text-[11px] text-swu-muted">
              Kontakte {item.contacts} | Spuren {item.traces}
            </span>
          </span>
        </label>
      ))}
    </div>
  );
}
