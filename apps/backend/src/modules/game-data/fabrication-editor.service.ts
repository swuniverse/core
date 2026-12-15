import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { GameDataChangeLogService } from './game-data-change-log.service';
import {
  FabricationItemDef,
  GameDataService,
  ModuleDef,
  ShipyardModuleStatsDef,
} from './game-data.service';
import {
  FabricationDocs,
  loadFabricationDocs,
  saveFabrication,
} from './fabrication-sync';
import {
  moduleFile,
  validateItem,
  validateModule,
  validateStats,
} from './fabrication-validation';
import { check, object } from './editor-fields';

function entries(docs: FabricationDocs) {
  return {
    modules: [...docs.modules.values()].flat(),
    items: docs.fabricationItems,
    stats: docs.moduleStats,
  };
}

type Entry = ModuleDef | FabricationItemDef | ShipyardModuleStatsDef;

@Injectable()
export class FabricationEditorService {
  constructor(
    private db: DataSource,
    private data: GameDataService,
    private log: GameDataChangeLogService,
  ) {}

  list() {
    return this.db.transaction('REPEATABLE READ', async (m) => {
      const result = entries(await loadFabricationDocs(m));
      return { ...result, stats: result.stats.map(stats => ({ ...stats,
        commodityName: this.data.getCommodity(stats.outputCommodityId)?.name ?? String(stats.outputCommodityId),
      })) };
    });
  }

  async change(
    admin: number,
    kind: string,
    key: string | undefined,
    body: unknown,
  ) {
    if (kind !== 'modules' && kind !== 'items' && kind !== 'stats')
      throw new NotFoundException();
    const action =
      key === undefined ? 'CREATE' : body === undefined ? 'DELETE' : 'UPDATE';
    const field =
      kind === 'modules'
        ? 'name'
        : kind === 'items'
          ? 'itemKey'
          : 'outputCommodityId';
    if (action !== 'DELETE') check(object(body), 'Daten');
    const raw = object(body) ? Reflect.get(body, field) : key;
    check(typeof raw === 'string' || typeof raw === 'number', field);
    const id = String(raw);
    check(id && (!object(body) || key === undefined || key === id), field);
    await this.db.transaction(async (m) => {
      await m.query(
        'LOCK TABLE fabrication_outputs, module_defs, fabrication_items, module_stats IN SHARE ROW EXCLUSIVE MODE',
      );
      const docs = await loadFabricationDocs(m);
      const rows: Entry[] = entries(docs)[kind];
      const index = rows.findIndex(
        (row) => String(Reflect.get(row, field)) === id,
      );
      const before = rows[index];
      if (action === 'CREATE' && before)
        throw new ConflictException('Schlüssel bereits vergeben');
      if (action !== 'CREATE' && !before) throw new NotFoundException();
      if (action === 'DELETE') {
        await this.remove(m, kind, before);
      } else {
        if (kind === 'modules') {
          const mod = body as ModuleDef;
          const previous = before as ModuleDef | undefined;
          validateModule(mod, previous);
          const target = docs.modules.get(moduleFile(mod.category));
          check(target, 'Kategorie');
          if (previous) {
            const original = docs.modules.get(moduleFile(previous.category));
            check(original && original.includes(previous), 'Modulkategorie');
            if (original !== target)
              original.splice(original.indexOf(previous), 1);
          }
          if (previous && target.includes(previous))
            target[target.indexOf(previous)] = mod;
          else target.push(mod);
        } else if (kind === 'items') {
          const item = body as FabricationItemDef;
          validateItem(item, this.data);
          check(
            !before ||
              (before as FabricationItemDef).outputCommodityId ===
                item.outputCommodityId,
            'Ausgabeware ist fest',
          );
          check(
            !docs.fabricationItems.some(
              (x) =>
                x !== before && x.outputCommodityId === item.outputCommodityId,
            ),
            'Ausgabeware bereits vergeben',
          );
          if (item.moduleType)
            check(
              entries(docs).modules.some((x) => x.name === item.moduleType),
              'Unbekanntes Modul',
            );
          docs.fabricationItems[index < 0 ? rows.length : index] = item;
          for (const stats of docs.moduleStats.filter(s => s.outputCommodityId === item.outputCommodityId)) {
            check(item.moduleLevel != null, 'Modulstufe');
            Object.assign(stats, { level: item.moduleLevel, shipyardType: item.shipyardType, shipyardGroup: item.shipyardGroup });
          }
        } else {
          const stats = body as ShipyardModuleStatsDef;
          validateStats(stats, this.data);
          docs.moduleStats[index < 0 ? rows.length : index] = stats;
          for (const item of docs.fabricationItems.filter(i => i.outputCommodityId === stats.outputCommodityId)) {
            Object.assign(item, { moduleLevel: stats.level, shipyardType: stats.shipyardType, shipyardGroup: stats.shipyardGroup });
            validateItem(item, this.data);
          }
        }
        if (kind === 'items' || kind === 'stats') {
          const outputCommodityId = (body as FabricationItemDef | ShipyardModuleStatsDef).outputCommodityId;
          const item = docs.fabricationItems.find(row => row.outputCommodityId === outputCommodityId);
          if (!item?.moduleType || item.shipyardType !== 'SPECIAL') {
            await m.query('LOCK TABLE ship_class_station_modules IN SHARE MODE');
            const [{ count }] = await m.query('SELECT count(*) FROM ship_class_station_modules WHERE "commodityId"=$1', [outputCommodityId]);
            if (Number(count)) throw new ConflictException(`${count} Stationsverweise benötigen ein einbaubares Spezialmodul`);
          }
        }
        await saveFabrication(m, docs);
      }
      await this.log.record(m, admin, {
        domain:
          kind === 'modules'
            ? 'module'
            : kind === 'items'
              ? 'fabrication_item'
              : 'module_stats',
        entityKey: id,
        action,
        before: before ? { ...before } : null,
        after: object(body) ? { ...body } : null,
      });
    });
    await this.data.reload('fabrication');
  }

