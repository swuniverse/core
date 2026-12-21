import { MessageTargetKind } from '@swuniverse/shared';
import type { ResolvedStance } from '../alliance/relationship-resolver.service';
import {
  AlertState,
  SpacecraftOperatingMode,
  SpacecraftStatus,
  type Spacecraft,
} from '../spacecraft/entities/spacecraft.entity';
import type { MovementReaction, MovementReactionContext } from '../spacecraft/movement-reaction.port';
import { AlertReactionService, reactsToIncoming } from './alert-reaction.service';

type Stance = 'FRIEND' | 'NEUTRAL' | 'ENEMY';
const stance = (status: Stance): ResolvedStance =>
  ({ status, isFriend: status === 'FRIEND', isEnemy: status === 'ENEMY' }) as ResolvedStance;

const INCOMING = 1;
const LOCATION = 50;
const VACATION_LONG_AGO = new Date('2020-01-01T00:00:00.000Z');

function ship(id: number, userId: number, overrides: Partial<Spacecraft> = {}): Spacecraft {
  return {
    id,
    userId,
    name: `Schiff ${id}`,
    locationId: LOCATION,
    status: SpacecraftStatus.IDLE,
    operatingMode: SpacecraftOperatingMode.NORMAL,
    alertState: AlertState.GREEN,
    fleetId: null,
    runtimeSystems: {},
    user: { id: userId, vacationMode: false, vacationStartedAt: null },
    ...overrides,
  } as unknown as Spacecraft;
}

function createService(options: {
  ships: Spacecraft[];
  stances?: Record<number, Stance>;
  /** Stance of an alerted owner towards any other player than INCOMING, e.g. a towed ship's owner. */
  otherStances?: Record<number, Stance>;
  fleets?: Array<{ id: number; leaderId: number }>;
  destroyed?: number[] | ((call: number) => number[]);
  neutralPort?: boolean;
  lines?: Array<{ text: string; sourceId?: number; targetId?: number }>;
}) {
  const resolve = jest.fn(async (alertOwner: number, other: number) =>
    stance((other === INCOMING ? options.stances : options.otherStances)?.[alertOwner] ?? 'NEUTRAL'),
  );
  let calls = 0;
  const battle = jest.fn(async (input: { attackers: Spacecraft[]; defenders: Spacecraft[] }) => ({
    parties: {
      attacker: input.attackers.map((member) => ({ id: member.id, name: member.name, destroyed: false })),
      defender: input.defenders.map((member) => ({ id: member.id, name: member.name, destroyed: false })),
    },
    rounds: [{ number: 1, lines: options.lines ?? [] }],
    outcome: {
      winner: 'ATTACKER',
      destroyedShipIds:
        typeof options.destroyed === 'function' ? options.destroyed(++calls) : (options.destroyed ?? []),
    },
  }));
  const sendFromPlayer = jest.fn(async () => undefined);
  const sendSystem = jest.fn(async () => undefined);
  const registry: MovementReaction[] = [];
  const service = new AlertReactionService(
    registry,
    { find: jest.fn(async () => options.ships.map((entry) => ({ ...entry }))) } as never,
    { findBy: jest.fn(async () => options.fleets ?? []) } as never,
    { existsBy: jest.fn(async () => options.neutralPort ?? false) } as never,
    { resolve } as never,
    { resolve: battle } as never,
    { sendFromPlayer, sendSystem } as never,
  );
  return { service, resolve, battle, registry, sendFromPlayer, sendSystem };
}

function context(participants: Spacecraft[]): MovementReactionContext {
  return {
    scope: 'GALAXY',
    fieldId: 7,
    coordinate: { x: 2, y: 1 },
    leader: participants[0],
    participants,
  };
}

describe('reactsToIncoming', () => {
  it.each([
    [AlertState.GREEN, 'FRIEND', false],
    [AlertState.GREEN, 'NEUTRAL', false],
    [AlertState.GREEN, 'ENEMY', false],
    [AlertState.YELLOW, 'FRIEND', false],
    [AlertState.YELLOW, 'NEUTRAL', false],
    [AlertState.YELLOW, 'ENEMY', true],
    [AlertState.RED, 'FRIEND', false],
    [AlertState.RED, 'NEUTRAL', true],
    [AlertState.RED, 'ENEMY', true],
  ] as const)('%s against %s reacts: %s', (alert, status, expected) => {
    expect(reactsToIncoming(alert, stance(status))).toBe(expected);
  });
});

