import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { ColonyDetailV2, CommodityDef } from '../types';
import { PanelFabrication } from './PanelFabrication';

const commodityMap = {
  2: { id: 2, name: 'Durastahl', nameShort: 'Durastahl' },
  800000104: { id: 800000104, name: 'Turbolaser', nameShort: 'Turbolaser' },
} satisfies Record<number, CommodityDef>;

const catalog = [
  {
    itemKey: 'module.weapon.turbolaser-k1',
    queueType: 'MODULE',
    displayName: 'Turbolaser (Klasse 1)',
    outputCommodityId: 800000104,
    outputAmount: 1,
    shipyardGroup: 'OFFENSE_SYSTEMS',
    shipyardType: 'ENERGY_WEAPON',
    moduleClass: 1,
    buildingFunctionIds: [800400002],
    compatibleShipClassIds: [5],
    energyCost: 20,
    durationSeconds: 0,
    costs: [{ commodityId: 2, amount: 10 }],
    available: true,
  },
] as unknown as NonNullable<ColonyDetailV2['fabricationCatalog']>;

const queue = [
  {
    id: 7,
    queueType: 'MODULE',
    itemKey: 'module.weapon.turbolaser-k1',
    displayName: 'Turbolaser (Klasse 1)',
    amount: 4,
    outputCommodityId: 800000104,
    outputAmount: 4,
    buildingFunctionId: 800400002,
    functionName: 'Waffenfabrik',
    finishesAt: '2026-10-30T10:00:00Z',
    status: 'QUEUED',
  },
] as NonNullable<ColonyDetailV2['fabricationQueue']>;

function renderPanel(onStart = vi.fn(), onCancel = vi.fn()) {
  render(
    <PanelFabrication
      catalog={catalog}
      queue={queue}
      activeFunctionIds={[800400002]}
      functionId={800400002}
      commodityMap={commodityMap}
      storageAmounts={{ 800000104: 3 }}
      onStartFabrication={onStart}
      onCancelFabrication={onCancel}
    />,
  );
}

