import { SurfaceCatalog, type SurfaceCatalogDocument } from './surface-catalog';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  CATALOG_SYNCS,
  catalogTables,
  type CatalogDocument,
} from './catalog-sync';
import {
  catalogQuote,
  validateCatalog,
} from '../../database/migrations/support/catalog-relations-v1';
import {
  catalogCollections,
  catalogEditorSchema,
  catalogEntries,
  replaceCatalogEntries,
} from './catalog-editor-schema';
import { GameDataService, type GameDataDomain } from './game-data.service';
import { GameDataChangeLogService } from './game-data-change-log.service';
@Injectable()
export class CatalogEditorService {
  constructor(
    private db: DataSource,
    private data: GameDataService,
    private log: GameDataChangeLogService,
  ) {}
  private sync(domain: string) {
    const sync = CATALOG_SYNCS.find((s) => s.domain === domain);
    if (!sync) throw new NotFoundException('Unbekannter Bereich');
    return sync;
  }
  private collection(domain: string, collection: string) {
    this.sync(domain);
    const found = catalogCollections(domain).find((c) => c.key === collection);
    if (!found) throw new NotFoundException('Unbekannte Sammlung');
    return found;
  }
  async schema() {
    return this.db.transaction('REPEATABLE READ', async (m) => {
      const docs: Record<string, CatalogDocument> = {};
      for (const sync of CATALOG_SYNCS) docs[sync.domain] = await sync.read(m);
      const schema = catalogEditorSchema(docs);
      const classes: { key: string; name: string }[] = await m.query(
        'SELECT key,name FROM ship_class_defs ORDER BY name',
      );
      const modules: { name: string }[] = await m.query(
        'SELECT name FROM module_defs ORDER BY name',
      );
      schema.references.shipClasses = classes.map((row) => ({
        value: row.key,
        label: row.name,
      }));
      schema.references.modules = modules.map((row) => ({
        value: row.name,
        label: row.name,
      }));
      return schema;
    });
  }
  async list(domain: string, collection: string) {
    this.collection(domain, collection);
    return this.db.transaction('REPEATABLE READ', async (m) =>
      catalogEntries(domain, collection, await this.sync(domain).read(m)),
    );
  }
  async reorder(admin: number, domain: string, collection: string, body: unknown): Promise<void> {
    const config = this.collection(domain, collection), sync = this.sync(domain);
    if (!config.orderable) throw new BadRequestException('Diese Sammlung hat keine veränderliche Reihenfolge');
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 1 || !Object.hasOwn(body, 'keys'))
      throw new BadRequestException('Vollständige Schlüsselliste erforderlich');
    const keys = (body as {keys: unknown}).keys;
    if (!Array.isArray(keys) || !keys.every(key => typeof key === 'string') || new Set(keys).size !== keys.length)
      throw new BadRequestException('Jeder Schlüssel muss genau einmal vorkommen');
    await this.db.transaction(async m => {
      await m.query(`LOCK TABLE ${CATALOG_SYNCS.flatMap(s => s.tables).map(catalogQuote).join(',')} IN SHARE ROW EXCLUSIVE MODE`);
      const doc = await sync.read(m), rows = catalogEntries(domain, collection, doc);
      const identity = (row: Record<string, unknown>) => JSON.stringify(config.keyFields.map(field => row[field]));
      const byKey = new Map(rows.map(row => [identity(row), row]));
      if (keys.length !== rows.length || keys.some(key => !byKey.has(key)))
        throw new BadRequestException('Reihenfolge muss genau den aktuellen Bestand enthalten');
      const after = keys.map((key, position) => ({...byKey.get(key)!, ...(config.keyFields.includes('_position') ? {_position: position} : {})}));
      replaceCatalogEntries(domain, collection, doc, after);
      await sync.import(m, doc);
      await this.log.record(m, admin, {domain, entityKey: `${collection}/order`, action: 'UPDATE', before: {entries: rows}, after: {entries: after}});
    });
    await this.data.reload(domain as GameDataDomain);
  }

  async change(
    admin: number,
    domain: string,
    collection: string,
    key: string | undefined,
    body: unknown,
  ) {
    const config = this.collection(domain, collection),
      sync = this.sync(domain);
    const action =
      key === undefined ? 'CREATE' : body === undefined ? 'DELETE' : 'UPDATE';
    if (
      action !== 'DELETE' &&
      (!body || typeof body !== 'object' || Array.isArray(body))
    )
      throw new BadRequestException('Strukturierte Spieldaten erforderlich');
    const input = body as Record<string, unknown>;
    const identity = (row: Record<string, unknown>) =>
      JSON.stringify(config.keyFields.map((field) => row[field]));
    const id = key ?? identity(input);
    if (key !== undefined && action !== 'DELETE' && identity(input) !== id)
      throw new BadRequestException('Schlüssel ist unveränderlich');
    try {
      await this.db.transaction(async (m) => {
        await m.query(
          `LOCK TABLE ${CATALOG_SYNCS.flatMap((s) => s.tables)
            .map(catalogQuote)
            .join(',')} IN SHARE ROW EXCLUSIVE MODE`,
        );
        const doc = await this.sync(domain).read(m),
          rows = catalogEntries(domain, collection, doc);
        const index = rows.findIndex((row) => identity(row) === id),
          before = index < 0 ? null : structuredClone(rows[index]);
        if (action === 'CREATE' && index >= 0)
          throw new ConflictException('Schlüssel bereits vergeben');
        if (action !== 'CREATE' && index < 0)
          throw new NotFoundException('Eintrag fehlt');
        if (action === 'DELETE') {
          const table = catalogTables(domain).find(
            (t) => t.path.length === 1 && t.path[0] === collection,
          );
          if (table) {
            const constraints: {
              source: string;
              columns: string[];
              targetColumns: string[];
            }[] = await m.query(
              `SELECT s.relname AS source,array_agg(a.attname::text ORDER BY k.n) AS columns,array_agg(b.attname::text ORDER BY k.n) AS "targetColumns" FROM pg_constraint c JOIN pg_class s ON s.oid=c.conrelid JOIN unnest(c.conkey,c.confkey) WITH ORDINALITY k(source,target,n) ON true JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.source JOIN pg_attribute b ON b.attrelid=c.confrelid AND b.attnum=k.target WHERE c.contype='f' AND c.confrelid=$1::regclass AND c.confdeltype IN ('a','r') GROUP BY c.oid,s.relname`,
              [table.name],
            );
            let count = 0;
            for (const ref of constraints)
              if (
                ref.targetColumns.every((key) => Object.hasOwn(before!, key))
              ) {
                const result = await m.query(
                  `SELECT count(*)::int AS count FROM ${catalogQuote(ref.source)} WHERE ${ref.columns.map((key, i) => catalogQuote(key) + '=$' + (i + 1)).join(' AND ')}`,
                  ref.targetColumns.map((key) => before![key]),
                );
                count += result[0].count;
              }
            if (count)
              throw new ConflictException(
                `Eintrag wird von ${count} gespeicherten Referenzen verwendet`,
              );
          }
          rows.splice(index, 1);
        } else rows[index < 0 ? rows.length : index] = input;
        try {
          replaceCatalogEntries(domain, collection, doc, rows);
          validateCatalog(
            domain,
            Object.fromEntries(
              Object.entries(doc).filter(
                ([k]) =>
                  !(
                    (domain === 'research' && k === 'roots') ||
                    (domain === 'field_rules' && k === 'surfaceTypes')
                  ),
              ),
            ),
          );
          if (domain === 'buildings' && (doc.buildings as Record<string,unknown>[]).some(row => typeof row.isRetired !== 'boolean')) throw new Error('Expliziter Gebäudestatus erforderlich');
          if (domain === 'surfaces') new SurfaceCatalog(doc as unknown as SurfaceCatalogDocument);
          this.validateBounds(doc);
          this.validateResearch(domain, doc);
        } catch (error) {
          throw new BadRequestException(
            error instanceof Error ? error.message : 'Ungültige Werte',
          );
        }
        await sync.import(m, doc);
        await this.log.record(m, admin, {
          domain,
          entityKey: `${collection}/${id}`,
          action,
          before,
          after: action === 'DELETE' ? null : input,
        });
      });
    } catch (error) {
      if (
        ['23503', '23505', '23514'].includes(
          (error as { code?: string }).code ?? '',
        )
      )
        throw new ConflictException(
          'Referenzkonflikt: Eintrag wird verwendet oder verletzt eine Katalogbedingung',
        );
      throw error;
    }
    await this.data.reload(domain as GameDataDomain);
  }
  private validateResearch(domain: string, doc: CatalogDocument): void {
    if (domain !== 'research') return;
    const techs = doc.technologies as {
      id: number;
      faction: string;
      dependencies: { type: string; techIds: number[] }[];
      shipReward?: {
        techId: number;
        faction: string;
        shipClassKey: string;
        moduleSelections: { slotId: string; commodityId: number }[];
      };
    }[];
    const byId = new Map(techs.map((t) => [t.id, t]));
    for (const tech of techs) {
      if (!['REBEL_ALLIANCE','GALACTIC_EMPIRE','SHARED'].includes(tech.faction)) throw new Error('Unbekannte Forschungsfraktion');
      for (const dep of tech.dependencies) {
        if (
          !['REQUIRE', 'REQUIRE_SOME', 'EXCLUDE'].includes(dep.type) ||
          !dep.techIds.length
        )
          throw new Error('Ungültige Forschungsabhängigkeit');
        for (const id of dep.techIds) {
          const target = byId.get(id);
          if (
            !target ||
            target.id === tech.id ||
            (target.faction !== tech.faction && target.faction !== 'SHARED')
          )
            throw new Error(
              'Unbekannte oder fraktionsfremde Forschungsabhängigkeit',
            );
        }
      }
      const reward = tech.shipReward;
      if (reward) {
        if (
          reward.techId !== tech.id ||
          reward.faction !== tech.faction ||
          !this.data.getShipClassDefByKey(reward.shipClassKey)
        )
          throw new Error('Ungültige Forschungsbelohnung');
        const slots =
          this.data.getShipClassSlotRuleForShipClass({
            key: reward.shipClassKey,
          })?.slots ?? [];
        if (
          new Set(reward.moduleSelections.map((r) => r.slotId)).size !==
            reward.moduleSelections.length ||
          reward.moduleSelections.some(
            (r) =>
              !slots.some((s) => s.slotId === r.slotId) ||
              !this.data.getCommodity(r.commodityId),
          )
        )
          throw new Error('Ungültige Belohnungsausrüstung');
      }
    }
    const visited = new Set<number>(),
      visiting = new Set<number>();
    const visit = (id: number): void => {
      if (visiting.has(id)) throw new Error('Zyklische Forschungsabhängigkeit');
      if (visited.has(id)) return;
      visiting.add(id);
      for (const dep of byId
        .get(id)!
        .dependencies.filter((d) => d.type !== 'EXCLUDE'))
        for (const target of dep.techIds) visit(target);
      visiting.delete(id);
      visited.add(id);
    };
    for (const tech of techs) visit(tech.id);
    const roots = doc.roots as { faction: string; techIds: number[] }[];
    if (
      !Array.isArray(roots) ||
      new Set(roots.map((r) => r.faction)).size !== roots.length
    )
      throw new Error('Ungültige Forschungswurzeln');
    for (const root of roots)
      if (
        root.techIds.some(
          (id) =>
            !byId.has(id) ||
            (byId.get(id)!.faction !== root.faction &&
              byId.get(id)!.faction !== 'SHARED'),
        )
      )
        throw new Error('Ungültige Fraktionswurzel');
  }
  private validateBounds(value: unknown, path: string[] = []): void {
    if (Array.isArray(value)) {
      for (const row of value) this.validateBounds(row, path);
      return;
    }
    if (value && typeof value === 'object') {
      for (const [key, entry] of Object.entries(value)) {
        if (typeof entry === 'number') {
          if (
            (/Id$/.test(key) || key === 'id' || key === 'classId') &&
            entry <= 0
          )
            throw new Error(`Positive SWU-ID erforderlich: ${key}`);
          if (
            [
              'duration',
              'buildTime',
              'energyCost',
              'density',
              'level',
              'minAmount',
              'maxAmount',
              'globalLimit',
              'colonyLimit',
              'integrity',
            ].includes(key) &&
            entry < 0
          )
            throw new Error(`Negativer Wert: ${key}`);
          if (
            key === 'amount' &&
            path.some((part) => ['costs', 'resourceCosts'].includes(part)) &&
            !path.includes('terraforming') &&
            entry <= 0
          )
            throw new Error('Materialkosten müssen positiv sein');
        }
        this.validateBounds(entry, [...path, key]);
      }
      const row = value as Record<string, unknown>;
      if (
        typeof row.minAmount === 'number' &&
        typeof row.maxAmount === 'number' &&
        row.minAmount > row.maxAmount
      )
        throw new Error('Vorkommen: Minimum über Maximum');
      if (
        typeof row.variance_min === 'number' &&
        typeof row.variance_max === 'number' &&
        row.variance_min > row.variance_max
      )
        throw new Error('Schaden: Minimum über Maximum');
      if (
        typeof row.min === 'number' &&
        typeof row.max === 'number' &&
        row.min > row.max
      )
        throw new Error('Minimum über Maximum');
    }
  }
}
