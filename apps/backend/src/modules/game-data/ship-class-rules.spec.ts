import {
  fleetPoints,
  hasFixedHull,
  isPlayerBuildable,
  moduleCount,
  specialSlotCount,
  statsSize,
  validateFit,
  validateShipClassRules,
  weaponAllowedForRole,
} from './ship-class-rules';

describe('ship class rules', () => {
  it('fixes the hull only for HULL classes', () => {
    expect(hasFixedHull('HULL')).toBe(true);
    expect(['MODULE', 'DROID', 'WRECK', null, undefined].some((mode) => hasFixedHull(mode))).toBe(false);
  });

  it('lets players build only HULL and MODULE classes', () => {
    expect(isPlayerBuildable('HULL')).toBe(true);
    expect(isPlayerBuildable('MODULE')).toBe(true);
    expect(isPlayerBuildable('DROID')).toBe(false);
    expect(isPlayerBuildable('WRECK')).toBe(false);
  });

  it('gives one special slot per size and scouts one more', () => {
    expect(specialSlotCount(0, 'COLONIZER')).toBe(0);
    expect(specialSlotCount(2, 'PULSE')).toBe(2);
    expect(specialSlotCount(2, 'SCOUT')).toBe(3);
    expect(specialSlotCount(3, 'MULTI')).toBe(4);
    expect(specialSlotCount(5, 'STANDARD')).toBe(5);
  });

  it('takes base modules several times on destroyers and cruisers, special modules once', () => {
    expect(moduleCount(2, 'HULL')).toBe(1);
    expect(moduleCount(3, 'ENERGY_WEAPON')).toBe(1);
    expect(moduleCount(4, 'HULL')).toBe(2);
    expect(moduleCount(5, 'HULL')).toBe(4);
    expect(['SHIELDS', 'SUBLIGHT_DRIVE', 'REACTOR', 'COMPUTER', 'SENSORS', 'HYPERDRIVE', 'ENERGY_WEAPON', 'TORPEDO_BANK'].map((slot) => moduleCount(5, slot))).toEqual([4, 4, 4, 4, 4, 4, 4, 4]);
    expect(moduleCount(5, 'SPECIAL')).toBe(1);
    expect(moduleCount(undefined, 'HULL')).toBe(1);
  });

  it('uses the stats of size 1 for size 0', () => {
    expect(statsSize(0)).toBe(1);
    expect(statsSize(3)).toBe(3);
  });

  it('counts crewed ships by crew and droids by the crew of their size, at least 1', () => {
    expect(fleetPoints({ buildMode: 'MODULE', crewRequired: 12 }, 3)).toBe(12);
    expect(fleetPoints({ buildMode: 'DROID', crewRequired: 0 }, 1)).toBe(1);
    expect(fleetPoints({ buildMode: 'DROID', crewRequired: 2 }, 5)).toBe(60);
  });

  it('keeps Rebel and Imperial modules apart and demands the multi launcher on torpedo hulls', () => {
    const rebel = { key: 'REBEL_FIGHTER_Y_WING', role: 'TORPEDO', factionKey: 'REBEL_ALLIANCE' };
    const multi = { moduleType: 'Mehrfach-Torpedorampe' };
    expect(validateFit(rebel, [multi, { moduleType: 'Allianz-Hyperantrieb', faction: 'REBEL_ALLIANCE' }])).toEqual([]);
    expect(validateFit(rebel, [multi, { moduleType: 'Imperialer Zwillings-Ionenantrieb', faction: 'GALACTIC_EMPIRE' }])).toHaveLength(1);
    // a light launcher on a torpedo hull is both missing the multi launcher and not allowed by the role
    expect(validateFit(rebel, [{ moduleType: 'Protonentorpedo-Werfer' }])).toHaveLength(2);
    expect(validateFit({ ...rebel, role: 'PULSE' }, [{ moduleType: 'Protonentorpedo-Werfer' }])).toEqual([]);
    // Wrecks and droids have no player faction and take any module.
    expect(validateFit({ ...rebel, factionKey: 'OLDTIMER', role: 'PULSE' }, [{ moduleType: 'Imperialer Zwillings-Ionenantrieb', faction: 'GALACTIC_EMPIRE' }])).toEqual([]);
  });

  it('restricts blasters and launchers to the weapon profile of the role', () => {
    const light = 'Leichter Turbolaser';
    const heavy = 'Schwerer Turbolaser';
    const proton = 'Protonentorpedo-Werfer';
    const multi = 'Mehrfach-Torpedorampe';
    const empireLauncher = 'Imperiale Torpedorampe';
    // PULSE: heavy blasters and light launchers only
    expect([heavy, proton, empireLauncher].map((m) => weaponAllowedForRole('PULSE', m))).toEqual([true, true, true]);
    expect([light, multi].map((m) => weaponAllowedForRole('PULSE', m))).toEqual([false, false]);
    // TORPEDO: light blasters and the multi launcher only
    expect([light, multi].map((m) => weaponAllowedForRole('TORPEDO', m))).toEqual([true, true]);
    expect([heavy, proton, empireLauncher].map((m) => weaponAllowedForRole('TORPEDO', m))).toEqual([false, false, false]);
    // STANDARD: light blasters and light launchers only
    expect([light, proton, empireLauncher].map((m) => weaponAllowedForRole('STANDARD', m))).toEqual([true, true, true]);
    expect([heavy, multi].map((m) => weaponAllowedForRole('STANDARD', m))).toEqual([false, false]);
    // other modules and other roles are not restricted
    expect(weaponAllowedForRole('PULSE', 'Durastahl-Panzerung')).toBe(true);
    expect(weaponAllowedForRole('SCOUT', heavy)).toBe(true);
    expect(validateFit({ key: 'X', role: 'PULSE' }, [{ moduleType: light }])).toHaveLength(1);
  });

  it('accepts a consistent class and names every problem of a broken one', () => {
    expect(validateShipClassRules({ key: 'A', category: 'FIGHTER', role: 'PULSE', buildMode: 'HULL', sizeClass: 1 })).toEqual([]);
    expect(validateShipClassRules({ key: 'S', category: 'STATION', role: 'BASE' })).toEqual([]);
    const problems = validateShipClassRules({ key: 'B', category: 'FIGHTER', role: 'PULSE', buildMode: 'WRECK', sizeClass: 9, starterAllowed: true });
    expect(problems).toHaveLength(2);
    expect(validateShipClassRules({ key: 'C', category: 'CORVETTE', role: 'PULSE' })).toHaveLength(2);
  });
});
