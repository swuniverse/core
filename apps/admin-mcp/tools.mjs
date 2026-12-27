import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import pg from 'pg';
import { readFileSync } from 'node:fs';
import { analyze, gridFor, MapError } from './analysis.mjs';
const fields = readFileSync(new URL('./map.sql', import.meta.url), 'utf8');
const version = '0.4.0';
const id = z.int().positive().max(2147483647);
const point = z.object({ x: z.int32(), y: z.int32() });
const page = {
  offset: z.int32().nonnegative().default(0),
  limit: id.max(500).default(100),
};
const layer = { layerId: id };
const metadata =
  'id,name,width,height,"sectorSize","isDefault","isNoobzone","isHidden","isFinished"';
// Module eines Bauplans oder einer Standardbestückung zu einer Liste von Waren-IDs auflösen.
const modulesOf = (source) =>
  `(SELECT coalesce(json_agg(json_build_object('moduleType',i."moduleType",'level',o."moduleLevel",'slot',o."shipyardType") ORDER BY m.position),'[]'::json)
    FROM (${source}) m LEFT JOIN fabrication_outputs o ON o."outputCommodityId"=m."commodityId"
    LEFT JOIN LATERAL (SELECT "moduleType" FROM fabrication_items f WHERE f."outputCommodityId"=m."commodityId" ORDER BY "sortOrder" LIMIT 1) i ON true)`;
