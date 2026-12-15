import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import type { AdminGameDataReferences } from '@swuniverse/shared';
import { GameDataChangeLogService } from './game-data-change-log.service';
import {
  GameDataService,
  ShipClassYamlDef,
  HangarShipDef,
  ShipClassSlotRuleDef,
} from './game-data.service';
import {
  importClassRumps,
  importClassHangars,
  importClassLayouts,
  importShipBuilding,
  loadShipBuildingDocs,
  ShipBuildingDocs,
} from './ship-building-sync';
import {
  EditorRump,
  validateClass,
  validateRump,
  validateHangar,
  validateLayout,
} from './ship-editor-validation';

function editorData(d: ShipBuildingDocs) {
  const ids = new Set(
    [
      ...d.rumpStats,
      ...d.rumpCrewPositions,
      ...d.rumpModuleRules,
      ...d.rumpSpecials,
    ].map((r) => r.shipClassKey),
  );
  const rumps: EditorRump[] = Array.from(ids, (shipClassKey) => {
    const matches = (row: { shipClassKey: string }) =>
      row.shipClassKey === shipClassKey;
    const stats = d.rumpStats.find(matches);
    return {
      shipClassKey,
      ...(stats && {
        ...stats,
      }),
      positions: d.rumpCrewPositions.find(matches)?.positions ?? {},
      moduleRules: d.rumpModuleRules.find(matches)?.moduleRules ?? {},
      fullyLoadedStart: d.rumpSpecials.some(matches),
    };
  });
  return {
    rumps,
    classes: d.shipClasses,
    layouts: d.shipClassSlotRules,
    hangar: d.hangarShips,
  };
}

function replaceRump(d: ShipBuildingDocs, r: EditorRump) {
  const { positions, moduleRules, fullyLoadedStart, ...values } = r;
  const { shipClassKey } = values;
  const other = (row: { shipClassKey: string }) =>
    row.shipClassKey !== shipClassKey;
  const index = d.rumpStats.findIndex((x) => x.shipClassKey === shipClassKey);
  if ('moduleLevel' in values) {
    d.rumpStats.splice(index < 0 ? d.rumpStats.length : index, 1, values);
  } else if (index >= 0) throw new BadRequestException('Basiswerte fehlen');
  d.rumpCrewPositions = [
    ...d.rumpCrewPositions.filter(other),
    { shipClassKey, positions },
  ];
  d.rumpModuleRules = [
    ...d.rumpModuleRules.filter(other),
    { shipClassKey, moduleRules },
  ];
  d.rumpSpecials = d.rumpSpecials.filter(other);
  if (fullyLoadedStart) d.rumpSpecials.push({ shipClassKey, fullyLoadedStart });
}

@Injectable()
export class ShipEditorService {
  constructor(
    private db: DataSource,
    private data: GameDataService,
    private log: GameDataChangeLogService,
  ) {}

  list() {
    return this.db.transaction('REPEATABLE READ', async (m) =>
      editorData(await loadShipBuildingDocs(m)),
    );
  }

