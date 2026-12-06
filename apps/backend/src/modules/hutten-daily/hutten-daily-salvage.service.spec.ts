jest.mock('../starmap/entities/layer.entity', () => ({ Layer: class Layer {} }));
jest.mock('../spacecraft/entities/spacecraft-wreck.entity', () => ({ SpacecraftWreck: class SpacecraftWreck {} }));
jest.mock('../spacecraft/transfer.service', () => ({ TransferService: class TransferService {} }));
jest.mock('../trade/entities/trade-deal.entity', () => ({ TradeDeal: class TradeDeal {} }));
jest.mock('../trade/trade-deal.service', () => ({ TradeDealService: class TradeDealService {} }));
jest.mock('../websocket/game.gateway', () => ({ GameGateway: class GameGateway {} }));
jest.mock('./hutten-daily.service', () => ({ HUTTEN_DAILY_RANDOM: 'R', HuttenDailyService: class HuttenDailyService {} }));

import { ELIGIBLE_LOCATIONS_SQL, sectorBounds } from './hutten-daily-salvage.service';

describe('sectorBounds', () => {
  const layer = { id: 1, width: 48, height: 48, sectorSize: 12 };

  it('berechnet die Felder eines Sektors (12x12, ab 1)', () => {
    expect(sectorBounds(layer, 0, 0)).toEqual({ layerId: 1, minX: 1, maxX: 12, minY: 1, maxY: 12 });
    expect(sectorBounds(layer, 0, 1)).toEqual({ layerId: 1, minX: 1, maxX: 12, minY: 13, maxY: 24 });
    expect(sectorBounds(layer, 3, 3)).toEqual({ layerId: 1, minX: 37, maxX: 48, minY: 37, maxY: 48 });
  });

  it('schneidet am Kartenrand ab', () => {
    expect(sectorBounds({ id: 2, width: 30, height: 30, sectorSize: 20 }, 1, 1)).toMatchObject({ minX: 21, maxX: 30 });
  });
});

describe('Fundort-Abfrage', () => {
  it('schließt Handelsposten, Stationen, Kolonien, Sonnen und unpassierbare Felder aus', () => {
    expect(ELIGIBLE_LOCATIONS_SQL).toContain('trade_posts');
    expect(ELIGIBLE_LOCATIONS_SQL).toContain("s.kind = 'STATION'");
    expect(ELIGIBLE_LOCATIONS_SQL).toContain('colonies');
    expect(ELIGIBLE_LOCATIONS_SQL).toContain('9001, 9002');
    expect(ELIGIBLE_LOCATIONS_SQL).toContain('t.passable = true');
    expect(ELIGIBLE_LOCATIONS_SQL).toContain('"isPassable" = true');
  });
});
