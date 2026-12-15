import { SurfaceCatalog, type SurfaceCatalogDocument } from './surface-catalog';
import {
  readFileSync,
  mkdirSync,
  renameSync,
  writeFileSync,
  rmSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { EntityManager } from 'typeorm';
import { GAME_DATA_SYNCS } from './game-data-registry';
import { CATALOG_SCHEMAS, validateCatalog, type CatalogDocument } from '../../database/migrations/support/catalog-relations-v1';
import type { ModuleDef } from './game-data.service';
import { validateModule } from './fabrication-validation';
import {
  type ShipBuildingDocs,
} from './ship-building-sync';
import {
  type FabricationDocs,
} from './fabrication-sync';

export interface GameDataSnapshot {
  formatVersion: 1;
  schemaVersion: number;
  domains: Record<string, CatalogDocument> & {
    ship_building: ShipBuildingDocs;
    fabrication: Omit<FabricationDocs, 'modules'> & {
      modules: Record<string, ModuleDef[]>;
    };
  };
}

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const shipCollections = [
  'rumpStats',
  'rumpCrewPositions',
  'rumpSpecials',
  'rumpModuleRules',
  'shipClasses',
  'shipClassSlotRules',
  'hangarShips',
  'standardBuildplans',
];
const moduleFiles = [
  'weapons',
  'shields',
  'engines',
  'hull',
  'sensors',
  'computer',
  'cargo',
  'life-support',
  'tractor-beam',
  'hyperdrive',
  'special',
];
const sourceFields = new Set([
  'rawName',
  'stuName',
  'stuRawName',
  'stuModuleId',
  'stuSourceCommodityId',
  'stuSourceTechId',
  'source',
  'costSource',
  'durationSource',
  'crewFromClass',
  'classCrewMin',
  'classCrewMax',
  'stuRumpId',
]);

function keys(
  value: Record<string, unknown>,
  allowed: string[],
  location: string,
) {
  const unknown = Object.keys(value).filter((key) => !allowed.includes(key));
  if (unknown.length)
    throw new Error(
      `Unbekannte Snapshot-Felder in ${location}: ${unknown.join(', ')}`,
    );
}

function checkSourceFields(value: unknown, location: string) {
  if (Array.isArray(value)) {
    value.forEach((row, index) =>
      checkSourceFields(row, `${location}[${index}]`),
    );
  } else if (object(value)) {
    for (const [field, child] of Object.entries(value)) {
      if (sourceFields.has(field) || field.startsWith('stuSource'))
        throw new Error(`Herkunftsfeld im Snapshot: ${location}.${field}`);
      checkSourceFields(child, `${location}.${field}`);
    }
  }
}

/** Snapshot transport is deliberately limited to registered catalog documents, never arbitrary tables. */
export function parseGameDataSnapshot(value: unknown): GameDataSnapshot {
  if (!object(value))
    throw new Error('Spieldaten-Snapshot muss ein Objekt sein');
  keys(value, ['formatVersion', 'schemaVersion', 'domains'], 'Snapshot');
  if (value.formatVersion !== 1)
    throw new Error('Unbekannte Spieldaten-Snapshotversion');
  if (
    !Number.isSafeInteger(value.schemaVersion) ||
    Number(value.schemaVersion) <= 0
  )
    throw new Error('Ungültige Snapshot-Schemaversion');
  if (!object(value.domains)) throw new Error('Snapshot-Bereiche fehlen');
  keys(value.domains, GAME_DATA_SYNCS.map(sync => sync.domain), 'domains');
  for (const domain of Object.keys(CATALOG_SCHEMAS)) {
    const doc = value.domains[domain];
    if (!object(doc)) throw new Error(`Snapshot-Katalog fehlt: ${domain}`);
    const {surfaceTypes, roots, ...content} = doc;
    validateCatalog(domain, content);
    if (domain === 'buildings' && (content.buildings as Record<string,unknown>[]).some(row => typeof row.isRetired !== 'boolean')) throw new Error('Snapshot-Gebäudestatus fehlt');
    if (domain === 'surfaces') new SurfaceCatalog(content as unknown as SurfaceCatalogDocument);
    if (domain === 'field_rules' && (!Array.isArray(surfaceTypes) || !surfaceTypes.every(row => object(row) && Number.isSafeInteger(row.id) && Number(row.id) > 0)))
      throw new Error('Snapshot-Feldtypen fehlen oder sind ungültig');
    if (domain === 'research' && (!Array.isArray(roots) || !roots.every(row => object(row) && typeof row.faction === 'string' && Array.isArray(row.techIds) && row.techIds.every(id => Number.isSafeInteger(id) && Number(id) > 0))))
      throw new Error('Snapshot-Forschungswurzeln fehlen oder sind ungültig');
    keys(doc, [...Object.keys(CATALOG_SCHEMAS[domain].fields!), ...(domain === 'field_rules' ? ['surfaceTypes'] : domain === 'research' ? ['roots'] : [])], domain);
  }
  const ship = value.domains.ship_building;
  const fabrication = value.domains.fabrication;
  if (!object(ship) || !object(fabrication))
    throw new Error('Snapshot-Kataloge fehlen');
  keys(ship, shipCollections, 'ship_building');
  for (const collection of shipCollections) {
    if (
      !Array.isArray(ship[collection]) ||
      !(ship[collection] as unknown[]).every(object)
    )
      throw new Error(`Ungültige Snapshot-Liste: ship_building.${collection}`);
  }
  keys(
    fabrication,
    ['modules', 'fabricationItems', 'moduleStats'],
    'fabrication',
  );
  if (!object(fabrication.modules))
    throw new Error('Snapshot-Modulgruppen fehlen');
  keys(fabrication.modules, moduleFiles, 'fabrication.modules');
  for (const file of moduleFiles) {
    if (
      !Array.isArray(fabrication.modules[file]) ||
      !(fabrication.modules[file] as unknown[]).every(object)
    )
      throw new Error(`Ungültige Snapshot-Modulgruppe: ${file}`);
  }
  for (const collection of ['fabricationItems', 'moduleStats']) {
    if (
      !Array.isArray(fabrication[collection]) ||
      !(fabrication[collection] as unknown[]).every(object)
    )
      throw new Error(`Ungültige Snapshot-Liste: fabrication.${collection}`);
  }
  checkSourceFields(value.domains, 'domains');
  for (const modules of Object.values(fabrication.modules)) {
    for (const module of modules as ModuleDef[]) validateModule(module, module);
  }
  return value as unknown as GameDataSnapshot;
}

export function readGameDataSnapshot(file: string): GameDataSnapshot {
  return parseGameDataSnapshot(JSON.parse(readFileSync(file, 'utf8')));
}

export function defaultGameDataSnapshotPath(): string {
  return (
    process.env.GAME_DATA_SNAPSHOT_PATH ??
    join(process.cwd(), 'game-data/snapshots/catalog-v1.json')
  );
}

async function schemaVersion(manager: EntityManager): Promise<number> {
  const [row]: Array<{ version: string }> = await manager.query(
    'SELECT COALESCE(max(timestamp),0)::text AS version FROM migrations',
  );
  const version = Number(row.version);
  if (!Number.isSafeInteger(version) || version <= 0)
    throw new Error('Datenbankmigrationen fehlen');
  return version;
}

async function readDomains(manager: EntityManager): Promise<Record<string, unknown>> {
  const domains: Record<string, unknown> = {};
  for (const sync of GAME_DATA_SYNCS) {
    const doc = await sync.read(manager);
    domains[sync.domain] = doc;
  }
  return domains;
}

export async function captureGameDataSnapshot(
  manager: EntityManager,
): Promise<GameDataSnapshot> {
  return manager.transaction('REPEATABLE READ', async (transaction) => {
    await transaction.query('SET TRANSACTION READ ONLY');
    const version = await schemaVersion(transaction);
    return parseGameDataSnapshot({
      formatVersion: 1,
      schemaVersion: version,
      domains: await readDomains(transaction),
    });
  });
}

/** Only explicit Dev/CI import calls use this. Runtime startup never restores snapshots. */
export async function importGameDataSnapshot(
  manager: EntityManager,
  value: unknown,
): Promise<void> {
  const snapshot = parseGameDataSnapshot(value);
  await manager.transaction(async (transaction) => {
    if ((await schemaVersion(transaction)) !== snapshot.schemaVersion)
      throw new Error(
        'Snapshot-Schemaversion passt nicht zur Datenbank; Migrationen zuerst ausführen',
      );
    await transaction.query('SET CONSTRAINTS ALL DEFERRED');
    for (const sync of GAME_DATA_SYNCS) {
      const doc = snapshot.domains[sync.domain];
      await sync.import(transaction, doc);
    }
    const after = await readDomains(transaction);
    if (!isDeepStrictEqual(after, snapshot.domains))
      throw new Error(
        'Snapshot stimmt nach dem Import nicht mit den gespeicherten Katalogen überein; Änderung zurückgerollt',
      );
  });
}

export function writeGameDataSnapshot(
  file: string,
  snapshot: GameDataSnapshot,
): void {
  parseGameDataSnapshot(snapshot);
  mkdirSync(dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, `${JSON.stringify(snapshot, null, 2)}\n`);
    renameSync(temporary, file);
  } finally {
    rmSync(temporary, { force: true });
  }
}