describe('AlertReactionService', () => {
  const incoming = () => ship(10, INCOMING);

  it('registers itself once in the movement reaction port', () => {
    const { service, registry } = createService({ ships: [] });
    service.onModuleInit();
    service.onModuleInit();
    expect(registry).toEqual([service]);
  });

  it.each([
    [AlertState.GREEN, 'ENEMY', false],
    [AlertState.YELLOW, 'NEUTRAL', false],
    [AlertState.YELLOW, 'ENEMY', true],
    [AlertState.RED, 'FRIEND', false],
    [AlertState.RED, 'NEUTRAL', true],
  ] as const)('a %s ship of a %s owner starts a fight: %s', async (alert, status, fights) => {
    const mover = incoming();
    const { service, battle } = createService({
      ships: [mover, ship(20, 2, { alertState: alert })],
      stances: { 2: status },
    });

    const outcome = await service.afterTransition(context([mover]));

    expect(battle).toHaveBeenCalledTimes(fights ? 1 : 0);
    expect(Boolean(outcome?.reports?.length)).toBe(fights);
    expect(outcome?.stop).toBeUndefined();
  });

  it('asks the central resolver from the alerted owner towards the incoming player', async () => {
    const mover = incoming();
    const { service, resolve } = createService({
      ships: [mover, ship(20, 2, { alertState: AlertState.YELLOW })],
      stances: { 2: 'ENEMY' },
    });

    await service.afterTransition(context([mover]));

    expect(resolve).toHaveBeenCalledWith(2, INCOMING);
  });

  it('never fires on a neutral port field', async () => {
    const mover = incoming();
    const { service, battle } = createService({
      ships: [mover, ship(20, 2, { alertState: AlertState.RED })],
      stances: { 2: 'ENEMY' },
      neutralPort: true,
    });

    await expect(service.afterTransition(context([mover]))).resolves.toBeUndefined();
    expect(battle).not.toHaveBeenCalled();
  });

  it('makes the alerted ship attacker and the incoming party defender without stopping the flight', async () => {
    const mover = incoming();
    const wingman = ship(11, INCOMING);
    const { service, battle } = createService({
      ships: [mover, wingman, ship(20, 2, { alertState: AlertState.RED })],
    });

    const outcome = await service.afterTransition(context([mover, wingman]));

    expect(battle).toHaveBeenCalledWith(
      expect.objectContaining({
        initiatorShipId: 20,
        targetShipId: 10,
        attackerUserId: 2,
        defenderUserId: INCOMING,
      }),
    );
    const input = battle.mock.calls[0][0];
    expect(input.attackers.map((member) => member.id)).toEqual([20]);
    expect(input.defenders.map((member) => member.id)).toEqual([10, 11]);
    expect(outcome).toEqual({
      reports: [expect.objectContaining({ outcome: expect.objectContaining({ winner: 'ATTACKER' }) })],
      changedParticipants: true,
    });
  });

  it('ignores own ships and both sides in effective vacation', async () => {
    const mover = incoming();
    const onVacation = { id: 3, vacationMode: true, vacationStartedAt: VACATION_LONG_AGO };
    const cases = [
      [mover, ship(20, INCOMING, { alertState: AlertState.RED })],
      [mover, ship(21, 3, { alertState: AlertState.RED, user: onVacation as never })],
    ];
    for (const ships of cases) {
      const { service, battle } = createService({ ships });
      await service.afterTransition(context([mover]));
      expect(battle).not.toHaveBeenCalled();
    }

    const resting = ship(10, INCOMING, { user: { ...onVacation, id: INCOMING } as never });
    const { service, battle } = createService({
      ships: [resting, ship(20, 2, { alertState: AlertState.RED })],
    });
    await service.afterTransition(context([resting]));
    expect(battle).not.toHaveBeenCalled();
  });

  it('leaves disabled RPG ships out on both sides (STU getActiveMembers)', async () => {
    const disabled = { rpgPlotId: 7, disabled: true } as Partial<Spacecraft>;
    const mover = incoming();
    const alerted = createService({ ships: [mover, ship(20, 2, { alertState: AlertState.RED, ...disabled })] });
    await alerted.service.afterTransition(context([mover]));
    expect(alerted.battle).not.toHaveBeenCalled();

    const disabledMover = ship(10, INCOMING, disabled);
    const moving = createService({ ships: [disabledMover, ship(20, 2, { alertState: AlertState.RED })] });
    await moving.service.afterTransition(context([disabledMover]));
    expect(moving.battle).not.toHaveBeenCalled();
  });

  it('uses the central cloak rule for alerted and incoming ships', async () => {
    const cloak = { CLOAK: { active: true } } as never;
    const mover = incoming();
    const hiddenAlert = createService({
      ships: [mover, ship(20, 2, { alertState: AlertState.YELLOW, runtimeSystems: cloak })],
      stances: { 2: 'ENEMY' },
    });
    await hiddenAlert.service.afterTransition(context([mover]));
    expect(hiddenAlert.battle).not.toHaveBeenCalled();

    const cloakedMover = ship(10, INCOMING, { runtimeSystems: cloak });
    const hiddenIncoming = createService({
      ships: [cloakedMover, ship(20, 2, { alertState: AlertState.RED })],
    });
    await hiddenIncoming.service.afterTransition(context([cloakedMover]));
    expect(hiddenIncoming.battle).not.toHaveBeenCalled();
  });

  it('neither attacks nor lets react ships in hyperspace (STU isWarped)', async () => {
    const warped = { location: { kind: 'GALAXY_FIELD' }, runtimeSystems: { WARPDRIVE: { active: true } } } as never;
    const mover = incoming();
    const warpedLeader = createService({
      ships: [
        mover,
        ship(20, 2, { alertState: AlertState.RED, fleetId: 9, ...(warped as object) }),
        ship(21, 2, { alertState: AlertState.RED, fleetId: 9 }),
      ],
      fleets: [{ id: 9, leaderId: 20 }],
    });
    await warpedLeader.service.afterTransition(context([mover]));
    expect(warpedLeader.battle).not.toHaveBeenCalled();

    const warpedMover = ship(10, INCOMING, warped);
    const wingman = ship(11, INCOMING);
    const partlyWarped = createService({
      ships: [warpedMover, wingman, ship(20, 2, { alertState: AlertState.RED })],
    });
    await partlyWarped.service.afterTransition(context([warpedMover, wingman]));
    expect(partlyWarped.battle.mock.calls.map(([input]) => input.defenders.map((member) => member.id))).toEqual([
      [11],
    ]);

    const hyperspace = createService({ ships: [warpedMover, ship(20, 2, { alertState: AlertState.RED })] });
    await expect(hyperspace.service.afterTransition(context([warpedMover]))).resolves.toBeUndefined();
    expect(hyperspace.battle).not.toHaveBeenCalled();
  });

  it('lets every eligible party fight in shuffled order (STU shuffle)', async () => {
    const mover = incoming();
    const random = jest.spyOn(Math, 'random').mockReturnValue(0);
    try {
      const { service, battle } = createService({
        ships: [
          mover,
          ship(25, 3, { alertState: AlertState.YELLOW }),
          ship(30, 4, { alertState: AlertState.RED }),
          ship(40, 5, { alertState: AlertState.RED }),
        ],
        stances: { 3: 'NEUTRAL' },
      });

      const outcome = await service.afterTransition(context([mover]));

      // Fisher-Yates with random() = 0 turns [30, 40] into [40, 30].
      expect(battle.mock.calls.map(([input]) => input.attackers[0].id)).toEqual([40, 30]);
      expect(outcome && outcome.reports).toHaveLength(2);
    } finally {
      random.mockRestore();
    }
  });

  it('stops attacking once the incoming party is defeated', async () => {
    const mover = incoming();
    const { service, battle } = createService({
      ships: [
        mover,
        ship(30, 4, { alertState: AlertState.RED }),
        ship(40, 5, { alertState: AlertState.RED }),
      ],
      destroyed: [10],
    });

    await service.afterTransition(context([mover]));

    expect(battle).toHaveBeenCalledTimes(1);
    expect(mover.status).toBe(SpacecraftStatus.DESTROYED);
  });

  it('only lets survivors of an earlier fight defend in the next one', async () => {
    const mover = incoming();
    const wingman = ship(11, INCOMING);
    const { service, battle } = createService({
      ships: [
        mover,
        wingman,
        ship(30, 4, { alertState: AlertState.RED }),
        ship(40, 5, { alertState: AlertState.RED }),
      ],
      destroyed: (call) => (call === 1 ? [11] : []),
    });

    await service.afterTransition(context([mover, wingman]));

    expect(battle.mock.calls.map(([input]) => input.defenders.map((member) => member.id))).toEqual([
      [10, 11],
      [10],
    ]);
  });

  const corell = { systemField: { sx: 2, sy: 1, starSystem: { name: 'Corell' } } } as never;
  const fightLines = [
    { text: 'Die Schiff 20 feuert mit einem Phaser auf die Schiff 10', sourceId: 20, targetId: 10 },
    { text: '- Hüllenschaden: 5', sourceId: 10 },
  ];

  it('sends each side the fight log in the other player name like STU', async () => {
    const mover = ship(10, INCOMING, { location: corell });
    const { service, sendFromPlayer } = createService({
      ships: [mover, ship(20, 2, { alertState: AlertState.RED, kind: 'STATION' as never })],
      lines: fightLines,
    });

    await service.afterTransition(context([mover]));

    const log = 'Die Schiff 20 feuert mit einem Phaser auf die Schiff 10\n- Hüllenschaden: 5';
    expect(sendFromPlayer.mock.calls).toEqual([
      [
        INCOMING,
        2,
        `Eigene Schiffe auf [b][color=red]Alarm Rot[/color][/b], Kampf in Sektor 2|1 (Corell-System)\n${log}`,
        'STATION',
        { kind: MessageTargetKind.SPACECRAFT, id: 20 },
      ],
      [2, INCOMING, `Fremde Schiffe auf [b][color=red]Alarm Rot[/color][/b], Kampf in Sektor 2|1 (Corell-System)\n${log}`, 'SHIP'],
    ]);
  });

  it('explains an empty fight log instead of sending a bare header', async () => {
    const mover = ship(10, INCOMING, { location: corell });
    const { service, sendFromPlayer } = createService({
      ships: [mover, ship(20, 2, { alertState: AlertState.RED })],
      lines: [],
    });

    await service.afterTransition(context([mover]));

    const noShots = 'Die Schiff 20 konnte nicht feuern (Nahbereichssensoren, Energie oder einsatzbereite Waffe fehlen) – es wurden keine Schüsse abgegeben';
    expect(sendFromPlayer.mock.calls.map((call) => String((call as unknown[])[2]).split('\n')[1])).toEqual([noShots, noShots]);
  });

  it('names yellow alert like STU and links no destroyed alert ship', async () => {
    const mover = ship(10, INCOMING, { location: corell });
    const { service, sendFromPlayer } = createService({
      ships: [mover, ship(20, 2, { alertState: AlertState.YELLOW })],
      stances: { 2: 'ENEMY' },
      destroyed: [20],
      lines: fightLines,
    });

    await service.afterTransition(context([mover]));

    expect(sendFromPlayer).toHaveBeenCalledWith(
      INCOMING,
      2,
      expect.stringMatching(/^Eigene Schiffe auf \[b\]\[color=yellow\]Alarm-Gelb\[\/color\]\[\/b\], Kampf/),
      'SHIP',
      undefined,
    );
  });

  it('reacts with the fleet of an alerted fleet leader only', async () => {
    const mover = incoming();
    const { service, battle } = createService({
      ships: [
        mover,
        ship(20, 2, { alertState: AlertState.RED, fleetId: 9 }),
        ship(21, 2, { alertState: AlertState.RED, fleetId: 9 }),
        ship(22, 2, { alertState: AlertState.GREEN, fleetId: 9 }),
      ],
      fleets: [{ id: 9, leaderId: 21 }],
    });

    await service.afterTransition(context([mover]));

    expect(battle).toHaveBeenCalledTimes(1);
    expect(battle.mock.calls[0][0]).toMatchObject({ initiatorShipId: 21 });
    expect(battle.mock.calls[0][0].attackers.map((member) => member.id).sort()).toEqual([20, 21]);
  });

  it.each([
    [AlertState.RED, [21, 23]],
    [AlertState.YELLOW, [21, 22, 23]],
  ])('lets fleet members join a %s leader only at that alert level or above, never warped', async (leaderAlert, expected) => {
    const mover = incoming();
    const { service, battle } = createService({
      ships: [
        mover,
        ship(20, 2, { alertState: AlertState.GREEN, fleetId: 9 }),
        ship(21, 2, { alertState: leaderAlert, fleetId: 9 }),
        ship(22, 2, { alertState: AlertState.YELLOW, fleetId: 9 }),
        ship(23, 2, { alertState: AlertState.RED, fleetId: 9 }),
        ship(24, 2, {
          alertState: AlertState.RED,
          fleetId: 9,
          location: { kind: 'GALAXY_FIELD' },
          runtimeSystems: { WARPDRIVE: { active: true } },
        } as never),
      ],
      stances: { 2: 'ENEMY' },
      fleets: [{ id: 9, leaderId: 21 }],
    });

    await service.afterTransition(context([mover]));

    expect(battle.mock.calls[0][0].attackers.map((member) => member.id).sort()).toEqual(expected);
  });

  it('heads the reports with STU AlertedShipInformation and "Angriff durchgeführt" lines', async () => {
    const mover = incoming();
    const { service } = createService({
      ships: [
        mover,
        ship(20, 2, { alertState: AlertState.RED, fleetId: 9 }),
        ship(21, 2, { alertState: AlertState.RED, fleetId: 9 }),
        ship(30, 3, { alertState: AlertState.YELLOW }),
      ],
      stances: { 3: 'ENEMY' },
      fleets: [{ id: 9, leaderId: 21 }],
    });

    const outcome = await service.afterTransition(context([mover]));

    const red = '[b][color=red]Alarm Rot[/color][/b] fremder Schiffe auf Feld 2|1, Angriff durchgeführt';
    const yellow = '[b][color=yellow]Alarm-Gelb[/color][/b] fremder Schiffe auf Feld 2|1, Angriff durchgeführt';
    const [first, second] = outcome?.reports ?? [];
    expect(first.information?.slice(0, 2)).toEqual([
      'In Sektor 2|1 befindet sich 1 Flotte(n) auf [b][color=red]Alarm Rot![/color][/b]',
      'In Sektor 2|1 befindet sich 1 Einzelschiff(e) auf [b][color=yellow]Alarm-Gelb![/color][/b]',
    ]);
    expect([first.information?.[2], ...(second.information ?? [])].sort()).toEqual([red, yellow].sort());
  });

  it('drops the "Angriff durchgeführt" line once the incoming leader is destroyed (STU dumpTo only)', async () => {
    const mover = incoming();
    const { service } = createService({
      ships: [mover, ship(20, 2, { alertState: AlertState.RED })],
      destroyed: [mover.id],
    });

    const outcome = await service.afterTransition(context([mover]));

    expect(outcome?.reports?.[0].information).toEqual([
      'In Sektor 2|1 befindet sich 1 Einzelschiff(e) auf [b][color=red]Alarm Rot![/color][/b]',
    ]);
  });

  it('marks destroyed moving ships so the flight stops them', async () => {
    const mover = incoming();
    const wingman = ship(11, INCOMING);
    const { service } = createService({
      ships: [mover, wingman, ship(20, 2, { alertState: AlertState.RED })],
      destroyed: [11],
    });

    await service.afterTransition(context([mover, wingman]));

    expect(mover.status).toBe(SpacecraftStatus.IDLE);
    expect(wingman.status).toBe(SpacecraftStatus.DESTROYED);
  });

  describe('towed ships (STU ShipMover alert check with tractoring ship)', () => {
    const TOWED_OWNER = 3;
    const sector = { kind: 'GALAXY_FIELD', galaxyField: { cx: 4, cy: 5 } };
    const tower = (overrides: Partial<Spacecraft> = {}) =>
      ship(10, INCOMING, {
        name: 'Zieher',
        tractoredShipId: 30,
        location: sector,
        user: { id: INCOMING, username: 'Pilot', vacationMode: false, vacationStartedAt: null },
        ...overrides,
      } as never);
    const towed = () =>
      ship(30, TOWED_OWNER, {
        name: 'Beute',
        location: sector,
        user: { id: TOWED_OWNER, username: 'Opfer', vacationMode: false, vacationStartedAt: null },
      } as never);

    it('lets alerted ships attack the towed ship on its own after the puller', async () => {
      const puller = tower();
      const { service, battle } = createService({
        ships: [puller, towed(), ship(20, 2, { alertState: AlertState.RED })],
      });

      const outcome = await service.afterTransition(context([puller]));

      expect(battle.mock.calls.map(([input]) => input.defenders.map((member) => member.id))).toEqual([[10], [30]]);
      expect(outcome?.reports).toHaveLength(2);
    });

    it('treats the towed ship as warped while its puller is in hyperspace (STU Ship::isWarped)', async () => {
      const puller = tower({ runtimeSystems: { WARPDRIVE: { active: true } } } as never);
      const { service, battle } = createService({
        ships: [puller, towed(), ship(20, 2, { alertState: AlertState.RED })],
      });

      await expect(service.afterTransition(context([puller]))).resolves.toBeUndefined();
      expect(battle).not.toHaveBeenCalled();
    });

    it('spares the towed ship from friends of the puller and tells them (STU TrojanHorseNotifier)', async () => {
      const puller = tower();
      const { service, battle, sendSystem } = createService({
        ships: [puller, towed(), ship(20, 2, { alertState: AlertState.RED })],
        stances: { 2: 'FRIEND' },
      });

      await service.afterTransition(context([puller]));

      expect(battle).not.toHaveBeenCalled();
      expect(sendSystem).toHaveBeenCalledTimes(1);
      expect(sendSystem).toHaveBeenCalledWith(
        2,
        'Die Zieher von Spieler Pilot ist in Sektor 4|5 eingeflogen und hat dabei die Beute von Spieler Opfer gezogen',
      );
    });
  });
});
