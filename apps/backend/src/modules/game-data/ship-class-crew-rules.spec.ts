import { applyShipClassCrewRules } from './ship-class-crew-rules';

const def = (key: string, category: string, crewMin: number, crewMax: number, buildMode = 'MODULE', sizeClass = 1) => ({
  key, category, crewMin, crewMax, buildMode, sizeClass,
});

describe('applyShipClassCrewRules', () => {
  it('gives design fighters one pilot and one jump seat', () => {
    expect(applyShipClassCrewRules(def('REBEL_FIGHTER_B_WING', 'FIGHTER', 1, 1, 'HULL'), true)).toMatchObject({ crewMin: 1, crewMax: 2 });
  });

  it('gives droid hulls a fifth of the crew of a crewed ship of their size, rounded down', () => {
    const droid = (key: string, category: string, size: number) => applyShipClassCrewRules(def(key, category, 0, 10, 'DROID', size), false);
    expect(droid('SALVAGE_FIGHTER_VULTURE_DROID', 'FIGHTER', 1)).toMatchObject({ crewMin: 0, crewMax: 0 });
    expect(droid('SALVAGE_CORVETTE_C9979', 'CORVETTE', 2)).toMatchObject({ crewMin: 1, crewMax: 1 });
    expect(droid('SALVAGE_FRIGATE_MUNIFICENT', 'FRIGATE', 3)).toMatchObject({ crewMin: 2, crewMax: 2 });
    expect(droid('SALVAGE_CRUISER_PROVIDENCE', 'CRUISER', 5)).toMatchObject({ crewMin: 12, crewMax: 12 });
  });

  it('lets passenger shuttles carry 10 and freighters 5 passengers, droids included', () => {
    expect(applyShipClassCrewRules(def('REBEL_SHUTTLE_U_WING', 'FIGHTER', 1, 5, 'HULL'), false)).toMatchObject({ crewMax: 11 });
    expect(applyShipClassCrewRules(def('SALVAGE_SHUTTLE_SHEATHIPEDE', 'FIGHTER', 0, 0, 'DROID', 1), false)).toMatchObject({ crewMin: 0, crewMax: 10 });
    expect(applyShipClassCrewRules(def('REBEL_FREIGHTER_HAWK', 'FREIGHTER', 1, 2), false)).toMatchObject({ crewMax: 6 });
    expect(applyShipClassCrewRules(def('SALVAGE_FREIGHTER_MAXILLIPEDE', 'FREIGHTER', 0, 0, 'DROID', 0), false)).toMatchObject({ crewMin: 0, crewMax: 5 });
    expect(applyShipClassCrewRules(def('SALVAGE_CRUISER_LUCREHULK', 'FREIGHTER', 1, 6, 'DROID', 5), false)).toMatchObject({ crewMin: 12, crewMax: 17 });
    expect(applyShipClassCrewRules(def('NEUTRAL_FREIGHTER_YT1300', 'FREIGHTER', 2, 8), false)).toMatchObject({ crewMax: 8 });
  });

  it('gives every crewed cruiser room for 100 crew, droid cruisers keep their small crew', () => {
    expect(applyShipClassCrewRules(def('REBEL_CRUISER_MC80', 'CRUISER', 10, 56, 'MODULE', 5), false)).toMatchObject({ crewMin: 10, crewMax: 100 });
    expect(applyShipClassCrewRules(def('EMPIRE_CRUISER_IMPERIAL', 'CRUISER', 10, 56, 'MODULE', 5), false)).toMatchObject({ crewMax: 100 });
  });
});
