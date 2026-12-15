import { classifyZoneOres } from './swu-zone-ores';
import { catalogIds } from '../game-data/testing/real-game-data';

const commodityId = (sourceId: number) => catalogIds.commodity.map[String(sourceId)];
const names: Record<number, string> = {
  [commodityId(1511)]: 'Phrik', [commodityId(1508)]: 'Kyber', [commodityId(1505)]: 'Hypermaterie',
  [commodityId(1513)]: 'Laminanium', [commodityId(1514)]: 'Quadranium',
};
const nameOf = (id: number) => names[id] ?? String(id);
// Polar-Zone (Buchstabe A) aus swu-letter-resources.yaml
const polarPlanet = new Map([[commodityId(1511), 9], [commodityId(1508), 4], [commodityId(1505), 15], [commodityId(1513), 3], [commodityId(1514), 1]]);
const polarMoon = new Map([[commodityId(1511), 6], [commodityId(1508), 3], [commodityId(1505), 9], [commodityId(1513), 1]]);

describe('classifyZoneOres', () => {
  it('planet: base ores by threshold, Sondererz rich, Sekundaererz trace', () => {
    expect(classifyZoneOres(polarPlanet, false, nameOf).map((o) => [o.name, o.tier, o.sources])).toEqual([
      ['Phrik', 'rich', 9],
      ['Kyber', 'rich', 4],
      ['Hypermaterie', 'rich', 15],
      ['Laminanium', 'rich', 3],
      ['Quadranium', 'trace', 1],
    ]);
  });

  it('moon: only the Sondererz, as trace', () => {
    const ores = classifyZoneOres(polarMoon, true, nameOf);
    expect(ores.map((o) => [o.name, o.tier, o.sources])).toEqual([
      ['Phrik', 'rich', 6],
      ['Kyber', 'rich', 3],
      ['Hypermaterie', 'rich', 9],
      ['Laminanium', 'trace', 1],
    ]);
  });
});