  private async remove(m: EntityManager, kind: string, row: Entry) {
    const item = 'itemKey' in row ? row : undefined;
    const name = 'name' in row ? row.name : item?.moduleType;
    const commodity = 'outputCommodityId' in row ? row.outputCommodityId : null;
    await m.query(`LOCK TABLE spacecraft_modules, colony_ship_buildplans, colony_ship_build_queue,
      admin_ship_buildplans, colony_fabrication_queue, ship_class_build_costs,
      ship_class_hangar, ship_class_hangar_modules, ship_class_station_modules IN SHARE MODE`);
    const [{ total }] = await m.query(
      `SELECT
      (SELECT count(*) FROM spacecraft_modules WHERE "moduleType"=$1 AND ($4 OR level=$5)) +
      (SELECT count(*) FROM fabrication_items WHERE ($4 AND "moduleType"=$1) OR ($6 AND "outputCommodityId"=$2)) +
      (SELECT count(*) FROM colony_fabrication_queue WHERE "itemKey"=$3) +
      (SELECT count(*) FROM colony_ship_buildplans WHERE ($4 AND "moduleTypes" ? $1)
        OR "moduleCommodityIds" @> jsonb_build_array($2::int) OR "moduleSelections" @> $7::jsonb) +
      (SELECT count(*) FROM colony_ship_build_queue WHERE ($4 AND "moduleTypes" ? $1)
        OR "moduleCommodityIds" @> jsonb_build_array($2::int) OR "moduleSelections" @> $7::jsonb
        OR "buildSnapshot"->'modules' @> $7::jsonb) +
      (SELECT count(*) FROM admin_ship_buildplans WHERE "moduleSelections" @> $7::jsonb) +
      (SELECT count(*) FROM ship_class_build_costs WHERE "commodityId"=$2) +
      (SELECT count(*) FROM ship_class_station_modules WHERE "commodityId"=$2) +
      (SELECT count(*) FROM ship_class_hangar h WHERE h."defaultTorpedoCommodityId"=$2
        OR EXISTS (SELECT 1 FROM ship_class_hangar_modules hm
          WHERE hm."shipClassKey"=h."shipClassKey" AND hm."commodityId"=$2))
      AS total`,
      [
        name ?? null,
        commodity,
        item?.itemKey ?? null,
        kind === 'modules',
        item?.moduleLevel ?? 1,
        kind === 'stats',
        commodity === null
          ? null
          : JSON.stringify([{ commodityId: commodity }]),
      ],
    );
    const count =
      Number(total) +
      this.data
        .getTechTree()
        .filter((t) =>
          t.shipReward?.moduleSelections.some(
            (x) => x.commodityId === commodity,
          ),
        ).length;
    if (count)
      throw new ConflictException(`${count} Verweise verhindern das Löschen`);
    if (kind === 'modules')
      await m.query('DELETE FROM module_defs WHERE name=$1', [name]);
    else if (item)
      await m.query('DELETE FROM fabrication_items WHERE "itemKey"=$1', [
        item.itemKey,
      ]);
    else
      await m.query('DELETE FROM module_stats WHERE "outputCommodityId"=$1', [
        commodity,
      ]);
    if (commodity !== null)
      await m.query(`DELETE FROM fabrication_outputs o WHERE o."outputCommodityId"=$1
        AND NOT EXISTS (SELECT 1 FROM fabrication_items i WHERE i."outputCommodityId"=o."outputCommodityId")
        AND NOT EXISTS (SELECT 1 FROM module_stats s WHERE s."outputCommodityId"=o."outputCommodityId")`, [commodity]);
  }
}
