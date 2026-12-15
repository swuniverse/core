jest.mock('../starmap/entities/layer.entity', () => ({ Layer: class Layer {} }));
jest.mock('../prestige/prestige.service', () => ({ PrestigeService: class PrestigeService {} }));
jest.mock('../order-broadcast/order-broadcast.service', () => ({ OrderBroadcastService: class OrderBroadcastService {} }));
jest.mock('../messaging/messaging.service', () => ({ MessagingService: class MessagingService {} }));
jest.mock('../websocket/game.gateway', () => ({ GameGateway: class GameGateway {} }));
jest.mock('../trade/lottery-free-play', () => ({ lotteryPeriod: () => '2026.11' }));
jest.mock('../trade/entities/lottery-ticket.entity', () => ({ LotteryTicket: class LotteryTicket {} }));

import { ConflictException } from '@nestjs/common';
import { HuttenDailyService } from './hutten-daily.service';
import { HuttenDailyClock } from './hutten-daily.clock';
import { HUTTEN_DAILY_POOL } from './hutten-daily.pool';

type Row = Record<string, any>;

/** Minimale In-Memory-Repository-Attrappe für die benutzten TypeORM-Aufrufe. */
function fakeRepo(rows: Row[]) {
  let nextId = 1;
  const matches = (row: Row, where: Row) =>
    Object.entries(where).every(([key, value]) =>
      value && typeof value === 'object' && 'value' in value && '_type' in value
        ? row[key].getTime() <= (value as any).value.getTime()
        : row[key] === value,
    );
  return {
    rows,
    create: (data: Row) => ({ ...data }),
    save: async (row: Row) => {
      if (!row.id) {
        row.id = nextId++;
        rows.push(row);
      }
      return row;
    },
    findOne: async () => [...rows].sort((a, b) => b.id - a.id)[0] ?? null,
    findOneBy: async (where: Row) => rows.find((r) => matches(r, where)) ?? null,
    findOneByOrFail: async (where: Row) => rows.find((r) => matches(r, where))!,
    find: async (options: { where?: Row | Row[] } = {}) => {
      const where = options.where;
      if (!where) return [...rows];
      const list = Array.isArray(where) ? where : [where];
      return rows.filter((r) => list.some((w) => matches(r, w)));
    },
    delete: async (where: Row) => {
      for (let i = rows.length - 1; i >= 0; i -= 1)
        if (matches(rows[i], where)) rows.splice(i, 1);
    },
    insert: async (row: Row) => {
      rows.push({ id: nextId++, ...row });
    },
    createQueryBuilder: () => {
      let values: Row = {};
      const builder: any = {
        insert: () => builder,
        values: (v: Row) => ((values = v), builder),
        orIgnore: () => builder,
        execute: async () => {
          if (!rows.some((r) => r.userId === values.userId && r.drawId === values.drawId))
            rows.push({ id: nextId++, acceptedAt: null, finishedAt: null, ...values });
        },
      };
      return builder;
    },
  };
}

const WINTER_DRAW_1 = new Date('2026-11-12T02:00:00Z'); // 03:00 Berlin, kein Event
const WINTER_DRAW_2 = new Date('2026-11-13T02:00:00Z');
const EVENT_DRAW = new Date('2026-12-02T02:00:00Z'); // Weihnachts-Event läuft

function setup(seasonalEnabled = true, startPoints = 0) {
  const draws = fakeRepo([]);
  const assignments = fakeRepo([]);
  const points = fakeRepo(
    startPoints ? [{ id: 99, userId: 7, points: startPoints, freePlays: 0 }] : [],
  );
  const tickets = fakeRepo([]);
  const layers = {
    find: async () => [{ id: 1, name: 'Galaxie', width: 48, height: 48, sectorSize: 12 }],
  };
  const prestige = { change: jest.fn().mockResolvedValue(undefined) };
  const gateway = { emitToAll: jest.fn() };
  const scenarios = {
    start: jest.fn().mockResolvedValue({ debris: { wreckIds: [5], locationIds: [9], commodityId: 800000390, recovered: false, dealId: null } }),
    cleanup: jest.fn().mockResolvedValue(undefined),
  };
  const messaging = { sendSystem: jest.fn().mockResolvedValue({}) };
  const orders = { send: jest.fn().mockResolvedValue({}) };
  const config = { get: () => (seasonalEnabled ? undefined : 'false') };
  const service = new HuttenDailyService(
    draws as any,
    assignments as any,
    layers as any,
    points as any,
    tickets as any,
    prestige as any,
    gateway as any,
    config as any,
    orders as any,
    messaging as any,
    new HuttenDailyClock(),
    scenarios as any,
    () => 0, // erster Pool-Eintrag, Sektor 1/1
  );
  return { service, draws, assignments, points, tickets, prestige, gateway, orders, scenarios, messaging };
}

