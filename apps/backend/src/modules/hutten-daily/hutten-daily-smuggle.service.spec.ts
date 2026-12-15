jest.mock('../alert-reaction/alert-reaction.service', () => ({ AlertReactionService: class AlertReactionService {} }));
jest.mock('../npc-fleet/npc-fleet.service', () => ({ NpcFleetService: class NpcFleetService {} }));
jest.mock('../auth/npc-account.service', () => ({ NpcKey: { REBEL_SUPPLY: 'REBEL_SUPPLY', EMPIRE_SUPPLY: 'EMPIRE_SUPPLY', HUTT_CARTEL: 'HUTT_CARTEL', PIRATES: 'PIRATES' } }));
jest.mock('../spacecraft/entities/spacecraft.entity', () => ({ AlertState: { RED: 'RED', GREEN: 'GREEN' } }));
jest.mock('../spacecraft/movement-reaction.port', () => ({ MOVEMENT_REACTIONS: 'MR' }));
jest.mock('./hutten-daily.service', () => ({ HUTTEN_DAILY_RANDOM: 'R', HuttenDailyService: class HuttenDailyService {} }));

import { enemySideOf } from './hutten-daily-enemy';
import { HuttenDailySmuggleService } from './hutten-daily-smuggle.service';
import { HUTTEN_ACTIVE_POOL, HUTTEN_DAILY_POOL } from './hutten-daily.pool';
import { formatEffectLines } from './hutten-daily.logic';

const smuggle = HUTTEN_DAILY_POOL.find((m) => m.key === 'spice-smuggle')!;

describe('Gegnerseite', () => {
  it('Imperium trifft auf Rebellen, Rebellen auf das Imperium', () => {
    expect(enemySideOf('GALACTIC_EMPIRE')).toMatchObject({ zone: 'REBEL', owner: 'REBEL_SUPPLY', fighterHullKey: 'REBEL_FIGHTER_X_WING' });
    expect(enemySideOf('REBEL_ALLIANCE')).toMatchObject({ zone: 'EMPIRE', owner: 'EMPIRE_SUPPLY', fighterHullKey: 'EMPIRE_FIGHTER_TIE_LN' });
  });
});

describe('Pool: Schwierigkeit und Verfügbarkeit', () => {
  it('nennt die Piratenaufträge schwer und sehr schwer', () => {
    const line = (key: string) => formatEffectLines(HUTTEN_DAILY_POOL.find((m) => m.key === key)!)[0];
    expect(line('hunt-pirate')).toBe('Schwere Mission, zur Erfüllung wird ein Kampfschiff benötigt.');
    expect(line('hunt-pirates')).toBe('Sehr schwere Mission, zur Erfüllung wird ein Kampfschiff benötigt.');
  });

  it('zieht beide Schmuggel-Aufträge', () => {
    const keys = HUTTEN_ACTIVE_POOL.map((m) => m.key);
    expect(keys).toContain('spice-smuggle');
    expect(keys).toContain('dangerous-spice-smuggle');
  });
});

