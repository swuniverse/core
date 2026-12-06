jest.mock('../alert-reaction/alert-reaction.service', () => ({ AlertReactionService: class AlertReactionService {}, COMBAT_RELATIONS: ['modules'] }));
jest.mock('../spacecraft/entities/spacecraft.entity', () => ({ Spacecraft: class Spacecraft {} }));
jest.mock('./hutten-daily-escort.service', () => ({ HuttenDailyEscortService: class HuttenDailyEscortService {} }));

import { affordableFields, lastPassableIndex, pathTowards } from './hutten-daily-chase';
import { HuttenDailyChaseService } from './hutten-daily-chase.service';

describe('Wegberechnung der Verfolger', () => {
  it('geht erst waagerecht, dann senkrecht, höchstens so weit wie erlaubt', () => {
    expect(pathTowards({ x: 1, y: 1 }, { x: 3, y: 2 }, 9)).toEqual([{ x: 2, y: 1 }, { x: 3, y: 1 }, { x: 3, y: 2 }]);
    expect(pathTowards({ x: 5, y: 5 }, { x: 1, y: 5 }, 2)).toEqual([{ x: 4, y: 5 }, { x: 3, y: 5 }]);
    expect(pathTowards({ x: 2, y: 2 }, { x: 2, y: 2 }, 9)).toEqual([]);
    expect(pathTowards({ x: 1, y: 1 }, { x: 30, y: 1 }, 9)).toHaveLength(9);
  });

  it('begrenzt durch Energie: höchstens 9 Felder, solange die Energie reicht', () => {
    expect(affordableFields(100, 2)).toBe(9);
    expect(affordableFields(11, 2)).toBe(5);
    expect(affordableFields(1, 2)).toBe(0);
    expect(affordableFields(0, 2)).toBe(0);
  });

  it('wählt die weiteste begehbare Stelle', () => {
    expect(lastPassableIndex([true, true, false, true])).toBe(3);
    expect(lastPassableIndex([true, false, false])).toBe(0);
    expect(lastPassableIndex([false, false])).toBe(-1);
  });
});

describe('HuttenDailyChaseService', () => {
  /** Hyperraum als Gitter; jedes Feld hat die Ortsnummer x*100+y und ist begehbar. */
  function setup(opts: { hunter?: Partial<{ locationId: number; energy: number; cost: number }>; target?: number; blocked?: number[]; params?: object }) {
    const targetLoc = opts.target ?? 2010; // (20|10)
    const hunter = { id: 7, locationId: 1010, energy: 100, cost: 2, ...opts.hunter };
    const updates: any[] = [];
    const row: any = { id: 1, status: 'ACCEPTED', userId: 5, params: opts.params ?? { courier: { handedOver: true }, chase: { plan: [1], spawned: 1, shipIds: [7], targetShipId: 24 } } };
    const coord = (loc: number) => ({ x: Math.floor(loc / 100), y: loc % 100 });
    const dataSource: any = {
      getRepository: (entity: any) => (entity?.name === 'Spacecraft' ? { findOne: jest.fn(async () => ({ id: 24, userId: 5 })) } : { findOneBy: jest.fn(async () => row) }),
      query: jest.fn(async (sql: string, params: any[]) => {
        if (sql.includes("status = 'ACCEPTED' AND (params ?")) return [{ id: 1 }];
        if (sql.includes('SELECT "locationId" FROM spacecraft WHERE id = $1')) return [{ locationId: targetLoc }];
        if (sql.includes('FROM spacecraft s JOIN ship_class_defs')) return [hunter];
        if (sql.includes('FROM space_locations l\n       LEFT JOIN galaxy_fields g')) {
          const c = coord(params[0]);
          return [{ gfid: params[0], glayer: 4, gx: c.x, gy: c.y, sfid: null }];
        }
        if (sql.includes('JOIN galaxy_field_types')) {
          const loc = params[1] * 100 + params[2];
          return [{ id: loc, passable: !(opts.blocked ?? []).includes(loc) }];
        }
        if (sql.includes('UPDATE spacecraft SET "locationId"')) updates.push(params);
        return [];
      }),
    };
    const alertReaction = { afterTransition: jest.fn().mockResolvedValue(undefined) };
    const escort = { fightFreighter: jest.fn().mockResolvedValue(undefined) };
    const service = new HuttenDailyChaseService(dataSource, alertReaction as any, escort as any);
    return { service, updates, alertReaction, escort };
  }

  it('bewegt den Jäger höchstens 9 Felder auf das Ziel zu und zieht Energie ab', async () => {
    const { service, updates, alertReaction } = setup({});
    expect(await service.run()).toBe(1);
    expect(updates).toEqual([[7, 1910, 18]]); // (10|10) → (19|10): 9 Felder, 9 × 2 Energie
    expect(alertReaction.afterTransition).not.toHaveBeenCalled();
  });

  it('die Energie begrenzt die Strecke, ohne Energie bleibt er stehen', async () => {
    const low = setup({ hunter: { energy: 7 } });
    await low.service.run();
    expect(low.updates).toEqual([[7, 1310, 6]]); // 3 Felder
    const empty = setup({ hunter: { energy: 1 } });
    await empty.service.run();
    expect(empty.updates).toEqual([]);
  });

  it('bleibt vor einem unbegehbaren Feld stehen', async () => {
    const { service, updates } = setup({ blocked: [1210, 1310, 1410, 1510, 1610, 1710, 1810, 1910] });
    await service.run();
    expect(updates).toEqual([[7, 1110, 2]]);
  });

  it('greift an, sobald er das Feld des Ziels erreicht', async () => {
    const { service, alertReaction } = setup({ hunter: { locationId: 1710 } });
    await service.run();
    expect(alertReaction.afterTransition).toHaveBeenCalledTimes(1);
    const context = alertReaction.afterTransition.mock.calls[0][0];
    expect(context).toMatchObject({ scope: 'GALAXY', coordinate: { x: 20, y: 10 }, leader: { id: 24 } });
  });

  it('Piraten des Geleitschutzes: Kampf gegen den Frachter statt gegen den Spieler', async () => {
    const { service, alertReaction, escort } = setup({
      params: { escort: { joined: true, arrived: false, freighterId: 50, pirates: { shipIds: [7] } } },
      hunter: { locationId: 1710 },
    });
    await service.run();
    expect(escort.fightFreighter).toHaveBeenCalledWith(1);
    expect(alertReaction.afterTransition).not.toHaveBeenCalled();
  });

  it('tut nichts ohne Verfolger oder ohne ausgelöste Verfolgung', async () => {
    const { service, updates } = setup({ params: { courier: { handedOver: false }, chase: { plan: [1], spawned: 0, shipIds: [], targetShipId: null } } });
    expect(await service.run()).toBe(0);
    expect(updates).toEqual([]);
  });
});
