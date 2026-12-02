import { ColonyProjectionService } from './colony-projection.service';

describe('ColonyProjectionService shipyard designer base stats', () => {
  const rump = {
    stuRumpId: 1201,
    stuName: 'STU fighter',
    moduleLevel: 1,
    baseCrew: 0,
    maxCrew: 5,
    baseEps: 80,
    baseReactor: 40,
    baseHull: 155,
    baseShield: 155,
    baseDamage: 12,
    baseSensorRange: 2,
    baseEvadeChance: 30,
    baseHitChance: 70,
    baseWarpdrive: 80,
    specialSlots: 0,
    epsCost: 90,
  };
  const service = Object.assign(Object.create(ColonyProjectionService.prototype), {
    gameData: {
      getShipClassDefByKey: (key: string) => (key === 'REBEL_FIGHTER_X_WING' ? { stuRumpId: 1201 } : undefined),
      getCombatFormulas: () => ({ damage: { base_multiplier: 1 }, ship_class_modifiers: { FIGHTER: { damage: 2 } } }),
      getShipyardRumpStats: (id?: number | null) => (id === 1201 ? rump : undefined),
    },
  }) as { shipyardBaseStats: (shipClass: unknown) => unknown };

  it('shows the class balance values and keeps the rump build data', () => {
    expect(
      service.shipyardBaseStats({
        key: 'REBEL_FIGHTER_X_WING',
        category: 'FIGHTER',
        sizeClass: 1,
        hullBase: 150,
        shieldBase: 60,
        epsBase: 70,
        reactorBase: 35,
        sensorRangeBase: 3,
        warpdriveBase: 90,
        evadeBase: 40,
      }),
    ).toEqual({
      ...rump,
      baseHull: 150,
      baseShield: 60,
      baseEps: 70,
      baseReactor: 35,
      baseSensorRange: 3,
      baseWarpdrive: 90,
      baseEvadeChance: 40,
      damageFactor: 2,
      standardLevel: 1,
    });
  });

  it('has no preview without an STU rump', () => {
    expect(service.shipyardBaseStats({ key: 'UNKNOWN' })).toBeNull();
  });
});
