import { Faction } from '@swuniverse/shared';
import {
  isCloaked,
  mayUseCloak,
} from './spacecraft-cloak';

const ship = (userId: number, active?: boolean) =>
  ({
    userId,
    runtimeSystems: active === undefined ? {} : { CLOAK: { active } },
  }) as never;

describe('spacecraft cloak', () => {
  it('reserves the generator for the Galactic Empire', () => {
    expect(mayUseCloak(Faction.GALACTIC_EMPIRE)).toBe(true);
    expect(mayUseCloak(Faction.REBEL_ALLIANCE)).toBe(false);
    expect(mayUseCloak(null)).toBe(false);
  });

  it('reads the active cloak', () => {
    expect(isCloaked(ship(1, true))).toBe(true);
    expect(isCloaked(ship(1, false))).toBe(false);
    expect(isCloaked(ship(1))).toBe(false);
  });
});
