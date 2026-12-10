import type {
  AdminLiveMapAnomalyDto,
  AdminLiveMapDirection,
  AdminLiveMapDto,
  AdminLiveMapSignatureDto,
  AdminLiveMapSpacecraftDto,
} from '@swuniverse/shared';

/** Pure model of the STU admin live map (`adminLiveMap.js`). */

export const LIVE_MAP_REFRESH_MS = 4000;
export const SIGNATURE_MAX_AGE_S = 172800;
export const SIGNATURE_DEFAULT_AGE_S = 900;
export const SIGNATURE_DEFAULT_LIMIT = 10000;
export const SIGNATURE_MAX_LIMIT = 250000;
export const CONTACT_COLOR = '#ffe06b';
export const SELECTED_COLOR = '#ffbf47';

export type SignatureColorMode = 'age' | 'heatmap' | 'direction' | 'user' | 'alliance';

export interface LiveMapView {
  spacecraft: boolean;
  signatures: boolean;
  anomalies: boolean;
  stormMovement: boolean;
  territory: boolean;
  impassable: boolean;
  counts: boolean;
}

export const DEFAULT_VIEW: LiveMapView = {
  spacecraft: true,
  signatures: true,
  anomalies: true,
  stormMovement: true,
  territory: false,
  impassable: false,
  counts: true,
};

export interface LiveMapFilter {
  /** Seconds; traces older than this are hidden. */
  maxSignatureAge: number;
  /** Epoch ms or 0: only traces since then ("Spuren ab jetzt"). */
  signatureSince: number;
  /** Epoch ms or 0: only count ships that moved since then ("Kontaktzahlen ab jetzt"). */
  contactMovementSince: number;
  userIds: ReadonlySet<number>;
  allianceIds: ReadonlySet<number>;
}

export interface FieldEntry {
  cx: number;
  cy: number;
  spacecraft: AdminLiveMapSpacecraftDto[];
  signatures: AdminLiveMapSignatureDto[];
  anomalies: AdminLiveMapAnomalyDto[];
}

export interface LiveMapIndex {
  fields: Map<string, FieldEntry>;
  /** Deduplicated, filtered traces with their slot inside the field. */
  signatures: Array<AdminLiveMapSignatureDto & { slot: number }>;
  contactCount: number;
  signatureCount: number;
  signatureFields: number;
  maxSignatureHeat: number;
}

const OFFSETS: Record<AdminLiveMapDirection, { x: number; y: number }> = {
  NORTH: { x: 0, y: -1 },
  EAST: { x: 1, y: 0 },
  SOUTH: { x: 0, y: 1 },
  WEST: { x: -1, y: 0 },
};
const OPPOSITE: Record<AdminLiveMapDirection, AdminLiveMapDirection> = {
  NORTH: 'SOUTH',
  EAST: 'WEST',
  SOUTH: 'NORTH',
  WEST: 'EAST',
};
const DIRECTION_LABELS: Record<AdminLiveMapDirection, string> = {
  NORTH: 'Nord',
  EAST: 'Ost',
  SOUTH: 'Süd',
  WEST: 'West',
};
const DIRECTION_COLORS: Record<AdminLiveMapDirection, string> = {
  WEST: '#ff6b6b',
  SOUTH: '#f5c542',
  EAST: '#57d68d',
  NORTH: '#6fb7ff',
};

export const fieldKey = (cx: number, cy: number) => `${cx},${cy}`;

/** Direction the ship left the field in; the entry side flipped when it stopped there. */
export function traceDirection(
  item: Pick<AdminLiveMapSignatureDto, 'fromDirection' | 'toDirection'>,
): AdminLiveMapDirection | null {
  return item.toDirection ?? (item.fromDirection ? OPPOSITE[item.fromDirection] : null);
}

export function directionOffset(direction: AdminLiveMapDirection | null) {
  return direction ? OFFSETS[direction] : { x: 0, y: 0 };
}

export function directionLabel(direction: AdminLiveMapDirection | null): string {
  return direction ? DIRECTION_LABELS[direction] : 'unbekannt';
}

export function isEntityFilterActive(filter: LiveMapFilter): boolean {
  return filter.userIds.size > 0 || filter.allianceIds.size > 0;
}

export function passesEntityFilter(
  filter: LiveMapFilter,
  item: { userId: number; allianceId: number | null },
): boolean {
  if (!isEntityFilterActive(filter)) return true;
  return (
    filter.userIds.has(item.userId) ||
    (item.allianceId !== null && filter.allianceIds.has(item.allianceId))
  );
}

export function signaturePassesAge(
  filter: LiveMapFilter,
  item: { time: number },
  now: number,
): boolean {
  if (now - item.time > filter.maxSignatureAge * 1000) return false;
  return filter.signatureSince === 0 || item.time >= filter.signatureSince;
}