async function loadGrid(query, layerId) {
  const [bounds] = await query(
    'SELECT min(cx) minx,min(cy) miny,max(cx) maxx,max(cy) maxy FROM galaxy_fields WHERE "layerId"=$1',
    [layerId],
  );
  const grid = gridFor(bounds);
  const rows = await query(
    'SELECT cy,array_agg(cx) xs FROM galaxy_fields WHERE "layerId"=$1 AND "isPassable" GROUP BY cy',
    [layerId],
  );
  for (const { cy, xs } of rows)
    for (const x of xs) grid.open[grid.index({ x, y: cy })] = 1;
  return grid;
}
export function createServer(database = process.env.SWU_MCP_READER_URL) {
  const server = new McpServer({ name: 'swu-analyst', version });
  function register(name, description, inputSchema, run) {
    server.registerTool(
      name,
      { description, inputSchema, annotations: { readOnlyHint: true } },
      async (args) => {
        const reply = (value, isError = false) => ({
          content: [{ type: 'text', text: JSON.stringify(value) }],
          isError,
        });
        if (!database) return reply('SWU_MCP_READER_URL fehlt', true);
        const client = new pg.Client({
          ...(typeof database === 'string'
            ? { connectionString: database }
            : database),
          connectionTimeoutMillis: 3000,
        });
        const query = async (sql, params = []) =>
          (await client.query(sql, params)).rows;
        try {
          await client.connect();
          await query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
          await query("SET LOCAL statement_timeout = '10s'");
          let info;
          if (args.layerId) {
            [info] = await query(
              'SELECT ' + metadata + ' FROM layers WHERE id=$1',
              [args.layerId],
            );
            if (!info) throw new MapError('Unbekannte Ebene');
          }
          const result = await run(query, args, info);
          await query('COMMIT');
          return reply(result);
        } catch (e) {
          return reply(
            e instanceof MapError
              ? e.message
              : e.code === '57014'
                ? 'Zeitlimit der Kartenabfrage erreicht'
                : 'Abfrage fehlgeschlagen. Verbindung, Schema und Leserechte prüfen.',
            true,
          );
        } finally {
          await client.end();
        }
      },
    );
  }
  register(
    'get_server_version',
    'Release des MCP-Containers und MCP-Version.',
    {},
    () => ({
      release: process.env.SWU_RELEASE_ID || null,
      mcpVersion: version,
    }),
  );
  register(
    'list_map_layers',
    'Ebenen, Abmessungen, Status und Belegung.',
    {},
    (q) =>
      q(
        'SELECT ' +
          metadata +
          ', (SELECT count(*)::int FROM galaxy_fields g WHERE g."layerId"=layers.id) fields FROM layers ORDER BY id',
      ),
  );
  register(
    'get_map_summary',
    'Felder, Systeme und Hafenfelder einer Ebene.',
    layer,
    async (q, { layerId }) =>
      (
        await q(
          fields +
            ' SELECT count(*)::int fields,count(system_id)::int systems,count(*) FILTER(WHERE neutral_port)::int "portFields" FROM fields',
          [layerId],
        )
      )[0],
  );
  register(
    'get_star_system',
    'Sternensystem mit Himmelskörpern (Typ 1 Planet, 2 Mond, 3 Asteroid).',
    { systemId: id },
    async (q, { systemId }) => {
      const [system] = await q(
        'SELECT id,name,cx,cy,"layerId","maxX","maxY","systemTypeId","landmarkCategory" FROM star_systems WHERE id=$1',
        [systemId],
      );
      if (!system) throw new MapError('Unbekanntes System');
      return {
        ...system,
        objects: await q(
          'SELECT id,name,"objectType","posX","posY","classId","isColonizable" FROM celestial_objects WHERE "systemId"=$1 ORDER BY id',
          [systemId],
        ),
      };
    },
  );
  register(
    'get_faction_zones',
    'Zonen nach Sektor (ab 0), Anzahl Felder und Systeme. Seitenweise.',
    { ...layer, ...page },
    (q, { layerId, limit, offset }, info) =>
      q(
        'SELECT (cx-1)/$2::int AS "sectorX",(cy-1)/$2::int AS "sectorY","factionZone", count(*)::int fields,count("starSystemId")::int systems FROM galaxy_fields WHERE "layerId"=$1 GROUP BY 1,2,3 ORDER BY 2,1,3 LIMIT $3 OFFSET $4',
        [layerId, info.sectorSize, limit, offset],
      ),
  );
  register(
    'get_neutral_ports',
    'Neutrale Hafenstandorte auf der Galaxiekarte und in Systemen.',
    { ...layer, ...page },
    (q, { layerId, limit, offset }) =>
      q(
        fields +
          ' SELECT f.cx,f.cy,f.system_id,p.sx,p.sy FROM fields f JOIN ports p ON p.field_id=f.id OR p.system_id=f.system_id ORDER BY f.cy,f.cx,p.sy,p.sx LIMIT $2 OFFSET $3',
        [layerId, limit, offset],
      ),
  );
  register(
    'get_protected_zones',
    'M1-Ausschlüsse je System. Beide Startzonen werden vollständig geschützt.',
    { ...layer, ...page },
    async (q, { layerId, limit, offset }, info) => ({
      wholeLayer: info.isNoobzone,
      systems: await q(
        fields +
          ' SELECT system_id,cx,cy,"factionZone",neutral_port FROM fields WHERE system_id IS NOT NULL AND ($2 OR neutral_port OR "factionZone" NOT IN (\'CONTESTED\',\'NEUTRAL\')) ORDER BY system_id LIMIT $3 OFFSET $4',
        [layerId, info.isNoobzone, limit, offset],
      ),
    }),
  );
  register(
    'get_game_data',
    'Feldtypen, Waren und Schiffsklassen mit Flug- und Frachtwerten. Seitenweise je Katalog.',
    page,
    async (q, { limit, offset }) => ({
      warpdrivePerStep: 1,
      withTow: 2,
      commodities: await q(
        'SELECT id,name FROM commodity_defs ORDER BY id LIMIT $1 OFFSET $2',
        [limit, offset],
      ),
      shipClasses: await q(
        'SELECT key,name,"factionKey","cargoCapacity","warpdriveBase","sensorRangeBase" FROM ship_class_defs ORDER BY key LIMIT $1 OFFSET $2',
        [limit, offset],
      ),
      fieldTypes: await q(
        'SELECT id,key,name,passable,"energyCost",damage,"specialDamage","isSystem",category FROM galaxy_field_types ORDER BY id LIMIT $1 OFFSET $2',
        [limit, offset],
      ),
    }),
  );
  register(
    'calculate_route',
    'Kürzester orthogonaler Galaxieflug mit Wendepunkten und Hyperantriebskosten.',
    {
      ...layer,
      start: point,
      target: point,
      towing: z.boolean().default(false),
    },
    async (q, args) => {
      const result = (await loadGrid(q, args.layerId)).route(args);
      if (!result.reachable) return result;
      let { x, y } = args.start;
      const path = [];
      for (const stop of result.waypoints) {
        while (x !== stop.x || y !== stop.y) {
          x += Math.sign(stop.x - x);
          y += Math.sign(stop.y - y);
          path.push({ x, y });
        }
      }
      const fields = await q(
        `SELECT p.x,p.y,t.name,t."specialDamage",
        CASE WHEN t."energyCost"<>0 THEN t.damage ELSE 0 END AS "conditionalDamage",
        g.effects::json AS effects,t.effects::json AS "typeEffects"
        FROM jsonb_to_recordset($2::jsonb) p(x int,y int)
        JOIN galaxy_fields g ON g."layerId"=$1 AND g.cx=p.x AND g.cy=p.y
        JOIN galaxy_field_types t ON t.id=g."fieldTypeId"`,
        [args.layerId, JSON.stringify(path)],
      );
      const hazards = fields.filter(
        (r) =>
          r.specialDamage > 0 || r.effects?.length || r.typeEffects?.length,
      );
      return {
        ...result,
        scope:
          'Normalflug. Statische Warnungen ohne Kampfreaktionen oder Prüfung des konkreten Schiffs. Typ-Effekte sind Hinweise.',
        unknownFields: path.length - fields.length,
        conditionalDamageFields: fields.filter((r) => r.conditionalDamage > 0)
          .length,
        hazardCount: hazards.length,
        hazards: hazards.slice(0, 100),
      };
    },
  );
  register(
    'find_strategic_systems',
    'M1-Vorauswahl nach Entfernungsunterschied für beide Seiten.',
    {
      ...layer,
      rebel: point,
      empire: point,
      excludedSystemIds: z.array(id).max(10000).default([]),
    },
    async (q, args, info) => {
      if (info.isNoobzone) throw new MapError('Anfängerebene ist geschützt');
      for (const [zone, p] of [
        ['REBEL', args.rebel],
        ['EMPIRE', args.empire],
      ]) {
        const [r] = await q(
          'SELECT "factionZone" FROM galaxy_fields WHERE "layerId"=$1 AND cx=$2 AND cy=$3',
          [args.layerId, p.x, p.y],
        );
        if (r?.factionZone !== zone)
          throw new MapError('Startfeld prüfen: ' + zone);
      }
      return analyze(
        await loadGrid(q, args.layerId),
        await q(
          fields +
            ' SELECT f.*,s.name FROM fields f JOIN star_systems s ON s.id=f.system_id',
          [args.layerId],
        ),
        args,
      );
    },
  );
  register(
    'get_front_activity',
    'Fraktionen 1 Allianz, 2 Imperium. Aktiv seit 7 Tagen, ohne Admins, NPC und Urlaub. Gruppen unter drei Konten fehlen. Bereitschaft ist eine Schätzung.',
    { systemIds: z.array(id).min(1).max(100) },
    async (q, { systemIds }) => ({
      factions: await q(
        'SELECT * FROM swu_analytics.factions ORDER BY faction',
      ),
      systems: await q(
        'SELECT * FROM swu_analytics.systems WHERE system_id=ANY($1::int[]) ORDER BY system_id,faction,metric',
        [systemIds],
      ),
    }),
  );
  register(
    'get_combat_data',
    'Kampfformeln, Klassenfaktoren, Schildtyp-Modifikatoren (Prozent) und Torpedos mit erlaubten Schiffskategorien.',
    {},
    async (q) => {
      const [root] = await q('SELECT * FROM catalog_combat_root');
      if (!root) throw new MapError('Kampfkatalog ist leer');
      return {
        formulas: Object.fromEntries(
          Object.entries(root)
            .filter(([key]) => key.startsWith('formulas_'))
            .map(([key, value]) => [key.slice('formulas_'.length), value]),
        ),
        ionSystemsPriority: (
          await q(
            'SELECT _value FROM catalog_combat_formulas_ion_effects_systems_priority ORDER BY _position',
          )
        ).map((row) => row._value),
        shipCategoryFactors: await q(
          'SELECT "_mapKey" AS category,damage,speed,hull,evasion FROM catalog_combat_formulas_ship_class_modifiers ORDER BY _position',
        ),
        weaponShieldModifiers: await q(
          'SELECT "weaponFamily","shieldFamily",modifier FROM weapon_shield_modifiers ORDER BY _position',
        ),
        torpedoes: await q(
          `SELECT id,"commodityId",name,level,"damageType","baseDamage","criticalChance","hitFactor","hullDamageFactor","shieldDamageFactor",variance,"energyCost","productionAmount",
          (SELECT coalesce(json_agg(c._value ORDER BY c._position),'[]'::json) FROM "catalog_trade_torpedoes_torpedoes_compatibl_1cae29406c" c WHERE c._parent=t._key) AS "shipCategories"
          FROM torpedo_defs t ORDER BY _position`,
        ),
      };
    },
  );
  register(
    'get_ship_combat_stats',
    'Kampfwerte je Schiffs- und Stationsklasse ohne Module, erlaubte Modulstufen, Slots und Standardbestückung. Optional nach Kategorie (z. B. CORVETTE) oder key. Seitenweise.',
    {
      ...page,
      limit: id.max(100).default(20),
      category: z.string().max(64).optional(),
      key: z.string().max(64).optional(),
    },
    (q, { category, key, limit, offset }) =>
      q(
        `SELECT s.key,s.name,s.category,s.role,s."factionKey",s."sizeClass",s."buildMode",s."isNpc",
        s."hullBase",s."shieldBase",s."evadeBase",s."hitChanceBase",s."epsBase",s."batteryBase",s."reactorBase",
        s."torpedoStorageBase",s."shuttleSlots",s."crewMin",s."crewMax",r."moduleLevel",
        (SELECT json_object_agg(m."moduleType",json_build_object('level',m.level,'min',m.min,'max',m.max,'mandatory',m.mandatory) ORDER BY m."moduleType")
          FROM ship_rump_module_rules m WHERE m."shipClassKey"=s.key) AS "moduleRules",
        (SELECT json_object_agg(c."moduleCategory",c.slots ORDER BY c."moduleCategory")
          FROM (SELECT "moduleCategory",count(*)::int slots FROM ship_class_slots WHERE "shipClassKey"=s.key GROUP BY 1) c) AS slots,
        ${modulesOf('SELECT position,"commodityId" FROM ship_class_hangar_modules WHERE "shipClassKey"=s.key')} AS "hangarModules",
        ${modulesOf('SELECT position,"commodityId" FROM ship_class_station_modules WHERE "shipClassKey"=s.key')} AS "stationModules",
        (SELECT coalesce(json_agg(json_build_object('variant',b.variant,'modules',
          ${modulesOf(`SELECT e.position,(e.value->>'commodityId')::int AS "commodityId" FROM jsonb_array_elements(b."moduleSelections") WITH ORDINALITY e(value,position)`)}) ORDER BY b.id),'[]'::json)
          FROM admin_ship_buildplans b WHERE b."shipClassId"=s.id AND b."isStandard") AS "standardPlans"
        FROM ship_class_defs s LEFT JOIN ship_rumps r ON r."shipClassKey"=s.key
        WHERE ($3::text IS NULL OR s.category=$3) AND ($4::text IS NULL OR s.key=$4)
        ORDER BY s.key LIMIT $1 OFFSET $2`,
        [limit, offset, category ?? null, key ?? null],
      ),
  );
  register(
    'get_ship_modules',
    'Schiffsmodule mit Grundwerten für Stufe 1 (Waffen, Schilde, Panzerung, Antrieb usw.) und baubaren Stufen. Optional nach Kategorie, z. B. WEAPONS, SHIELDS oder HULL. Seitenweise.',
    { ...page, category: z.string().max(64).optional() },
    (q, { category, limit, offset }) =>
      q(
        `SELECT d.name,d.category,d."maxLevel",d."specialAbility",
        json_strip_nulls(to_json(p)) AS public,json_strip_nulls(to_json(v)) AS secret,
        (SELECT coalesce(json_agg(json_build_object('name',i."displayName",'commodityId',i."outputCommodityId",'level',o."moduleLevel",'slot',o."shipyardType",'faction',f.faction,
          'crew',t.crew,'energyCost',t."energyCost",'defaultFactor',t."defaultFactor",'upgradeFactor',t."upgradeFactor",'downgradeFactor',t."downgradeFactor") ORDER BY o."moduleLevel",i."sortOrder"),'[]'::json)
          FROM fabrication_items i LEFT JOIN fabrication_outputs o USING("outputCommodityId") LEFT JOIN module_stats t USING("outputCommodityId")
          LEFT JOIN fabrication_item_options f USING("itemKey") WHERE i."moduleType"=d.name) AS items
        FROM module_defs d
        LEFT JOIN (SELECT * FROM module_public_values) p ON p.name=d.name
        LEFT JOIN (SELECT * FROM module_secret_values) v ON v.name=d.name
        WHERE $3::text IS NULL OR d.category=$3
        ORDER BY d.category,d."sortOrder",d.name LIMIT $1 OFFSET $2`,
        [limit, offset, category ?? null],
      ),
  );
  return server;
}
