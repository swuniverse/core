import { applyShipClassCrewRules } from './ship-class-crew-rules';

const def = (key: string, category: string, crewMin: number, crewMax: number) => ({ key, category, crewMin, crewMax });

describe('applyShipClassCrewRules', () => {
  it('gives design fighters one pilot and one jump seat', () => {
    expect(applyShipClassCrewRules(def('REBEL_FIGHTER_B_WING', 'FIGHTER', 1, 1), true)).toMatchObject({ crewMin: 1, crewMax: 2 });
  });

  it('keeps droids crewless', () => {
    expect(applyShipClassCrewRules(def('SALVAGE_FIGHTER_VULTURE_DROID', 'FIGHTER', 0, 0), true)).toMatchObject({ crewMin: 0, crewMax: 0 });
    expect(applyShipClassCrewRules(def('SALVAGE_CORVETTE_C9979', 'CORVETTE', 0, 10), false)).toMatchObject({ crewMin: 0, crewMax: 0 });
  });

  it('lets passenger shuttles carry 10 and freighters 5 passengers, droids included', () => {
    expect(applyShipClassCrewRules(def('REBEL_SHUTTLE_U_WING', 'FIGHTER', 1, 5), false)).toMatchObject({ crewMax: 11 });
    expect(applyShipClassCrewRules(def('SALVAGE_SHUTTLE_SHEATHIPEDE', 'FIGHTER', 0, 0), false)).toMatchObject({ crewMin: 0, crewMax: 10 });
    expect(applyShipClassCrewRules(def('REBEL_FREIGHTER_HAWK', 'FREIGHTER', 1, 2), false)).toMatchObject({ crewMax: 6 });
    expect(applyShipClassCrewRules(def('SALVAGE_FREIGHTER_MAXILLIPEDE', 'FREIGHTER', 0, 0), false)).toMatchObject({ crewMax: 5 });
    expect(applyShipClassCrewRules(def('NEUTRAL_FREIGHTER_YT1300', 'FREIGHTER', 2, 8), false)).toMatchObject({ crewMax: 8 });
  });
});
