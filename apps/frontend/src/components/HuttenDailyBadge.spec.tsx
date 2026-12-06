import { describe, expect, it } from 'vitest';
import {
  formatCountdown,
  isHuttenDailyVisible,
  type HuttenDaily,
} from './HuttenDailyBadge';

const daily = (state: HuttenDaily['state']): HuttenDaily => ({
  state,
  missionKey: 'salvage',
  title: 'Bergungsauftrag',
  description: '',
  effectLines: [],
  expiresAt: null,
  serverNow: '2026-12-05T10:00:00Z',
  huttenPoints: 0,
  pointsToFreePlay: 10,
});

describe('HuttenDailyBadge helpers', () => {
  it('formatiert den Countdown als HH:MM:SS', () => {
    expect(formatCountdown(0)).toBe('00:00:00');
    expect(formatCountdown(61_000)).toBe('00:01:01');
    expect(formatCountdown(23 * 3600_000 + 59 * 60_000 + 59_000)).toBe('23:59:59');
    expect(formatCountdown(-5000)).toBe('00:00:00');
  });

  it('zeigt den Avatar bei wartendem und laufendem Auftrag', () => {
    expect(isHuttenDailyVisible(daily('OFFERED'))).toBe(true);
    expect(isHuttenDailyVisible(daily('ACCEPTED'))).toBe(true);
    for (const state of ['NONE', 'DECLINED', 'COMPLETED', 'FAILED', 'EXPIRED'] as const)
      expect(isHuttenDailyVisible(daily(state))).toBe(false);
    expect(isHuttenDailyVisible(null)).toBe(false);
  });
});