  async references(): Promise<AdminGameDataReferences> {
    const named = <T extends { id: number; name: string }>(rows: T[]) =>
      rows
        .map(({ id, name }) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
    const factions: AdminGameDataReferences['factions'] = await this.db.query(
      'SELECT id,key,name FROM factions ORDER BY name,key',
    );
    return {
      commodities: named(this.data.getAllCommodities()),
      shipClasses: this.data
        .getShipClassDefs()
        .map(({ key, name }) => ({ key, name }))
        .sort(
          (a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key),
        ),
      modules: this.data
        .getAllModules()
        .map(({ name }) => ({ name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      moduleOutputs: this.data
        .getAllFabricationItems()
        .flatMap((item) =>
          item.moduleType && item.shipyardType && item.moduleLevel != null
            ? [
                {
                  commodityId: item.outputCommodityId,
                  name: item.displayName,
                  shipyardType: item.shipyardType,
                  moduleLevel: item.moduleLevel,
                },
              ]
            : [],
        )
        .sort(
          (a, b) =>
            a.name.localeCompare(b.name) || a.commodityId - b.commodityId,
        ),
      technologies: this.data
        .getTechTree()
        .map(({ id, name, faction }) => ({ id, name, faction }))
        .sort(
          (a, b) =>
            a.name.localeCompare(b.name) ||
            a.faction.localeCompare(b.faction) ||
            a.id - b.id,
        ),
      buildingFunctions: named(this.data.getAllBuildingFunctions()),
      buildings: named(this.data.getAllBuildings()),
      factions,
      torpedoCommodities: this.data
        .getAllTorpedoTypes()
        .map(({ commodityId, name }) => ({ commodityId, name }))
        .sort(
          (a, b) =>
            a.name.localeCompare(b.name) || a.commodityId - b.commodityId,
        ),
    };
  }

  async change(
    admin: number,
    kind: string,
    key: string | undefined,
    body: unknown,
  ) {
    if (kind === 'layouts' || kind === 'hangar')
      return this.changeEquipment(admin, kind, key, body);
    if (kind !== 'rumps' && kind !== 'classes') throw new NotFoundException();
    const rump = kind === 'rumps';
    const action =
      key === undefined ? 'CREATE' : body === undefined ? 'DELETE' : 'UPDATE';
    if (action !== 'DELETE') {
      if (rump) validateRump(body as EditorRump);
      else validateClass(body as ShipClassYamlDef, this.data);
    }
    const id =
      body === undefined
        ? key
        : rump
          ? String((body as EditorRump).shipClassKey)
          : (body as ShipClassYamlDef).key;
    if (!id || (key !== undefined && key !== id))
      throw new BadRequestException('Schlüssel nicht änderbar');
    await this.db.transaction(async (m) => {
      await m.query(
        'LOCK TABLE ship_class_defs, ship_rumps IN SHARE ROW EXCLUSIVE MODE',
      );
      const docs = await loadShipBuildingDocs(m);
      const current = editorData(docs);
      const before = rump
        ? current.rumps.find((r) => String(r.shipClassKey) === id)
        : current.classes.find((c) => c.key === id);
      if (action === 'CREATE') {
        if (rump && !current.classes.some((c) => c.key === id))
          throw new BadRequestException('Unbekannte Schiffsklasse');
        const exists = await m.query(
          rump
            ? 'SELECT 1 FROM ship_rumps WHERE "shipClassKey"=$1'
            : 'SELECT 1 FROM ship_class_defs WHERE key=$1',
          [id],
        );
        if (exists.length)
          throw new ConflictException('Schlüssel bereits vergeben');
      } else if (!before) throw new NotFoundException();
      if (action === 'DELETE') {
        await this.remove(m, rump, id);
      } else {
        if (rump) {
          replaceRump(docs, body as EditorRump);
          const onlyClass = <T extends { shipClassKey: string }>(rows: T[]) =>
            rows.filter((row) => row.shipClassKey === id);
          await importClassRumps(m, {
            ...docs,
            rumpStats: onlyClass(docs.rumpStats),
            rumpCrewPositions: onlyClass(docs.rumpCrewPositions),
            rumpModuleRules: onlyClass(docs.rumpModuleRules),
            rumpSpecials: onlyClass(docs.rumpSpecials),
          });
        } else {
          const c = body as ShipClassYamlDef;
          if (c.station) {
            // Serialize catalog deletion with the new references and validate the committed DB values.
            await m.query(
              'LOCK TABLE fabrication_items, fabrication_outputs IN SHARE MODE',
            );
            for (const commodityId of c.station.specialModuleCommodityIds) {
              const [item] = await m.query(
                `SELECT 1 FROM fabrication_items i JOIN fabrication_outputs o USING ("outputCommodityId")
                WHERE i."outputCommodityId"=$1 AND i."moduleType" IS NOT NULL AND o."shipyardType"='SPECIAL'`,
                [commodityId],
              );
              if (!item)
                throw new BadRequestException(
                  `Stationsmodul fehlt: ${commodityId}`,
                );
            }
          }
          if (
            c.factionKey != null &&
            !(
              await m.query('SELECT 1 FROM factions WHERE key=$1', [
                c.factionKey,
              ])
            ).length
          )
            throw new BadRequestException('Unbekannte Fraktion');
          await m.query(
            'SELECT id FROM ship_class_defs WHERE key=$1 FOR UPDATE',
            [id],
          );
          const previous = current.classes.find(
            (definition) => definition.key === id,
          );
          if (
            previous &&
            [
              'crewMin',
              'crewMax',
              'hullBase',
              'shieldBase',
              'epsBase',
              'batteryBase',
              'warpdriveBase',
              'reactorBase',
              'cargoCapacity',
              'evadeBase',
              'sizeClass',
              'buildMode',
            ].some(
              (field) => Reflect.get(previous, field) !== Reflect.get(c, field),
            )
          ) {
            await m.query(
              'LOCK TABLE colony_ship_build_queue IN SHARE ROW EXCLUSIVE MODE',
            );
            const [{ count }] = await m.query(
              `SELECT count(*) FROM colony_ship_build_queue q
              JOIN ship_class_defs c ON c.id=q."shipClassId"
              WHERE c.key=$1 AND q.status IN ('QUEUED','PAUSED')`,
              [id],
            );
            if (Number(count))
              throw new ConflictException(
                `${count} laufende Aufträge verwenden die bisherigen Klassenbasiswerte`,
              );
          }
          const [{ position }] = await m.query(
            `SELECT COALESCE(
            (SELECT "sortOrder" FROM ship_class_defs WHERE key=$1),
            (SELECT COALESCE(max("sortOrder"), -1) + 1 FROM ship_class_defs)
          ) AS position`,
            [id],
          );
          await importShipBuilding(
            m,
            {
              shipClasses: [c],
              rumpStats: [],
              rumpCrewPositions: [],
              rumpSpecials: [],
              rumpModuleRules: [],
              shipClassSlotRules: [],
              hangarShips: [],
            },
            position,
          );
          await m.query(
            'UPDATE ship_class_defs SET "factionId"=NULL WHERE key=$1 AND "factionKey" IS NULL',
            [id],
          );
        }
      }
      await this.log.record(m, admin, {
        domain: rump ? 'rump' : 'ship_class',
        entityKey: id,
        action,
        before: before ? { ...before } : null,
        after: (body as Record<string, unknown>) ?? null,
      });
    });
    await this.data.reload('ship_building');
  }

  private async changeEquipment(
    admin: number,
    kind: 'layouts' | 'hangar',
    key: string | undefined,
    body: unknown,
  ) {
    if (body === undefined) {
      if (key === undefined) throw new BadRequestException('Daten fehlen');
      throw new ConflictException(
        'Slotlayout und Hangardaten bleiben der Klasse zugeordnet; ihre Listen können geleert werden',
      );
    }
    const next = body as HangarShipDef | ShipClassSlotRuleDef;
    if (kind === 'layouts') validateLayout(next as ShipClassSlotRuleDef);
    else validateHangar(next as HangarShipDef, this.data);
    const id = next.shipClassKey;
    if (key !== undefined && key !== id)
      throw new BadRequestException('Schlüssel nicht änderbar');
    await this.db.transaction(async (m) => {
      await m.query(
        'LOCK TABLE ship_class_defs, ship_rumps IN SHARE ROW EXCLUSIVE MODE',
      );
      const docs = await loadShipBuildingDocs(m);
      if (!docs.shipClasses.some((c) => c.key === id))
        throw new NotFoundException('Schiffsklasse fehlt');
      await m.query('SELECT id FROM ship_class_defs WHERE key=$1 FOR UPDATE', [
        id,
      ]);
      const before = (
        kind === 'layouts' ? docs.shipClassSlotRules : docs.hangarShips
      ).find((row) => row.shipClassKey === id);
      if (key === undefined && before)
        throw new ConflictException('Schlüssel bereits vergeben');
      if (key !== undefined && !before) throw new NotFoundException();
      if (kind === 'layouts') {
        const layout = next as ShipClassSlotRuleDef;
        const invalid =
          (before as ShipClassSlotRuleDef | undefined)?.slots
            .filter(
              (slot) =>
                !layout.slots.some(
                  (nextSlot) =>
                    nextSlot.slotId === slot.slotId &&
                    nextSlot.moduleCategory === slot.moduleCategory,
                ),
            )
            .map((slot) => slot.slotId) ?? [];
        if (invalid.length) {
          await m.query(
            'LOCK TABLE admin_ship_buildplans, colony_ship_buildplans, colony_ship_build_queue, spacecraft_modules IN SHARE ROW EXCLUSIVE MODE',
          );
          const [{ count }] = await m.query(
            `
            WITH hull AS (SELECT id FROM ship_class_defs WHERE key=$1),
              layouts AS (
                SELECT to_jsonb(p) AS value FROM admin_ship_buildplans p WHERE p."shipClassId"=(SELECT id FROM hull)
                UNION ALL SELECT to_jsonb(p) FROM colony_ship_buildplans p WHERE p."shipClassId"=(SELECT id FROM hull)
                UNION ALL SELECT to_jsonb(q) FROM colony_ship_build_queue q WHERE q."shipClassId"=(SELECT id FROM hull) AND q.status IN ('QUEUED','PAUSED')
                UNION ALL SELECT to_jsonb(m) FROM spacecraft_modules m JOIN spacecraft s ON s.id=m."spacecraftId" WHERE s."shipClassId"=(SELECT id FROM hull)
              )
            SELECT count(*) FROM layouts l WHERE EXISTS (
              SELECT 1 FROM unnest($2::text[]) slot WHERE jsonb_path_exists(l.value, '$.**.slotId ? (@ == $slot)', jsonb_build_object('slot',slot))
            )`,
            [id, invalid],
          );
          if (Number(count))
            throw new ConflictException(
              `${count} bestehende Verweise verwenden die betroffenen Slots`,
            );
        }
        await importClassLayouts(m, [layout]);
      } else {
        if (
          docs.hangarShips.some(
            (h) =>
              h.shipClassKey !== id &&
              h.hangarCommodityId === (next as HangarShipDef).hangarCommodityId,
          )
        )
          throw new ConflictException(
            'Die Hangarware ist bereits einer anderen Klasse zugewiesen',
          );
        const hangars = [...docs.hangarShips];
        const i = hangars.findIndex((h) => h.shipClassKey === id);
        hangars.splice(
          i < 0 ? hangars.length : i,
          i < 0 ? 0 : 1,
          next as HangarShipDef,
        );
        await importClassHangars(m, hangars);
      }
      await this.log.record(m, admin, {
        domain: kind === 'layouts' ? 'ship_layout' : 'ship_hangar',
        entityKey: id,
        action: before ? 'UPDATE' : 'CREATE',
        before: before ? { ...before } : null,
        after: { ...next },
      });
    });
    await this.data.reload('ship_building');
  }

  private async remove(m: EntityManager, rump: boolean, key: string) {
    let count = 0;
    if (rump) {
      throw new ConflictException(
        'Der Klassenrumpf bleibt der Schiffsklasse zugeordnet',
      );
    } else {
      const [{ id }] = await m.query(
        'SELECT id FROM ship_class_defs WHERE key=$1',
        [key],
      );
      const refs: { tbl: string; col: string }[] =
        await m.query(`SELECT quote_ident(table_name) tbl,column_name col FROM information_schema.columns
        WHERE table_schema=current_schema() AND column_name IN ('shipClassId','shipClassKey') AND table_name NOT IN ('ship_class_build_costs','ship_rumps','ship_rump_module_rules','ship_rump_crew_positions',
          'ship_class_slot_rules','ship_class_slots','ship_class_hangar','ship_class_hangar_costs','ship_class_hangar_modules','ship_class_station_modules')
        ORDER BY table_name`);
      for (const { tbl, col } of refs) {
        await m.query(`LOCK TABLE ${tbl} IN SHARE MODE`);
        count += Number(
          (
            await m.query(`SELECT count(*) FROM ${tbl} WHERE "${col}"=$1`, [
              col === 'shipClassId' ? id : key,
            ])
          )[0].count,
        );
      }
      count += this.data
        .getTechTree()
        .filter((t) => t.shipReward?.shipClassKey === key).length;
      count += this.data
        .getAllFabricationItems()
        .filter((x) => x.allowedShipClassKeys?.includes(key)).length;
    }
    if (count)
      throw new ConflictException(`${count} Verweise verhindern das Löschen`);
    await m.query(
      rump
        ? 'DELETE FROM ship_rumps WHERE "shipClassKey"=$1'
        : 'DELETE FROM ship_class_defs WHERE key=$1',
      [key],
    );
  }
}
