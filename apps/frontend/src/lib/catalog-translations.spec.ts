import { applyLocale } from './i18n';
import { catalogReady } from './catalog-translations';
import { catalogText, serverText, setCatalog, translatePayload } from './server-text';

const CATALOG = {
  Nahrung: 'Food',
  Wohnkomplex: 'Residential Complex',
  'Leichter Turbolaser': 'Light Turbolaser',
  Hoffnung: 'Hope',
  Grundlagenforschung: 'Basic Research',
};

beforeEach(() => {
  applyLocale('en');
  setCatalog('en', CATALOG);
});
afterEach(() => {
  applyLocale('de');
  vi.unstubAllGlobals();
});

describe('catalog names', () => {
  it('translates them wherever the API names a catalog entry', () => {
    expect(
      translatePayload(
        {
          inventory: [{ commodityId: 1, name: 'Nahrung', amount: 5 }],
          fields: [{ buildingName: 'Wohnkomplex', shipClassName: 'Leichter Turbolaser' }],
          usableCommodities: [{ id: 1, name: 'Nahrung' }],
          commodities: { 12: { name: 'Nahrung' } },
          fabricationCatalog: [{ itemKey: 'x', displayName: 'Leichter Turbolaser', moduleType: 'Leichter Turbolaser' }],
          options: [{ sourceCommodityId: 1, sourceName: 'Nahrung', targetName: 'Hoffnung' }],
        },
        '/colonies/5',
      ),
    ).toEqual({
      inventory: [{ commodityId: 1, name: 'Food', amount: 5 }],
      fields: [{ buildingName: 'Residential Complex', shipClassName: 'Light Turbolaser' }],
      usableCommodities: [{ id: 1, name: 'Food' }],
      commodities: { 12: { name: 'Food' } },
      // The module type stays: the shipyard compares it with fixed German values.
      fabricationCatalog: [{ itemKey: 'x', displayName: 'Light Turbolaser', moduleType: 'Leichter Turbolaser' }],
      options: [{ sourceCommodityId: 1, sourceName: 'Food', targetName: 'Hope' }],
    });
    expect(translatePayload([{ id: 3, name: 'Grundlagenforschung' }], '/research/tree')).toEqual([{ id: 3, name: 'Basic Research' }]);
    expect(translatePayload([{ id: 1, name: 'Nahrung' }], '/colonies/commodities/all')).toEqual([{ id: 1, name: 'Food' }]);
  });

  it('never touches names that players chose', () => {
    const own = {
      name: 'Hoffnung',
      ships: [{ id: 1, shipClassId: 2, name: 'Hoffnung' }],
      fleet: { id: 4, name: 'Hoffnung' },
      crew: [{ id: 1, name: 'Hoffnung' }],
      buildplans: [{ id: 1, name: 'Hoffnung', moduleTypes: ['Leichter Turbolaser'] }],
      user: { id: 7, username: 'Hoffnung', displayName: 'Hoffnung' },
      colonyName: 'Hoffnung',
      spacecraftName: 'Hoffnung',
      tradePostName: 'Hoffnung',
      targetName: 'Hoffnung',
      buildPlanName: 'Hoffnung',
    };
    for (const path of ['/colonies/5', '/spacecraft/9', '/starmap/systems/3', '/database/commodities/1/locations', ''])
      expect(translatePayload(own, path)).toEqual(own);
  });

  it('leaves the administration German', () => {
    expect(translatePayload([{ commodityId: 1, name: 'Nahrung' }], '/admin/game-data')).toEqual([{ commodityId: 1, name: 'Nahrung' }]);
  });

  it('translates them inside messages, with and without an amount', () => {
    expect(serverText('Nicht genug Nahrung: benötigt 5, vorhanden 2')).toContain('Food');
    expect(serverText('Der Alte (Hoffnung) wurde storniert. Erstattet: 5 Nahrung, 1.200 Hoffnung.')).toContain('5 Food, 1.200 Hope');
  });

  it('keeps unknown texts and shows German again after switching back', () => {
    expect(catalogText('Neue Ware')).toBe('Neue Ware');
    applyLocale('de');
    expect(catalogText('Nahrung')).toBe('Nahrung');
  });

  it('knows planet types with their addition', () => {
    expect(translatePayload([{ name: 'Wüste (Gebunden, Mond)' }], '/database/planet-types')).toEqual([{ name: 'Desert (Tidally Locked, Moon)' }]);
  });
});

describe('loading', () => {
  it('needs no request in German', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    applyLocale('de');
    await catalogReady();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('tries again after a failure and then keeps the texts', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValue(new Response(JSON.stringify({ Nahrung: 'Rations' })));
    vi.stubGlobal('fetch', fetchMock);
    await catalogReady();
    expect(catalogText('Nahrung')).toBe('Food');
    await Promise.all([catalogReady(), catalogReady()]);
    await catalogReady();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(catalogText('Nahrung')).toBe('Rations');
  });
});