describe('PanelFabrication', () => {
  it('shows EPS cost, queued and stored amounts', () => {
    renderPanel();
    expect(screen.getByText('20 Energie')).toBeTruthy();
    expect(screen.getByText('In Bau: 4')).toBeTruthy();
    expect(screen.getByText('Lagernd: 3')).toBeTruthy();
  });

  it('shows repair components in the component construction menu', () => {
    const componentCatalog = [
      {
        itemKey: 'component.repair.spare-part',
        queueType: 'MODULE',
        displayName: 'Instandhaltungsset',
        outputCommodityId: 800000003,
        outputAmount: 1,
        buildingFunctionIds: [800400021],
        energyCost: 2,
        durationSeconds: 0,
        costs: [{ commodityId: 2, amount: 5 }],
        available: true,
      },
    ] as unknown as NonNullable<ColonyDetailV2['fabricationCatalog']>;

    render(
      <PanelFabrication
        catalog={componentCatalog}
        queue={[]}
        activeFunctionIds={[800400021]}
        functionId={800400021}
        commodityMap={{
          ...commodityMap,
          800000003: {
            id: 800000003,
            name: 'Instandhaltungsset',
            nameShort: 'Instandhaltungsset',
          },
        }}
        storageAmounts={{ 800000003: 6 }}
        onStartFabrication={vi.fn()}
        onCancelFabrication={vi.fn()}
      />,
    );

    expect(screen.getByText('Instandhaltungsset')).toBeTruthy();
    expect(screen.queryByLabelText('Rumpf')).toBeNull();
    expect(screen.getByText('Lagernd: 6')).toBeTruthy();
    expect(screen.getByText('In Bau: 0')).toBeTruthy();
  });

  it("lists only the opened fab's module types, collapsed", () => {
    const shield = {
      ...catalog[0],
      itemKey: 'module.shield.k1',
      displayName: 'Deflektorschild (Klasse 1)',
      shipyardType: 'SHIELDS',
      buildingFunctionIds: [800400005],
    };
    const torpedoBank = {
      ...catalog[0],
      itemKey: 'module.torpedo-bank.k1',
      displayName: 'Torpedorampe (Klasse 1)',
      shipyardType: 'TORPEDO_BANK',
    };
    render(
      <PanelFabrication
        catalog={[catalog[0], shield, torpedoBank] as typeof catalog}
        queue={[]}
        activeFunctionIds={[800400002, 800400005]}
        functionId={800400002}
        commodityMap={commodityMap}
        onStartFabrication={vi.fn()}
        onCancelFabrication={vi.fn()}
      />,
    );
    expect(screen.getByText('Energiewaffe')).toBeTruthy();
    expect(screen.getByText('Torpedorampe')).toBeTruthy();
    expect(screen.queryByText('Schilde')).toBeNull();
    expect(screen.queryByText('Turbolaser (Klasse 1)')).toBeNull();
    fireEvent.click(screen.getByText('Energiewaffe'));
    expect(screen.getByText('Turbolaser (Klasse 1)')).toBeTruthy();
  });

  it('builds torpedoes per row with the entered amount', async () => {
    const onStart = vi.fn();
    const torpedo = {
      ...catalog[0],
      itemKey: 'torpedo.proton',
      queueType: 'TORPEDO',
      displayName: 'Protonentorpedo',
      shipyardType: undefined,
      buildingFunctionIds: [800400030],
    };
    render(
      <PanelFabrication
        catalog={[torpedo] as typeof catalog}
        queue={[]}
        activeFunctionIds={[800400030]}
        functionId={800400030}
        commodityMap={commodityMap}
        onStartFabrication={onStart}
        onCancelFabrication={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByLabelText('Menge Protonentorpedo'), {
      target: { value: '5' },
    });
    fireEvent.click(screen.getByText('Herstellen'));
    await waitFor(() =>
      expect(onStart).toHaveBeenCalledWith('torpedo.proton', 'TORPEDO', 800400030, 5),
    );
  });

  it('cancels a partial amount', async () => {
    const onCancel = vi.fn();
    renderPanel(vi.fn(), onCancel);
    fireEvent.change(
      screen.getByLabelText('Abbruchmenge Turbolaser (Klasse 1)'),
      { target: { value: '2' } },
    );
    fireEvent.click(screen.getByText('Abbrechen'));
    await waitFor(() => expect(onCancel).toHaveBeenCalledWith(7, 2));
  });

  it('hides developer metadata', () => {
    renderPanel();
    expect(screen.queryByText(/STU:|Bundle|Tech /)).toBeNull();
  });

  describe('plan filter, account stock and batch order', () => {
    const buildplans = [
      {
        id: 1,
        shipClassId: 5,
        name: 'Jäger Alpha',
        signature: 's',
        moduleSelections: [
          { slotId: 'w1', commodityId: 800000104 },
          { slotId: 'w2', commodityId: 800000104 },
        ],
        moduleCommodityIds: [800000104, 800000104],
        moduleTypes: [],
        canDelete: true,
      },
    ] as NonNullable<ColonyDetailV2['buildplans']>;
    const layouts = [
      {
        shipClassId: 5,
        slots: [{ slotId: 'w1', moduleCategory: 'ENERGY_WEAPON' }],
      },
    ] as unknown as NonNullable<ColonyDetailV2['shipyard']['shipClassLayouts']>;

    function renderRich(
      overrides: Partial<React.ComponentProps<typeof PanelFabrication>> = {},
    ) {
      render(
        <PanelFabrication
          catalog={catalog}
          queue={[]}
          activeFunctionIds={[800400002]}
          functionId={800400002}
          commodityMap={commodityMap}
          storageAmounts={{ 2: 15, 800000104: 3 }}
          energy={30}
          buildplans={buildplans}
          shipClasses={[{ id: 5, name: 'Jäger' }]}
          shipClassLayouts={layouts}
          onOpenCommodityLocations={vi.fn()}
          onStartFabrication={vi.fn()}
          onStartFabricationBatch={vi.fn()}
          onCancelFabrication={vi.fn()}
          {...overrides}
        />,
      );
    }

    it('filters by buildplan and shows the required count', () => {
      renderRich();
      expect(screen.getByLabelText('Bauplan')).toBeTruthy();
      fireEvent.change(screen.getByLabelText('Bauplan'), {
        target: { value: '1' },
      });
      expect(screen.getByText('Benötigt: 2')).toBeTruthy();
    });

    it('shows STU filter defaults', () => {
      renderRich();
      expect(screen.getByDisplayValue('Alle Rümpfe')).toBeTruthy();
      expect(screen.getByDisplayValue('Alle Baupläne')).toBeTruthy();
    });

    it('hides modules that do not fit the chosen hull', () => {
      renderRich({
        catalog: [
          { ...catalog[0], compatibleShipClassIds: [6] },
        ] as typeof catalog,
      });
      fireEvent.change(screen.getByLabelText('Rumpf'), {
        target: { value: '5' },
      });
      expect(screen.getByText('Keine passenden Module.')).toBeTruthy();
    });

    it('limits plans to the chosen hull and keeps the hull when a plan is picked', () => {
      renderRich({
        buildplans: [
          ...buildplans,
          { ...buildplans[0], id: 2, shipClassId: 6, name: 'Kreuzer Beta' },
        ],
        shipClasses: [
          { id: 5, name: 'Jäger' },
          { id: 6, name: 'Kreuzer' },
        ],
        shipClassLayouts: [...layouts, { ...layouts[0], shipClassId: 6 }],
      });
      fireEvent.change(screen.getByLabelText('Rumpf'), {
        target: { value: '5' },
      });
      expect(screen.queryByText('Kreuzer Beta')).toBeNull();
      fireEvent.change(screen.getByLabelText('Bauplan'), {
        target: { value: '1' },
      });
      expect((screen.getByLabelText('Rumpf') as HTMLSelectElement).value).toBe(
        '5',
      );
      expect(screen.getByText('Benötigt: 2')).toBeTruthy();
    });

    it('shows account-wide stock next to local stock and opens locations', async () => {
      const onOpen = vi.fn();
      renderRich({
        onOpenCommodityLocations: onOpen,
        loadTotals: async () => ({ 800000104: 9 }),
      });
      const button = await screen.findByText('Lagernd: 9');
      expect(screen.getByText(/\(lokal 3\)/)).toBeTruthy();
      fireEvent.click(button);
      expect(onOpen).toHaveBeenCalledWith(800000104, button);
    });

    it('previews total cost with shortfalls and sends the batch', async () => {
      const onBatch = vi.fn(async () => ({
        items: [
          {
            itemKey: 'module.weapon.turbolaser-k1',
            requested: 2,
            accepted: 1,
            message: 'Es wurden 1 von 2 Modulen in Auftrag gegeben',
          },
        ],
        message: '1 von 1 Aufträgen angenommen',
      }));
      renderRich({ onStartFabricationBatch: onBatch });
      fireEvent.change(screen.getByLabelText('Menge Turbolaser (Klasse 1)'), {
        target: { value: '2' },
      });
      // 2 x 10 Durastahl (have 15), 2 x 20 energy (have 30)
      expect(screen.getByText('Fehlmenge Durastahl: 5')).toBeTruthy();
      expect(screen.getByText('Fehlmenge Energie: 10')).toBeTruthy();
      fireEvent.click(screen.getByText('Modulherstellung'));
      await waitFor(() =>
        expect(onBatch).toHaveBeenCalledWith(800400002, [
          { itemKey: 'module.weapon.turbolaser-k1', amount: 2 },
        ]),
      );
      expect(
        await screen.findByText('Es wurden 1 von 2 Modulen in Auftrag gegeben'),
      ).toBeTruthy();
    });

    it('keeps the results of ordered groups and clears their amounts when a later group fails', async () => {
      const second = {
        ...catalog[0],
        itemKey: 'module.weapon.ionenkanone-k1',
        displayName: 'Ionenkanone (Klasse 1)',
        buildingFunctionIds: [800400003],
      };
      const onBatch = vi
        .fn()
        .mockResolvedValueOnce({
          items: [
            {
              itemKey: catalog[0].itemKey,
              requested: 1,
              accepted: 1,
              message: 'Turbolaser bestellt',
            },
          ],
          message: '1 von 1 Aufträgen angenommen',
        })
        .mockRejectedValueOnce(new Error('Fabrik 11 nicht verfügbar'));
      renderRich({
        catalog: [catalog[0], second] as typeof catalog,
        activeFunctionIds: [800400002, 800400003],
        functionId: null,
        onStartFabricationBatch: onBatch,
      });
      fireEvent.change(screen.getByLabelText('Menge Turbolaser (Klasse 1)'), {
        target: { value: '1' },
      });
      fireEvent.change(screen.getByLabelText('Menge Ionenkanone (Klasse 1)'), {
        target: { value: '1' },
      });
      fireEvent.click(screen.getByText('Modulherstellung'));

      expect(await screen.findByText('Fabrik 11 nicht verfügbar')).toBeTruthy();
      expect(screen.getByText('Turbolaser bestellt')).toBeTruthy();
      expect(
        (
          screen.getByLabelText(
            'Menge Turbolaser (Klasse 1)',
          ) as HTMLInputElement
        ).value,
      ).toBe('');
      expect(
        (
          screen.getByLabelText(
            'Menge Ionenkanone (Klasse 1)',
          ) as HTMLInputElement
        ).value,
      ).toBe('1');
    });
  });
});