describe('HuttenDailyService', () => {
  it('nummeriert Sektoren zeilenweise von links oben (4x4, Sektor 5 = zweite Reihe links)', async () => {
    for (const [sectorX, sectorY, expected] of [
      [0, 0, 1],
      [3, 0, 4],
      [0, 1, 5],
      [3, 3, 16],
    ] as const) {
      const { service, assignments } = setup();
      const rolls = [0, (sectorX + 0.5) / 4, (sectorY + 0.5) / 4, 0];
      let i = 0;
      (service as any).random = () => rolls[i++ % rolls.length];
      await service.draw(WINTER_DRAW_1, { force: true, missionKey: 'salvage' });
      await service.current(7, WINTER_DRAW_1);
      expect(assignments.rows[0].params.sector).toMatchObject({ sectorX, sectorY, number: expected });
    }
  });

  it('zieht beim Tick einmal pro Tag und setzt die Frist auf die nächste Ziehung', async () => {
    const { service, draws, gateway } = setup();
    await service.runDaily(WINTER_DRAW_1);
    await service.runDaily(new Date(WINTER_DRAW_1.getTime() + 3600_000));
    expect(draws.rows).toHaveLength(1);
    expect(draws.rows[0].missionKey).toBe(HUTTEN_DAILY_POOL[0].key);
    expect(draws.rows[0].expiresAt.toISOString()).toBe('2026-11-13T02:00:00.000Z');
    expect(gateway.emitToAll).toHaveBeenCalledTimes(1);
  });

  it('zeigt den Auftrag mit eigenem Sektor und bleibt dabei stabil', async () => {
    const { service } = setup();
    await service.runDaily(WINTER_DRAW_1);
    const first = await service.current(7, WINTER_DRAW_1);
    expect(first.state).toBe('OFFERED');
    expect(first.title).toBe('Bergungsauftrag');
    expect(first.description).toContain('Sektor 1 gesehen');
    expect(first.huttenPoints).toBe(0);
    expect(first.pointsToFreePlay).toBe(10);
    expect(first.effectLines[0]).toContain('Frachtschiff');
    expect(await service.current(7, WINTER_DRAW_1)).toEqual(first);
  });

  it('liefert nach Ablauf der Frist keinen Auftrag', async () => {
    const { service } = setup();
    await service.runDaily(WINTER_DRAW_1);
    expect((await service.current(7, WINTER_DRAW_2)).state).toBe('NONE');
  });

  it('nimmt an und verweigert eine zweite Antwort', async () => {
    const { service } = setup();
    await service.runDaily(WINTER_DRAW_1);
    expect((await service.accept(7, WINTER_DRAW_1)).state).toBe('ACCEPTED');
    await expect(service.decline(7, WINTER_DRAW_1)).rejects.toBeInstanceOf(ConflictException);
  });

  it('Ablehnen kostet kein Ansehen, auch nicht beim nächsten Tick', async () => {
    const { service, prestige } = setup();
    await service.runDaily(WINTER_DRAW_1);
    await service.decline(7, WINTER_DRAW_1);
    await service.runDaily(WINTER_DRAW_2);
    expect(prestige.change).not.toHaveBeenCalled();
  });

  it('wer den Auftrag nie gesehen hat, scheitert nicht', async () => {
    const { service, prestige, assignments } = setup();
    await service.runDaily(WINTER_DRAW_1);
    await service.runDaily(WINTER_DRAW_2);
    expect(assignments.rows).toHaveLength(0);
    expect(prestige.change).not.toHaveBeenCalled();
  });

  it('unbeantwortete Aufträge verfallen ohne Strafe', async () => {
    const { service, prestige, assignments } = setup();
    await service.runDaily(WINTER_DRAW_1);
    await service.current(7, WINTER_DRAW_1);
    await service.runDaily(WINTER_DRAW_2);
    expect(assignments.rows[0].status).toBe('EXPIRED');
    expect(prestige.change).not.toHaveBeenCalled();
  });

  it('angenommen und nicht erfüllt: Scheitern mit -50 Ansehen beim nächsten Tick', async () => {
    const { service, prestige, assignments } = setup();
    await service.runDaily(WINTER_DRAW_1);
    await service.accept(7, WINTER_DRAW_1);
    await service.runDaily(WINTER_DRAW_2);
    expect(assignments.rows[0].status).toBe('FAILED');
    expect(prestige.change).toHaveBeenCalledWith(7, -50, expect.stringContaining('gescheitert'));
  });

  it('erfüllt: bucht das Ansehen und scheitert nicht mehr', async () => {
    const { service, prestige, assignments } = setup();
    await service.draw(WINTER_DRAW_1, { force: true, missionKey: 'hunt-pirate' });
    await service.accept(7, WINTER_DRAW_1);
    await service.complete(7, WINTER_DRAW_1);
    expect(prestige.change).toHaveBeenCalledWith(7, 50, expect.stringContaining('erfüllt'));
    await service.runDaily(WINTER_DRAW_2);
    expect(assignments.rows[0].status).toBe('COMPLETED');
    expect(prestige.change).toHaveBeenCalledTimes(1);
  });

  it('läuft ein Saison-Event, wird nicht gezogen und der offene Auftrag endet ohne Strafe', async () => {
    const { service, draws, prestige, assignments } = setup();
    const lastDay = new Date('2026-11-30T02:00:00Z');
    await service.runDaily(lastDay);
    await service.accept(7, lastDay);
    await service.runDaily(EVENT_DRAW);
    expect(draws.rows).toHaveLength(1);
    expect(assignments.rows[0].status).toBe('EXPIRED');
    expect(prestige.change).not.toHaveBeenCalled();
    expect((await service.current(7, EVENT_DRAW)).state).toBe('NONE');
  });

  it('sind die Saison-Events abgeschaltet, wird auch im Dezember gezogen', async () => {
    const { service, draws } = setup(false);
    await service.runDaily(EVENT_DRAW);
    expect(draws.rows).toHaveLength(1);
  });

  it('würfelt beim Notsignal die Etappen bei der Annahme', async () => {
    const { service, assignments } = setup();
    await service.draw(WINTER_DRAW_1, { force: true, missionKey: 'distress-signal' });
    const before = await service.current(7, WINTER_DRAW_1);
    expect(before.effectLines[1]).toBe('Bei Erfolg: ab 2 Credits und 40 Ansehen');
    const after = await service.accept(7, WINTER_DRAW_1);
    expect(assignments.rows[0].params.stages).toBe(2);
    expect(after.effectLines[1]).toBe('Bei Erfolg: 2 Credits und 40 Ansehen');
  });

  it('Hutten-Punkte: jeder erfüllte Auftrag gibt einen Punkt', async () => {
    const { service, points, tickets, orders } = setup();
    await service.draw(WINTER_DRAW_1, { force: true, missionKey: 'salvage' });
    await service.accept(7, WINTER_DRAW_1);
    await service.complete(7, WINTER_DRAW_1);
    expect(orders.send).not.toHaveBeenCalled();
    expect(points.rows[0]).toMatchObject({ userId: 7, points: 1, freePlays: 0 });
    expect(tickets.rows).toHaveLength(0);
    expect((await service.current(7, WINTER_DRAW_1)).pointsToFreePlay).toBe(9);
  });

  it('Hutten-Punkte: der zehnte Punkt schreibt ein Freispiel Sabacc gut', async () => {
    const { service, points, tickets, orders } = setup(true, 9);
    await service.draw(WINTER_DRAW_1, { force: true, missionKey: 'salvage' });
    await service.accept(7, WINTER_DRAW_1);
    await service.complete(7, WINTER_DRAW_1);
    expect(points.rows[0]).toMatchObject({ points: 10, freePlays: 1 });
    expect(tickets.rows).toEqual([
      expect.objectContaining({ userId: 7, period: '2026.11', isWinner: null }),
    ]);
    expect(orders.send).toHaveBeenCalledWith(
      'Für deinen unermüdlichen Einsatz, lade ich dich zu einer Runde Sabacc auf meine Kosten ein.',
      7,
      null,
      'HUTT_CARTEL',
    );
  });

  it('Hutten-Punkte: Scheitern und Ablehnen geben keinen Punkt', async () => {
    const { service, points } = setup();
    await service.runDaily(WINTER_DRAW_1);
    await service.accept(7, WINTER_DRAW_1);
    await service.runDaily(WINTER_DRAW_2);
    expect(points.rows).toHaveLength(0);
  });

  it('zieht nur Aufträge, deren Szenario fertig ist', async () => {
    const { service, draws } = setup();
    (service as any).random = () => 0.999;
    await service.runDaily(WINTER_DRAW_1);
    expect(draws.rows[0].missionKey).toBe('distress-signal');
  });

  it('startet beim Annehmen das Szenario und merkt sich dessen Daten', async () => {
    const { service, assignments, scenarios } = setup();
    await service.runDaily(WINTER_DRAW_1);
    await service.accept(7, WINTER_DRAW_1);
    expect(scenarios.start).toHaveBeenCalledTimes(1);
    expect(assignments.rows[0].params.debris.wreckIds).toEqual([5]);
    expect(assignments.rows[0].status).toBe('ACCEPTED');
  });

  it('bleibt unbeantwortet, wenn das Szenario nicht starten kann', async () => {
    const { service, assignments, scenarios } = setup();
    scenarios.start.mockRejectedValueOnce(new Error('kein Platz'));
    await service.runDaily(WINTER_DRAW_1);
    await expect(service.accept(7, WINTER_DRAW_1)).rejects.toThrow('kein Platz');
    expect(assignments.rows[0].status).toBe('OFFERED');
  });

  it('räumt das Szenario ab: erfüllt, gescheitert und beim Soft Finish', async () => {
    const done = setup();
    await done.service.runDaily(WINTER_DRAW_1);
    await done.service.accept(7, WINTER_DRAW_1);
    await done.service.complete(7, WINTER_DRAW_1);
    expect(done.scenarios.cleanup).toHaveBeenCalledTimes(1);

    const failed = setup();
    await failed.service.runDaily(WINTER_DRAW_1);
    await failed.service.accept(7, WINTER_DRAW_1);
    await failed.service.runDaily(WINTER_DRAW_2);
    expect(failed.scenarios.cleanup).toHaveBeenCalledTimes(1);

    const soft = setup();
    const lastDay = new Date('2026-11-30T02:00:00Z');
    await soft.service.runDaily(lastDay);
    await soft.service.accept(7, lastDay);
    await soft.service.runDaily(EVENT_DRAW);
    expect(soft.scenarios.cleanup).toHaveBeenCalledTimes(1);
    expect(soft.prestige.change).not.toHaveBeenCalled();
  });

  it('schickt bei Erfüllung eine Systemnachricht', async () => {
    const { service, messaging } = setup();
    await service.draw(WINTER_DRAW_1, { force: true, missionKey: 'salvage' });
    await service.accept(7, WINTER_DRAW_1);
    await service.complete(7, WINTER_DRAW_1);
    expect(messaging.sendSystem).toHaveBeenCalledWith(
      7,
      'Hutten Auftrag Bergungsauftrag erfolgreich abgeschlossen',
      expect.stringContaining('hutten-daily:'),
    );
  });

  it('schickt bei Scheitern eine Systemnachricht mit dem Ansehensverlust', async () => {
    const { service, messaging } = setup();
    await service.runDaily(WINTER_DRAW_1);
    await service.accept(7, WINTER_DRAW_1);
    await service.runDaily(WINTER_DRAW_2);
    expect(messaging.sendSystem).toHaveBeenCalledTimes(1);
    expect(messaging.sendSystem).toHaveBeenCalledWith(
      7,
      'Hutten Auftrag Bergungsauftrag gescheitert (-50 Ansehen)',
      expect.stringContaining(':failed'),
    );
  });

  it('schickt bei Ablehnen, Verfall und Soft Finish keine Nachricht', async () => {
    const declined = setup();
    await declined.service.runDaily(WINTER_DRAW_1);
    await declined.service.decline(7, WINTER_DRAW_1);
    await declined.service.runDaily(WINTER_DRAW_2);
    expect(declined.messaging.sendSystem).not.toHaveBeenCalled();

    const soft = setup();
    const lastDay = new Date('2026-11-30T02:00:00Z');
    await soft.service.runDaily(lastDay);
    await soft.service.accept(7, lastDay);
    await soft.service.runDaily(EVENT_DRAW);
    expect(soft.messaging.sendSystem).not.toHaveBeenCalled();
  });

  it('erfüllt genau den Auftrag, dessen Deal angenommen wurde, auch wenn ein neuerer läuft', async () => {
    const { service, assignments, points, prestige } = setup();
    await service.draw(WINTER_DRAW_1, { force: true, missionKey: 'salvage' });
    await service.accept(7, WINTER_DRAW_1);
    const first = assignments.rows[0];
    await service.draw(WINTER_DRAW_2, { force: true, missionKey: 'lost-droid' });
    await service.accept(7, WINTER_DRAW_2);
    await service.completeAssignment(first.id, WINTER_DRAW_2);
    expect(first.status).toBe('COMPLETED');
    expect(assignments.rows[1].status).toBe('ACCEPTED');
    expect(points.rows[0].points).toBe(1);
    expect(prestige.change).toHaveBeenCalledWith(7, 0, expect.stringContaining('Bergungsauftrag'));
  });
});
