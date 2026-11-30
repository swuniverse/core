import { NPC_OUTPOSTS, shipNumber } from './npc-fleet.definitions';

describe('NPC outposts', () => {
  it('counts ships up with two digits', () => {
    expect([0, 8, 9].map(shipNumber)).toEqual(['01', '09', '10']);
  });

  it('stations four squadrons of ten fighters plus one cruiser per faction outpost', () => {
    const factionOutposts = NPC_OUTPOSTS.filter((outpost) => !outpost.neutral);
    expect(factionOutposts).toHaveLength(2);
    for (const outpost of factionOutposts) {
      expect(outpost.squadrons).toHaveLength(4);
      expect(outpost.squadrons.every((s) => s.count === 10)).toBe(true);
    }
    expect(NPC_OUTPOSTS[0].flagship.shipClassKey).toBe('REBEL_CRUISER_TON_FALK');
    expect(NPC_OUTPOSTS[1].flagship.shipClassKey).toBe('EMPIRE_CRUISER_QUASAR_FIRE');
  });

  it('adds the neutral Hutt station The Roost without squadrons', () => {
    const neutral = NPC_OUTPOSTS.filter((outpost) => outpost.neutral);
    expect(neutral.map((outpost) => [outpost.owner, outpost.flagship.shipClassKey, outpost.squadrons.length])).toEqual([
      ['HUTT_CARTEL', 'NEUTRAL_STATION_ROOST', 0],
    ]);
  });

  it('uses the requested BBCode names', () => {
    expect(NPC_OUTPOSTS[0].squadrons[0].fleetName).toBe('[color=red]Rot[/color] Staffel');
    expect(NPC_OUTPOSTS[1].squadrons[3].shipPrefix).toBe('[color=#a0a0a0]Delta[/color]');
  });
});