/** Latest trace per ship, field and direction; traces without a direction are dropped. */
export function dedupeSignatures<T extends AdminLiveMapSignatureDto>(signatures: T[]): T[] {
  const byKey = new Map<string, T>();
  for (const item of signatures) {
    const direction = traceDirection(item);
    if (!direction) continue;
    const key = `${item.spacecraftId}:${item.cx}:${item.cy}:${direction}`;
    const current = byKey.get(key);
    if (!current || item.time > current.time) byKey.set(key, item);
  }
  return [...byKey.values()];
}

/** Ships that left a trace since the contact threshold, or null when no threshold is set. */
export function movedSpacecraftIds(
  data: Pick<AdminLiveMapDto, 'flightSignatures' | 'selectedShipSignatures'>,
  since: number,
): Set<number> | null {
  if (since === 0) return null;
  const moved = new Set<number>();
  for (const item of [...data.flightSignatures, ...data.selectedShipSignatures]) {
    if (item.time >= since && traceDirection(item)) moved.add(item.spacecraftId);
  }
  return moved;
}

function entry(fields: Map<string, FieldEntry>, cx: number, cy: number): FieldEntry {
  const key = fieldKey(cx, cy);
  let found = fields.get(key);
  if (!found) {
    found = { cx, cy, spacecraft: [], signatures: [], anomalies: [] };
    fields.set(key, found);
  }
  return found;
}

export function buildIndex(
  data: AdminLiveMapDto,
  filter: LiveMapFilter,
  now: number,
): LiveMapIndex {
  const fields = new Map<string, FieldEntry>();
  const moved = movedSpacecraftIds(data, filter.contactMovementSince);
  let contactCount = 0;
  for (const ship of data.spacecraft) {
    if (!passesEntityFilter(filter, ship)) continue;
    if (moved && !moved.has(ship.id)) continue;
    entry(fields, ship.cx, ship.cy).spacecraft.push(ship);
    contactCount++;
  }
  const signatures = dedupeSignatures(
    data.flightSignatures.filter(
      (item) => passesEntityFilter(filter, item) && signaturePassesAge(filter, item, now),
    ),
  ).map((item) => {
    const field = entry(fields, item.cx, item.cy);
    field.signatures.push(item);
    return { ...item, slot: field.signatures.length - 1 };
  });
  for (const anomaly of data.anomalies) entry(fields, anomaly.cx, anomaly.cy).anomalies.push(anomaly);
  let signatureFields = 0;
  let maxSignatureHeat = 0;
  for (const field of fields.values()) {
    if (field.signatures.length === 0) continue;
    signatureFields++;
    maxSignatureHeat = Math.max(maxSignatureHeat, field.signatures.length);
  }
  return {
    fields,
    signatures,
    contactCount,
    signatureCount: signatures.length,
    signatureFields,
    maxSignatureHeat,
  };
}

export function hashColor(value: number): string {
  return `hsl(${Math.abs((value * 47) % 360)}, 78%, 62%)`;
}

export function signatureColor(
  mode: SignatureColorMode,
  item: AdminLiveMapSignatureDto,
  context: { now: number; maxSignatureAge: number; fieldHeat: number; maxHeat: number },
): string {
  if (mode === 'heatmap') {
    if (context.maxHeat <= 1) return 'hsl(120, 88%, 56%)';
    const ratio = clamp((Math.max(1, context.fieldHeat) - 1) / (context.maxHeat - 1), 0, 1);
    return `hsl(${Math.round(120 - ratio * 120)}, 88%, ${Math.round(56 - ratio * 8)}%)`;
  }
  if (item.cloaked) return '#d98cff';
  switch (mode) {
    case 'direction': {
      const direction = traceDirection(item);
      return direction ? DIRECTION_COLORS[direction] : '#f8f8ff';
    }
    case 'user':
      return hashColor(item.userId);
    case 'alliance':
      return item.allianceId === null ? '#f8f8ff' : hashColor(item.allianceId);
    default: {
      const ratio = clamp((context.now - item.time) / 1000 / context.maxSignatureAge, 0, 1);
      return `hsl(${Math.round(135 - ratio * 95)}, 88%, 62%)`;
    }
  }
}

export interface StormCluster {
  rootId: number;
  /** Weighted centre in field units (0-based, field centres at .5). */
  centerX: number;
  centerY: number;
  movement: NonNullable<AdminLiveMapAnomalyDto['movement']>;
  count: number;
}

/** One movement arrow per ion storm, centred on its fields weighted by remaining ticks. */
export function stormClusters(anomalies: AdminLiveMapAnomalyDto[]): StormCluster[] {
  const clusters = new Map<number, StormCluster & { weight: number; wx: number; wy: number }>();
  for (const item of anomalies) {
    if (item.type !== 'ION_STORM' || !item.movement) continue;
    const cluster =
      clusters.get(item.rootId) ??
      { rootId: item.rootId, movement: item.movement, count: 0, weight: 0, wx: 0, wy: 0, centerX: 0, centerY: 0 };
    const weight = Math.max(1, item.remainingTicks);
    cluster.count++;
    cluster.weight += weight;
    cluster.wx += (item.cx - 0.5) * weight;
    cluster.wy += (item.cy - 0.5) * weight;
    clusters.set(item.rootId, cluster);
  }
  return [...clusters.values()].map(({ weight, wx, wy, ...cluster }) => ({
    ...cluster,
    centerX: wx / weight,
    centerY: wy / weight,
  }));
}

