import { shipCursorImage, shipImage } from './assets';

describe('ship graphics of frigates, destroyers and cruisers', () => {
  const files: Record<string, string> = {
    EMPIRE_FRIGATE_LANCER: 'lancer-frigate',
    EMPIRE_FRIGATE_ARDENT: 'ardent-frigate',
    SALVAGE_FRIGATE_MUNIFICENT: 'munificent-frigate',
    REBEL_DESTROYER_MC40A: 'mc40a-destroyer',
    REBEL_DESTROYER_MC75: 'mc75-destroyer',
    EMPIRE_DESTROYER_ARQUITENS: 'arquitens-destroyer',
    EMPIRE_DESTROYER_ARRESTOR: 'arrestor-destroyer',
    REBEL_CRUISER_MC80: 'mc80-cruiser',
    EMPIRE_CRUISER_IMPERIAL: 'imperial-i-cruiser',
    SALVAGE_CRUISER_VENATOR: 'venator-cruiser',
    SALVAGE_CRUISER_PROVIDENCE: 'providence-cruiser',
    EMPIRE_CRUISER_INTIMIDATOR: 'intimidator-cruiser',
  };

  it('has a side graphic and a cursor graphic for each class', () => {
    for (const [key, slug] of Object.entries(files)) {
      expect(shipImage(1, key)).toMatch(new RegExp(`/ships/${slug}\\.png$`));
      expect(shipCursorImage(key)).toMatch(new RegExp(`/ships/${slug}-cursor\\.png$`));
    }
  });
});