describe('HuttenDailySmuggleService', () => {
  function setup(opts: { faction?: string; sectors?: any[]; rowsForSector?: any[][]; cargo?: number } = {}) {
    let call = 0;
    const repoRows: any[] = [];
    const repo = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('UPDATE hutten_daily_assignments')) return [[{ id: 1 }], 1];
        return repoRows.map((r) => ({ id: r.id }));
      }),
      findOneByOrFail: jest.fn(async () => repoRows[0]),
      save: jest.fn(async (r: any) => r),
    };
    const dataSource: any = {
      getRepository: () => repo,
      query: jest.fn(async (sql: string) => {
        if (sql.includes('SELECT faction FROM users')) return [{ faction: opts.faction ?? 'GALACTIC_EMPIRE' }];
        if (sql.includes('FROM galaxy_fields g JOIN layers')) return opts.sectors ?? [];
        if (sql.includes('FROM cargo_items')) return opts.cargo === 0 ? [] : [{ amount: opts.cargo ?? 1 }];
        const rows = opts.rowsForSector?.[Math.min(call, (opts.rowsForSector?.length ?? 1) - 1)] ?? [];
        call += 1;
        return rows;
      }),
    };
    let id = 200;
    const npcFleet = { spawnPrivateShip: jest.fn(async () => ({ id: (id += 1) })), removePublicNpcShip: jest.fn().mockResolvedValue(undefined) };
    const alertReaction = { afterTransition: jest.fn().mockResolvedValue({ reports: [], changedParticipants: true }) };
    const service = new HuttenDailySmuggleService(dataSource, npcFleet as any, alertReaction as any, [], () => 0.5);
    return { service, npcFleet, alertReaction, repoRows, dataSource };
  }

  it('wählt den Sektor im Gegnerraum (Imperium-Spieler: Rebellenzone) mit freiem Platz', async () => {
    const { service, dataSource } = setup({
      sectors: [{ layerId: 4, sx: 2, sy: 1, width: 48, height: 48, sectorSize: 12 }],
      rowsForSector: [[{ locationId: 5 }]],
    });
    const sector = await service.pickSector(7, smuggle);
    expect(sector).toEqual({ layerId: 4, sectorX: 2, sectorY: 1, number: 7 });
    expect(dataSource.query).toHaveBeenCalledWith(expect.stringContaining('galaxy_fields'), ['REBEL']);
  });

  it('liefert keinen Sektor ohne Platz im Gegnerraum und ignoriert andere Aufträge', async () => {
    const { service } = setup({ sectors: [{ layerId: 4, sx: 0, sy: 0, width: 48, height: 48, sectorSize: 12 }], rowsForSector: [[]] });
    expect(await service.pickSector(7, smuggle)).toBeNull();
    expect(await service.pickSector(7, HUTTEN_DAILY_POOL.find((m) => m.key === 'salvage')!)).toBeNull();
  });

  it('plant 3 bis 10 Jäger in Wellen', () => {
    const { service } = setup();
    const { chase } = service.start({} as any, smuggle) as any;
    const total = chase.plan.reduce((a: number, b: number) => a + b, 0);
    expect(total).toBeGreaterThanOrEqual(3);
    expect(total).toBeLessThanOrEqual(10);
    expect(chase.plan.length).toBeGreaterThanOrEqual(2);
    expect(chase.spawned).toBe(0);
  });

  const assignmentWith = (extra: object = {}) => ({
    id: 1, userId: 7, status: 'ACCEPTED',
    params: {
      courier: { shipId: 99, locationId: 11, commodityId: 800000394, handedOver: true, dealId: 3 },
      chase: { plan: [2, 3], spawned: 0, shipIds: [], ...extra },
    },
  });
  const context = { participants: [{ id: 24, userId: 7, locationId: 12 }] } as any;

  it('spawnt nach dem ersten Feld eine Welle roter Jäger der Gegenseite und löst den Kampf aus', async () => {
    const { service, npcFleet, alertReaction, repoRows } = setup();
    repoRows.push(assignmentWith());
    const outcome = await service.afterTransition(context);
    expect(npcFleet.spawnPrivateShip).toHaveBeenCalledTimes(2);
    expect(npcFleet.spawnPrivateShip).toHaveBeenCalledWith(
      expect.objectContaining({ owner: 'REBEL_SUPPLY', hullKey: 'REBEL_FIGHTER_X_WING', visibleTo: null, alert: 'RED', locationId: 12 }),
    );
    expect(alertReaction.afterTransition).toHaveBeenCalledWith(context);
    expect(outcome).toEqual({ reports: [], changedParticipants: true });
    expect(repoRows[0].params.chase.shipIds).toHaveLength(2);
  });

  it('spawnt nichts auf dem Treffpunkt selbst und nichts ohne die Ware', async () => {
    const atMeeting = setup();
    atMeeting.repoRows.push(assignmentWith());
    await atMeeting.service.afterTransition({ participants: [{ id: 24, userId: 7, locationId: 11 }] } as any);
    expect(atMeeting.npcFleet.spawnPrivateShip).not.toHaveBeenCalled();

    const noCargo = setup({ cargo: 0 });
    noCargo.repoRows.push(assignmentWith());
    await noCargo.service.afterTransition(context);
    expect(noCargo.npcFleet.spawnPrivateShip).not.toHaveBeenCalled();
  });

  it('räumt die Jäger der Gegenseite ab', async () => {
    const { service, npcFleet } = setup();
    await service.cleanup(assignmentWith({ shipIds: [201, 202] }) as any);
    expect(npcFleet.removePublicNpcShip).toHaveBeenCalledWith(201, 'REBEL_SUPPLY');
    expect(npcFleet.removePublicNpcShip).toHaveBeenCalledWith(202, 'REBEL_SUPPLY');
  });
});
