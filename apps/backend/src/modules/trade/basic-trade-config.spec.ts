import { catalogDomains } from '../game-data/testing/real-game-data';
describe('basic trade configuration (tmw-T7b)', () => {
  const config = catalogDomains.trade_torpedoes.trade as {networks:number[];commodities:{commodityId:number;startValue:number}[]};

  it('offers exactly the STU basic trade commodities at their oldest STU test rates in both faction networks', () => {
    expect(config.networks).toEqual([800100001, 800100002]);
    expect(config.commodities).toEqual([
      { commodityId: 800000276, startValue: 189643 },
      { commodityId: 800000343, startValue: 94492 },
      { commodityId: 800000284, startValue: 54151 },
    ]);
  });

  it('refers to Doonium, Kunststoff and Durastahl-Legierung', () => {
    const entries = catalogDomains.commodities.commodities as {id:number;name:string}[];
    const names = config.commodities.map(({ commodityId }) => entries.find((entry) => entry.id === commodityId)?.name);
    expect(names).toEqual(['Doonium', 'Kunststoff', 'Durastahl-Legierung']);
  });
});
