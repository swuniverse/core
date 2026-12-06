import {
  formatDescription,
  formatEffectLines,
  isEligibleSpawnField,
  nextDrawAfter,
  pickDailyMission,
  pickDistinct,
  planChaserWaves,
  remainingMs,
  resolveReward,
  rollInt,
  type SpawnField,
} from './hutten-daily.logic';
import { HUTTEN_DAILY_POOL } from './hutten-daily.pool';

const field = (overrides: Partial<SpawnField>): SpawnField => ({
  space: 'system',
  hasTradePost: false,
  hasStation: false,
  hasPlayerColony: false,
  isSun: false,
  ...overrides,
});

/** Deterministischer Zufall aus einer Folge. */
const sequence = (values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length];
};

describe('HUTTEN_DAILY_POOL', () => {
  it('hat eindeutige Schlüssel und zehn Aufträge', () => {
    const keys = HUTTEN_DAILY_POOL.map((m) => m.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toHaveLength(10);
  });

  it('straft jedes Scheitern mit -50 Ansehen', () => {
    for (const mission of HUTTEN_DAILY_POOL)
      expect(mission.failurePrestige).toBe(-50);
  });

  it('nennt den Sektor in jeder Beschreibung außer beim Geleitschutz (Ziel ist der eigene Handelsposten)', () => {
    for (const mission of HUTTEN_DAILY_POOL) {
      if (mission.key === 'escort') continue;
      expect(mission.description).toContain('{sector}');
    }
  });
});

describe('pickDailyMission', () => {
  it('wählt gleichverteilt über den Pool', () => {
    const n = HUTTEN_DAILY_POOL.length;
    expect(pickDailyMission(HUTTEN_DAILY_POOL, () => 0)).toBe(
      HUTTEN_DAILY_POOL[0],
    );
    expect(pickDailyMission(HUTTEN_DAILY_POOL, () => 0.999999)).toBe(
      HUTTEN_DAILY_POOL[n - 1],
    );
  });

  it('wirft bei leerem Pool', () => {
    expect(() => pickDailyMission([], () => 0)).toThrow();
  });
});

describe('isEligibleSpawnField', () => {
  it('erlaubt im Hyperraum jedes Feld außer Handelsposten und Stationen', () => {
    expect(isEligibleSpawnField(field({ space: 'hyperspace' }))).toBe(true);
    expect(
      isEligibleSpawnField(field({ space: 'hyperspace', hasTradePost: true })),
    ).toBe(false);
    expect(
      isEligibleSpawnField(field({ space: 'hyperspace', hasStation: true })),
    ).toBe(false);
  });

  it('verbietet im System Spielerkolonien und Sonnenfelder', () => {
    expect(isEligibleSpawnField(field({}))).toBe(true);
    expect(isEligibleSpawnField(field({ hasPlayerColony: true }))).toBe(false);
    expect(isEligibleSpawnField(field({ isSun: true }))).toBe(false);
  });
});

describe('pickDistinct', () => {
  it('liefert verschiedene Einträge', () => {
    const picked = pickDistinct([1, 2, 3, 4], 3, sequence([0, 0, 0]));
    expect(picked).toEqual([1, 2, 3]);
  });

  it('wirft, wenn zu wenige Kandidaten da sind', () => {
    expect(() => pickDistinct([1, 2], 3, () => 0)).toThrow(RangeError);
  });
});

describe('rollInt', () => {
  it('trifft beide Grenzen', () => {
    expect(rollInt(3, 10, () => 0)).toBe(3);
    expect(rollInt(3, 10, () => 0.999999)).toBe(10);
  });
});

describe('planChaserWaves', () => {
  it.each([3, 6, 10])('summiert auf %i und bildet mehrere Wellen', (total) => {
    for (let seed = 0; seed < 20; seed += 1) {
      const waves = planChaserWaves(total, 10, () => (seed % 10) / 10);
      expect(waves.reduce((a, b) => a + b, 0)).toBe(total);
      expect(waves.length).toBeGreaterThanOrEqual(2);
      expect(Math.max(...waves)).toBeLessThanOrEqual(10);
    }
  });

  it('berücksichtigt bereits aktive Jäger (Schutzjäger)', () => {
    const waves = planChaserWaves(4, 10, () => 0.999, 8);
    expect(Math.max(...waves)).toBeLessThanOrEqual(2);
    expect(waves.reduce((a, b) => a + b, 0)).toBe(4);
  });

  it('wirft ohne Platz', () => {
    expect(() => planChaserWaves(3, 10, () => 0, 10)).toThrow(RangeError);
  });
});

describe('Belohnung', () => {
  const notsignal = HUTTEN_DAILY_POOL.find((m) => m.key === 'distress-signal')!;

  it('staffelt das Notsignal nach Etappen', () => {
    // Trümmerfelder haben keine Signatur: doppelter Lohn.
    expect(resolveReward(notsignal, 2)).toEqual({ credits: 2, prestige: 40 });
    expect(resolveReward(notsignal, 3)).toEqual({ credits: 2, prestige: 60 });
    expect(resolveReward(notsignal, 4)).toEqual({ credits: 4, prestige: 80 });
    expect(() => resolveReward(notsignal, 5)).toThrow(RangeError);
  });

  it('formuliert den gelben Effekttext', () => {
    const salvage = HUTTEN_DAILY_POOL.find((m) => m.key === 'salvage')!;
    expect(formatEffectLines(salvage)).toEqual([
      'Einfache Mission, zur Erfüllung wird ein Frachtschiff benötigt.',
      'Bei Erfolg: 2 Credits',
      'Bei Scheitern: -50 Ansehen',
    ]);
    const hunt = HUTTEN_DAILY_POOL.find((m) => m.key === 'hunt-pirates')!;
    expect(formatEffectLines(hunt)[1]).toBe('Bei Erfolg: 3 Credits und 50 Ansehen');
  });

  it('setzt den Sektor ein', () => {
    const salvage = HUTTEN_DAILY_POOL[0];
    expect(formatDescription(salvage, '12')).toContain('Sektor 12 gesehen');
  });
});

describe('nextDrawAfter', () => {
  it('liefert 03:00 Berlin im Winter (02:00 UTC)', () => {
    const now = new Date('2026-12-05T10:00:00Z');
    expect(nextDrawAfter(now).toISOString()).toBe('2026-12-06T02:00:00.000Z');
  });

  it('liefert 03:00 Berlin im Sommer (01:00 UTC)', () => {
    const now = new Date('2026-07-15T10:00:00Z');
    expect(nextDrawAfter(now).toISOString()).toBe('2026-07-16T01:00:00.000Z');
  });

  it('nimmt am Ziehungszeitpunkt selbst den nächsten Tag', () => {
    const now = new Date('2026-12-06T02:00:00Z');
    expect(nextDrawAfter(now).toISOString()).toBe('2026-12-07T02:00:00.000Z');
  });

  it('überbrückt die Zeitumstellung', () => {
    // Ende der Sommerzeit am 25.10.2026: 03:00 liegt danach bereits in der Winterzeit (02:00 UTC).
    expect(
      nextDrawAfter(new Date('2026-10-24T12:00:00Z')).toISOString(),
    ).toBe('2026-10-25T02:00:00.000Z');
    // Beginn der Sommerzeit am 29.03.2026: 03:00 CEST = 01:00 UTC.
    expect(
      nextDrawAfter(new Date('2026-03-28T12:00:00Z')).toISOString(),
    ).toBe('2026-03-29T01:00:00.000Z');
  });

  it('rechnet die Restzeit', () => {
    expect(remainingMs(new Date('2026-12-06T01:00:00Z'))).toBe(60 * 60 * 1000);
  });
});

describe('Aufträge ohne Signatur', () => {
  it('zahlen doppelt: Bergung, Droid und Notsignal', () => {
    const reward = (key: string) => HUTTEN_DAILY_POOL.find((m) => m.key === key)!.reward;
    expect(reward('salvage')).toEqual({ credits: 2, prestige: 0 });
    expect(reward('lost-droid')).toEqual({ credits: 2, prestige: 0 });
    expect(reward('distress-signal')).toEqual({ credits: 2, prestige: 40 });
  });

  it('lassen die anderen Aufträge unverändert', () => {
    const reward = (key: string) => HUTTEN_DAILY_POOL.find((m) => m.key === key)!.reward;
    expect(reward('data-courier')).toEqual({ credits: 1, prestige: 0 });
    expect(reward('hunt-pirate')).toEqual({ credits: 1, prestige: 50 });
    expect(reward('escort')).toEqual({ credits: 2, prestige: 25 });
  });
});
