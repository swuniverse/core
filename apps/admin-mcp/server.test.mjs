import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { gridFor } from './analysis.mjs';
const args = {
  layerId: 1,
  rebel: { x: 1, y: 0 },
  empire: { x: 7, y: 0 },
  excludedSystemIds: [5],
};
test('Unpassierbare Felder trennen beide Seiten', () => {
  const grid = gridFor({ minx: 1, maxx: 3, miny: 1, maxy: 2 });
  const start = { x: 1, y: 1 },
    target = { x: 3, y: 1 };
  for (const p of [start, target]) grid.open[grid.index(p)] = 1;
  assert.equal(grid.route({ start, target }).reachable, false);
  for (const x of [1, 2, 3]) grid.open[grid.index({ x, y: 2 })] = 1;
  const path = grid.route({ start, target, towing: true });
  assert.equal(path.warpdrive, 8);
  assert.deepEqual(path.waypoints, [{ x: 1, y: 2 }, { x: 3, y: 2 }, target]);
  assert.throws(
    () => grid.route({ start, target: { x: 4, y: 1 } }),
    /Zielfeld/,
  );
});
async function connect(t, url) {
  const c = new Client({ name: 'test', version: '1' });
  await c.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ['server.mjs'],
      env: { SWU_MCP_READER_URL: url },
    }),
  );
  t.after(() => c.close());
  return c;
}
test('Vierzehn Lesetools, kein impliziter DB-Zugriff', async (t) => {
  const c = await connect(t, '');
  const { tools } = await c.listTools();
  assert.equal(tools.length, 14);
  assert.ok(tools.every((tool) => tool.annotations.readOnlyHint));
  assert.ok(
    (await c.callTool({ name: 'get_map_summary', arguments: { layerId: 1 } }))
      .isError,
  );
});
const url = process.env.SWU_TEST_URL;
test('Postgres über MCP mit Testkarte', { skip: !url }, async (t) => {
  const c = await connect(t, url);
  async function call(name, params) {
    const result = await c.callTool({ name, arguments: params });
    assert.ok(!result.isError, result.content[0].text);
    return JSON.parse(result.content[0].text);
  }
  assert.deepEqual(await call('get_map_summary', { layerId: 1 }), {
    fields: 7,
    systems: 7,
    portFields: 1,
  });
  assert.equal((await call('list_map_layers', {})).length, 3);
  assert.equal((await call('get_server_version', {})).mcpVersion, '0.4.0');
  assert.equal((await call('get_game_data', {})).fieldTypes[0].key, 'TEST');
  assert.equal(
    (await call('get_star_system', { systemId: 4 })).objects[0].name,
    'Testplanet',
  );
  assert.equal(
    (await call('get_neutral_ports', { layerId: 1 }))[0].system_id,
    3,
  );
  assert.equal(
    (await call('get_protected_zones', { layerId: 1 })).systems.length,
    3,
  );
  assert.equal((await call('get_faction_zones', { layerId: 1 })).length, 3);
  assert.equal((await call('get_map_summary', { layerId: 2 })).fields, 105000);
  assert.equal((await call('get_map_summary', { layerId: 3 })).fields, 0);
  assert.equal(
    (
      await call('calculate_route', {
        layerId: 2,
        start: { x: 1, y: 1 },
        target: { x: 350, y: 300 },
      })
    ).steps,
    648,
  );
  assert.match(
    (
      await c.callTool({
        name: 'find_strategic_systems',
        arguments: { ...args, layerId: 2 },
      })
    ).content[0].text,
    /geschützt/,
  );
  const activity = await call('get_front_activity', { systemIds: [1, 4] });
  assert.equal(activity.factions.length, 1);
  assert.equal(activity.factions[0].ready, 3);
  assert.equal(activity.factions[0].charged_78, 0);
  assert.equal(activity.systems.length, 3);
  const route = await call('calculate_route', {
    layerId: 1,
    start: args.rebel,
    target: args.empire,
  });
  assert.deepEqual(route.hazards[0].effects, ['WARPDRIVE_LEAK']);
  const result = await call('find_strategic_systems', args);
  assert.deepEqual(
    result.candidates.map((r) => r.id),
    [4, 2, 6],
  );
  assert.deepEqual(result.rejected, { zone: 2, port: 1, excluded: 1 });
  const combat = await call('get_combat_data', {});
  assert.deepEqual(combat.formulas, { damage_level_scaling: 0.2 });
  assert.equal(combat.shipCategoryFactors[0].damage, 2.5);
  assert.equal(combat.weaponShieldModifiers[0].modifier, 120);
  assert.equal(combat.torpedoes[0].baseDamage, 90);
  assert.deepEqual(combat.torpedoes[0].shipCategories, ['FIGHTER', 'CORVETTE']);
  const [ship] = await call('get_ship_combat_stats', { category: 'CORVETTE' });
  assert.equal(ship.hullBase, 464);
  assert.equal(ship.moduleLevel, 2);
  assert.equal(ship.moduleRules.ENERGY_WEAPON.max, 3);
  assert.deepEqual(ship.slots, { ENERGY_WEAPON: 2 });
  assert.deepEqual(ship.stationModules, []);
  assert.deepEqual(ship.standardPlans, [
    {
      variant: null,
      modules: [{ moduleType: 'Testlaser', level: 2, slot: 'ENERGY_WEAPON' }],
    },
  ]);
  assert.deepEqual(
    await call('get_ship_combat_stats', { key: 'UNBEKANNT' }),
    [],
  );
  const modules = await call('get_ship_modules', { category: 'WEAPONS' });
  assert.equal(modules.length, 1);
  assert.equal(modules[0].secret.baseDamage, 25);
  assert.ok(!('baseShieldStrength' in modules[0].secret));
  assert.deepEqual(
    modules[0].items.map((item) => [item.level, item.faction]),
    [
      [1, 'REBEL_ALLIANCE'],
      [2, null],
    ],
  );
  assert.equal((await call('get_ship_modules', {})).length, 2);
});