/** STU `getIonStormMovementVector`, in fields per tick. */
export function stormVector(movement: StormCluster['movement']) {
  if (movement.velocity <= 0) return { x: 0, y: 0 };
  const angle = (movement.directionInDegrees * Math.PI) / 180;
  return { x: Math.sin(angle) * movement.velocity, y: Math.cos(angle) * movement.velocity };
}

/** Signature age the server must deliver so every client threshold still has its data. */
export function requestSignatureAge(filter: LiveMapFilter, now: number): number {
  const thresholds = [filter.signatureSince, filter.contactMovementSince]
    .filter((time) => time > 0)
    .map((time) => Math.max(60, Math.ceil((now - time) / 1000) + LIVE_MAP_REFRESH_MS / 1000));
  return Math.min(SIGNATURE_MAX_AGE_S, Math.max(filter.maxSignatureAge, 60, ...thresholds));
}

export interface FilterEntity {
  id: number;
  name: string;
  contacts: number;
  traces: number;
}

/** User and alliance lists with contact and trace counts, ignoring the entity filter itself. */
export function filterEntities(data: AdminLiveMapDto, filter: LiveMapFilter, now: number) {
  const users = new Map<number, FilterEntity>();
  const alliances = new Map<number, FilterEntity>();
  const add = (
    item: { userId: number; userName: string; allianceId: number | null; allianceName: string | null },
    contact: boolean,
  ) => {
    const user = users.get(item.userId) ?? { id: item.userId, name: item.userName, contacts: 0, traces: 0 };
    user[contact ? 'contacts' : 'traces']++;
    users.set(item.userId, user);
    if (item.allianceId === null) return;
    const alliance =
      alliances.get(item.allianceId) ??
      { id: item.allianceId, name: item.allianceName ?? `Allianz ${item.allianceId}`, contacts: 0, traces: 0 };
    alliance[contact ? 'contacts' : 'traces']++;
    alliances.set(item.allianceId, alliance);
  };
  const moved = movedSpacecraftIds(data, filter.contactMovementSince);
  for (const ship of data.spacecraft) if (!moved || moved.has(ship.id)) add(ship, true);
  for (const item of dedupeSignatures(data.flightSignatures.filter((s) => signaturePassesAge(filter, s, now))))
    add(item, false);
  const byName = (a: FilterEntity, b: FilterEntity) => a.name.localeCompare(b.name, 'de');
  return { users: [...users.values()].sort(byName), alliances: [...alliances.values()].sort(byName) };
}

/** Course of the selected ship (STU `getSelectedCourseSignatures`): its traces within the age
 * filter, by time, de-duplicated by id, ending at its current position. */
export function selectedCourse(
  signatures: AdminLiveMapSignatureDto[],
  shipId: number,
  ship: { cx: number; cy: number } | null,
  filter: LiveMapFilter,
  now: number,
): Array<{ cx: number; cy: number }> {
  const byId = new Map<number, AdminLiveMapSignatureDto>();
  for (const item of signatures)
    if (item.spacecraftId === shipId && traceDirection(item) && signaturePassesAge(filter, item, now)) byId.set(item.id, item);
  const sorted = [...byId.values()].sort((a, b) => a.time - b.time || a.id - b.id);
  const points: Array<{ cx: number; cy: number }> = [];
  for (const point of [...sorted, ...(ship ? [ship] : [])]) {
    const last = points[points.length - 1];
    if (!last || last.cx !== point.cx || last.cy !== point.cy) points.push({ cx: point.cx, cy: point.cy });
  }
  return points;
}

export const MOVE_ANIMATION_MS = 900;

export interface ContactAnimation {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  started: number;
}

/** STU `getAnimatedPosition`: ease-out cubic over {@link MOVE_ANIMATION_MS}. */
export function animatedPosition(animation: ContactAnimation, now: number) {
  const progress = Math.min(1, Math.max(0, (now - animation.started) / MOVE_ANIMATION_MS));
  const eased = 1 - (1 - progress) ** 3;
  return {
    x: animation.fromX + (animation.toX - animation.fromX) * eased,
    y: animation.fromY + (animation.toY - animation.fromY) * eased,
  };
}

/** STU `formatAge`: whole seconds, minutes or hours, rounded down. */
export function formatAge(seconds: number): string {
  const value = Math.max(0, Math.floor(seconds));
  if (value < 60) return `${value}s`;
  if (value < 3600) return `${Math.floor(value / 60)}m`;
  return `${Math.floor(value / 3600)}h`;
}

/** STU `formatRequestDuration`. */
export function formatDuration(ms: number): string {
  return ms >= 1000 ? `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)}s` : `${Math.max(0, Math.round(ms))}ms`;
}

export function formatClock(time: number): string {
  return new Date(time).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}
