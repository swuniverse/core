import { describe, expect, it } from 'vitest';
import { Faction, PRESTIGE_RANK_THRESHOLDS, prestigeRankFor } from '@swuniverse/shared';

describe('prestigeRankFor', () => {
  it('starts at rank 1 with zero lifetime prestige', () => {
    expect(prestigeRankFor(Faction.GALACTIC_EMPIRE, 0)).toMatchObject({
      level: 1,
      name: 'Officer',
      image: 'I01.png',
      nextThreshold: 900,
    });
  });

  it('promotes exactly at the threshold, per faction', () => {
    expect(prestigeRankFor(Faction.REBEL_ALLIANCE, 899).level).toBe(1);
    expect(prestigeRankFor(Faction.REBEL_ALLIANCE, 900)).toMatchObject({
      level: 2,
      name: 'Corporal',
      image: 'A02.png',
    });
  });

  it('puts the onboarding reward (1550) at rank 2', () => {
    expect(prestigeRankFor(Faction.GALACTIC_EMPIRE, 1550).name).toBe('Jr. Lieutenant');
  });

  it('caps at rank 10 without a next threshold', () => {
    expect(prestigeRankFor(Faction.GALACTIC_EMPIRE, 999_999)).toMatchObject({
      level: 10,
      name: 'Regent',
      image: 'I10.png',
      nextThreshold: null,
    });
  });

  it('has strictly growing gaps between ranks', () => {
    const gaps = PRESTIGE_RANK_THRESHOLDS.slice(1).map(
      (value, i) => value - PRESTIGE_RANK_THRESHOLDS[i],
    );
    gaps.slice(1).forEach((gap, i) => expect(gap).toBeGreaterThan(gaps[i]));
  });
});
