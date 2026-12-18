import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ColonyEnvironmentScanDto } from '@swuniverse/shared';
import { MemoryRouter } from 'react-router-dom';

import type { Colony, ColonyDetailV2 } from '../types';
import { PanelInfo } from './PanelInfo';

vi.mock('../../../components/spacecraft/TransferDialog', () => ({
  TransferDialog: ({
    direction,
    shipId,
  }: {
    direction: string;
    shipId: number;
  }) => (
    <div>
      Transfer {direction} Schiff {shipId}
    </div>
  ),
}));

const colony = {
  id: 1,
  name: 'Testkolonie',
  energy: 20,
  energyMax: 40,
  population: 12,
  populationMax: 30,
  storageUsed: 4,
  storageMax: 20,
  posX: 2,
  posY: 2,
  celestialObject: {
    name: 'Testwelt',
    description: null,
    classId: 201,
  },
  starSystem: {
    id: 7,
    name: 'Testsystem',
    cx: 3,
    cy: 4,
    systemTypeId: 1,
    systemTypeName: 'Gelber Stern',
    maxX: 4,
    maxY: 4,
  },
  storage: [{ id: 1, commodityId: 1, amount: 4 }],
} satisfies Colony;

const detail = {
  population: {
    current: 12,
    max: 30,
    growth: 1,
    workers: 5,
    available: 7,
    housing: 30,
    housingFree: 18,
    housingMax: 30,
  },
  productionDeltas: [
    { commodityId: 1, name: 'Erz', nameShort: 'ERZ', amount: 3 },
    {
      commodityId: 1001,
      name: 'Ausbildungsgrad',
      nameShort: 'AUS',
      amount: 2,
    },
  ],
  orbitShips: [
    {
      id: 7,
      name: 'Eigenes Schiff',
      shipClassId: 101,
      status: 'ACTIVE',
      hull: 80,
      hullMax: 100,
      shields: 40,
      shieldsMax: 50,
      energy: 30,
      energyMax: 60,
      warpdrive: 8,
      warpdriveMax: 20,
      crew: 4,
      crewRequired: 3,
      crewMax: 6,
      hasEnoughCrew: true,
      canManage: true,
    },
    {
      id: 8,
      name: 'Zweites Schiff',
      shipClassId: 102,
      status: 'ACTIVE',
      hull: 70,
      hullMax: 100,
      shields: 20,
      shieldsMax: 50,
      energy: 10,
      energyMax: 60,
      warpdrive: 6,
      warpdriveMax: 20,
      crew: 2,
      crewRequired: 2,
      crewMax: 5,
      hasEnoughCrew: true,
      canManage: false,
    },
  ],
} as ColonyDetailV2;

const environmentScan = {
  bounds: { minX: 1, maxX: 3, minY: 1, maxY: 3 },
  fields: [
    {
      x: 2,
      y: 2,
      fieldTypeId: 1,
      fieldTypeName: 'Leerer Raum',
      celestialObject: {
        id: 21,
        objectType: 1,
        name: 'Testwelt',
        classId: 201,
      },
    },
  ],
  signatures: [
    {
      x: 2,
      y: 2,
      visibleCount: 2,
      shipId: 4711,
      shipName: 'Geheime Korvette',
    },
  ],
  sectorSignatures: [
    {
      spacecraftId: 31,
      shipClassId: 301,
      shipClassName: 'CR90-Korvette',
      spacecraftName: '[i]Tantive[/i]',
      fromDirection: 'WEST',
      toDirection: null,
      isCloaked: false,
      createdAt: '2026-10-23T10:00:00.000Z',
    },
  ],
  fadedSignatures: { uncloaked: 2, cloaked: 1 },
  colonyShields: [{ colonyId: 1, x: 2, y: 2, shielded: true }],
  anomalies: [],
} satisfies ColonyEnvironmentScanDto & {
  signatures: Array<
    ColonyEnvironmentScanDto['signatures'][number] & {
      shipId: number;
      shipName: string;
    }
  >;
};

const orbitProps = {
  commodityMap: {},
  onDisassembleShip: vi.fn(),
  onDefendShip: vi.fn(),
  onBlockadeShip: vi.fn(),
  onClearOrbitOrder: vi.fn(),
  onTransferShuttles: vi.fn(),
};

describe('PanelInfo', () => {
  it('renders the STU information hierarchy and opens orbit management', () => {
    const onOpenOrbitManagement = vi.fn();

    render(
      <MemoryRouter>
        <PanelInfo
          colony={colony}
          detail={detail}
          environmentScan={environmentScan}
          environmentScanError={null}
          onOpenOrbitManagement={onOpenOrbitManagement}
          orbitProps={orbitProps}
        />
      </MemoryRouter>,
    );

    const planetSection = screen
      .getByRole('heading', { name: 'Planet' })
      .closest('section');
    expect(planetSection).toBeTruthy();
    expect(
      within(planetSection as HTMLElement).getByRole('button', {
        name: 'Orbitalmanagement',
      }),
    ).toBeTruthy();
    expect(
      screen.getAllByRole('button', { name: 'Orbitalmanagement' }),
    ).toHaveLength(1);
    expect(
      screen.queryByRole('heading', { name: 'Orbitalmanagement' }),
    ).toBeNull();
    expect(
      screen.getByText('Eigenes Schiff').closest('a')?.getAttribute('href'),
    ).toBe('/spacecraft/7');
    expect(screen.queryByText('Zweites Schiff')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Schiffe auswählen' }));
    expect(
      screen.getByRole('dialog', { name: 'Schiffe im Orbit auswählen' }),
    ).toBeTruthy();
    expect(screen.getByText('Zweites Schiff').closest('a')).toBeNull();
    fireEvent.click(screen.getByText('Zweites Schiff'));
    fireEvent.click(screen.getByRole('button', { name: 'Entladen' }));
    expect(screen.getByText('Transfer TO_COLONY Schiff 8')).toBeTruthy();
    expect(screen.getByText('Hyperantrieb')).toBeTruthy();
    expect(screen.getByText('6/20')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Orbitalmanagement' }),
    ).toBeTruthy();
    expect(screen.getByText('Umgebungsscan')).toBeTruthy();
    expect(screen.getByText('CR90-Korvette')).toBeTruthy();
    expect(screen.getByText('Tantive').tagName).toBe('EM');
    expect(screen.getByText('Ungetarnt: 2')).toBeTruthy();
    expect(screen.getByText('Getarnt: 1')).toBeTruthy();
    expect(screen.getByText('Sternensystem')).toBeTruthy();
    expect(screen.getByText('Bevölkerung')).toBeTruthy();
    expect(screen.getByText('Effekte')).toBeTruthy();
    expect(screen.queryByText('Ereignisse')).toBeNull();
    const sectionHeadings = [
      'Schiffe im Orbit',
      'Planet',
      'Umgebungsscan',
      'Sternensystem',
      'Bevölkerung',
      'Effekte',
    ].map((heading) => screen.getByRole('heading', { name: heading }));
    for (let index = 1; index < sectionHeadings.length; index += 1) {
      expect(
        sectionHeadings[index - 1].compareDocumentPosition(
          sectionHeadings[index],
        ) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
    const scan = screen.getByRole('heading', {
      name: 'Umgebungsscan',
    }).parentElement;
    expect(scan).toBeTruthy();
    const informationRow = (planetSection as HTMLElement).parentElement;
    expect(
      informationRow?.classList.contains(
        'lg:grid-cols-[minmax(0,1.2fr)_auto_minmax(0,1fr)]',
      ),
    ).toBe(true);
    expect(informationRow?.children).toHaveLength(3);
    expect(informationRow?.children[0]).toBe(planetSection);
    expect(informationRow?.children[1]).toBe(scan);
    expect(informationRow?.children[2]).toBe(
      screen.getByRole('heading', { name: 'Sternensystem' }).closest('section'),
    );
    expect(informationRow?.children[2].textContent).toContain(
      'Typ: Gelber Stern',
    );
    expect(within(scan as HTMLElement).getAllByText('1')).toHaveLength(2);
    expect(within(scan as HTMLElement).getAllByText('3')).toHaveLength(2);
    expect(within(scan as HTMLElement).queryByText('X 1')).toBeNull();
    expect(within(scan as HTMLElement).queryByText('X 3')).toBeNull();
    expect(within(scan as HTMLElement).queryByText('Y 1')).toBeNull();
    expect(within(scan as HTMLElement).queryByText('Y 3')).toBeNull();
    expect(scan?.textContent).not.toContain('Geheime Korvette');
    expect(scan?.textContent).not.toContain('4711');
    const scanCellNames = within(scan as HTMLElement)
      .getAllByLabelText(/^\d+\|\d+:/)
      .map((cell) => cell.getAttribute('aria-label'));
    expect(scanCellNames).toContain(
      '2|2: Leerer Raum, Testwelt, 2 Signaturen, Kolonieschild',
    );
    expect(scanCellNames.join(' ')).not.toContain('Geheime Korvette');
    expect(scanCellNames.join(' ')).not.toContain('4711');
    const signature = within(scan as HTMLElement)
      .getAllByText('2')
      .find((node) => node.classList.contains('text-white'));
    expect(signature).toBeTruthy();
    expect(signature?.classList.contains('grid')).toBe(true);
    expect(signature?.classList.contains('place-items-center')).toBe(true);
    expect(signature?.classList.contains('drop-shadow-[0_1px_1px_black]')).toBe(
      true,
    );
    fireEvent.click(
      within(planetSection as HTMLElement).getByRole('button', {
        name: 'Orbitalmanagement',
      }),
    );
    expect(onOpenOrbitManagement).toHaveBeenCalledOnce();
  });

  it('keeps colony information visible when the local scan fails', () => {
    render(
      <MemoryRouter>
        <PanelInfo
          colony={colony}
          detail={detail}
          environmentScan={null}
          environmentScanError="Umgebungsscan nicht verfügbar"
          onOpenOrbitManagement={vi.fn()}
          orbitProps={orbitProps}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('Planet')).toBeTruthy();
    expect(screen.getByText('Bevölkerung')).toBeTruthy();
    expect(screen.getByText('Effekte')).toBeTruthy();
    expect(screen.queryByText('Ereignisse')).toBeNull();
    const scan = screen.getByText('Umgebungsscan').closest('section');
    expect(scan).toBeTruthy();
    expect(screen.getByText('Umgebungsscan nicht verfügbar')).toBeTruthy();
    expect(scan?.textContent).toContain('Umgebungsscan nicht verfügbar');
  });

  it('shows the next tick forecast above the panel', () => {
    render(
      <MemoryRouter>
        <PanelInfo
          colony={colony}
          detail={{
            ...detail,
            tickForecast: {
              deactivations: [
                { fieldIndex: 4, buildingId: 9, buildingName: 'Farm', reason: 'kein Wasser', commodityId: 3 },
              ],
              storageFull: { commodityId: 1, name: 'Durastahl' },
            },
          }}
          environmentScan={null}
          environmentScanError={null}
          onOpenOrbitManagement={vi.fn()}
          orbitProps={orbitProps}
        />
      </MemoryRouter>,
    );

    const hints = screen.getByRole('region', { name: 'Hinweise zum nächsten Tick' });
    expect(hints.textContent).toContain('Lager voll: Durastahl');
    expect(hints.textContent).toContain('Farm (Feld 4) wird im nächsten Tick abgeschaltet: kein Wasser');
  });

  it('shows no forecast block when the next tick changes nothing', () => {
    render(
      <MemoryRouter>
        <PanelInfo
          colony={colony}
          detail={{ ...detail, tickForecast: { deactivations: [], storageFull: null } }}
          environmentScan={null}
          environmentScanError={null}
          onOpenOrbitManagement={vi.fn()}
          orbitProps={orbitProps}
        />
      </MemoryRouter>,
    );

    expect(screen.queryByRole('region', { name: 'Hinweise zum nächsten Tick' })).toBeNull();
  });

  it('never links a foreign first orbit ship', () => {
    render(
      <MemoryRouter>
        <PanelInfo
          colony={colony}
          detail={{
            ...detail,
            orbitShips: [
              {
                ...detail.orbitShips[0],
                name: 'Fremdes Schiff',
                canManage: false,
              },
            ],
          }}
          environmentScan={environmentScan}
          environmentScanError={null}
          onOpenOrbitManagement={vi.fn()}
          orbitProps={orbitProps}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('Fremdes Schiff').closest('a')).toBeNull();
  });

  it('lays the space background under celestial objects in the environment scan', () => {
    render(
      <MemoryRouter>
        <PanelInfo
          colony={colony}
          detail={detail}
          environmentScan={environmentScan}
          environmentScanError={null}
          onOpenOrbitManagement={vi.fn()}
          orbitProps={orbitProps}
        />
      </MemoryRouter>,
    );

    const cell = screen.getByLabelText(/^2\|2: Leerer Raum, Testwelt/);
    const sources = Array.from(cell.querySelectorAll('img')).map((img) => img.getAttribute('src'));
    expect(sources).toHaveLength(2);
    expect(sources[0]).toBe('/assets/map/starmap/0303.png');
    expect(sources[1]).toContain('201');
  });

  it('shows anomalies from the environment scan with name and remaining duration', () => {
    render(
      <MemoryRouter>
        <PanelInfo
          colony={colony}
          detail={detail}
          environmentScan={{
            ...environmentScan,
            anomalies: [
              {
                x: 2,
                y: 2,
                type: 'SUBSPACE_ELLIPSE',
                name: 'Subraumellipse',
                remainingTicks: 1,
              },
            ],
          }}
          environmentScanError={null}
          onOpenOrbitManagement={vi.fn()}
          orbitProps={orbitProps}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('2|2: Subraumellipse (noch 1 Tick)')).toBeTruthy();
    expect(
      screen
        .getByLabelText(/^2\|2:/)
        .getAttribute('aria-label'),
    ).toContain('Anomalie: Subraumellipse (noch 1 Tick)');
  });

  it('closes the ship selector when the colony changes', () => {
    const { rerender } = render(
      <MemoryRouter>
        <PanelInfo
          colony={colony}
          detail={detail}
          environmentScan={environmentScan}
          environmentScanError={null}
          onOpenOrbitManagement={vi.fn()}
          orbitProps={orbitProps}
        />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Schiffe auswählen' }));
    expect(screen.getByText('Zweites Schiff')).toBeTruthy();

    rerender(
      <MemoryRouter>
        <PanelInfo
          colony={{ ...colony, id: 2 }}
          detail={detail}
          environmentScan={environmentScan}
          environmentScanError={null}
          onOpenOrbitManagement={vi.fn()}
          orbitProps={orbitProps}
        />
      </MemoryRouter>,
    );

    expect(
      screen.queryByRole('dialog', { name: 'Schiffe im Orbit auswählen' }),
    ).toBeNull();
  });

  it('lists each effect once with its icon and hides zero balances', () => {
    const effectDetail = {
      ...detail,
      productionDeltas: [
        { commodityId: 1001, name: 'Zufriedenheit', nameShort: 'ZUF', amount: 40 },
        { commodityId: 11, name: 'Phrik-Erz', nameShort: 'PHR', amount: 0 },
        { commodityId: 1508, name: 'Kyber-Kristall-Vorkommen', nameShort: 'KYB', amount: 2 },
      ],
      deposits: [
        { commodityId: 1508, name: 'Kyber-Kristall-Vorkommen', nameShort: 'KYB', amountLeft: 2, delta: 2, depleted: false },
      ],
    } satisfies ColonyDetailV2;
    render(
      <MemoryRouter>
        <PanelInfo colony={colony} detail={effectDetail} environmentScan={environmentScan}
          environmentScanError={null} onOpenOrbitManagement={vi.fn()} orbitProps={orbitProps} />
      </MemoryRouter>,
    );

    expect(screen.getAllByText('Kyber-Kristall-Vorkommen')).toHaveLength(1);
    expect(screen.queryByText('Phrik-Erz')).toBeNull();
    const happiness = screen.getByText('Zufriedenheit');
    expect(happiness.querySelector('img')?.getAttribute('src')).toContain('/commodities/1001');
  });

  it('shows the account-wide Grundversorgung and the Elend of the colony among the effects', () => {
    const socialDetail = {
      ...detail,
      social: {
        local: {
          primaryEffect: { commodityId: 1001, name: 'Hoffnung', value: 82 },
          secondaryEffect: { commodityId: 1601, name: 'Zuversicht', value: 0 },
          negativeEffect: 9,
          populationEffect: 9,
          misery: 6,
          miseryBreakdown: { workers: 48, fromWorkers: 5, fromUpgrades: 0, fromHousing: 1, total: 6 },
          miseryActive: false,
          lifeStandard: { commodityId: 1300, name: 'Grundversorgung', value: 364, absolute: 364, percent: 57 },
          accountLifeStandard: { absolute: 616, population: 1302, workers: 900, percent: 47 },
          generatedCrew: 14,
          workers: 456,
          population: 630,
        },
        global: { globalCrewLimit: 55, crewOnShips: 33, availableCrewOnColony: 0, inTraining: 0, trainableRemaining: 22 },
        calculatorDefaults: {
          primaryEffect: 82, secondaryEffect: 0, negativeEffect: 9, misery: 0, workers: 456,
          lifeStandardAbsolute: 616, accountPopulation: 1302, population: 630, generatedCrew: 14,
        },
      },
    } satisfies ColonyDetailV2;
    render(
      <MemoryRouter>
        <PanelInfo colony={colony} detail={socialDetail} environmentScan={environmentScan}
          environmentScanError={null} onOpenOrbitManagement={vi.fn()} orbitProps={orbitProps} />
      </MemoryRouter>,
    );

    expect(screen.getByText('Grundversorgung (Account)')).toBeTruthy();
    expect(screen.getByText('47 %')).toBeTruthy();
    expect(screen.getByText('Elend (wirkt noch nicht)')).toBeTruthy();
    expect(screen.getByText('-6')).toBeTruthy();
  });

  it('retains planetary defense, asteroid exhaustion, and deposits without a standalone shield section', () => {
    const retainedDetail = {
      ...detail,
      defense: {
        shields: { current: 25, max: 100, frequency: null },
        activeFunctionIds: [],
        energyPhalanx: false,
        particlePhalanx: false,
        antiParticle: false,
        torpedoTypeId: null,
      },
      planetaryDefense: [
        {
          fieldIndex: 7,
          buildingId: 70,
          buildingName: 'Abwehranlage',
          functionId: 800400016,
          functionName: 'Phalanx',
        },
      ],
      asteroidExhausted: true,
      deposits: [
        {
          commodityId: 9,
          name: 'Kristall',
          nameShort: 'KRI',
          amountLeft: 40,
          delta: -2,
          depleted: false,
        },
      ],
    } satisfies ColonyDetailV2;

    render(
      <MemoryRouter>
        <PanelInfo
          colony={{
            ...colony,
            celestialObject: { ...colony.celestialObject, objectType: 3 },
          }}
          detail={retainedDetail}
          environmentScan={environmentScan}
          environmentScanError={null}
          onOpenOrbitManagement={vi.fn()}
          orbitProps={orbitProps}
        />
      </MemoryRouter>,
    );

    expect(screen.queryByRole('heading', { name: 'Schilde' })).toBeNull();
    expect(
      screen.getByRole('heading', { name: 'Planetare Verteidigung' }),
    ).toBeTruthy();
    expect(screen.getByText('Feld 7: Abwehranlage')).toBeTruthy();
    expect(screen.getByText(/vollständig erschöpft/)).toBeTruthy();
    const effects = screen.getByRole('heading', {
      name: 'Effekte',
    }).parentElement;
    expect(effects?.textContent).toContain('Ausbildungsgrad+2');
    expect(within(effects as HTMLElement).getByText('Kristall')).toBeTruthy();
    expect(within(effects as HTMLElement).getByText('-2')).toBeTruthy();
    expect(
      within(effects as HTMLElement).getByText(
        'Asteroidenlagerstätten · accountgebunden',
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Vorkommen' })).toBeNull();
  });

  it('shows the orbit station, local time, rotation and the system map link (STU)', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date((75168 * 1000 + 40000) * 1000));
    try {
      render(
        <MemoryRouter>
          <PanelInfo
            colony={colony}
            detail={{
              ...detail,
              surface: { width: 10, rotationFactor: 87, layers: ['SURFACE'], hasUnderground: false },
              orbitStation: {
                id: 41, name: 'Außenposten Kessel', shipClassId: 5, shipClassKey: null,
                shipClassName: 'Außenposten', ownerId: 2, ownerName: 'Rivale', isOwn: false,
              },
            }}
            environmentScan={environmentScan}
            environmentScanError={null}
            onOpenOrbitManagement={vi.fn()}
            orbitProps={orbitProps}
          />
        </MemoryRouter>,
      );
    } finally {
      vi.useRealTimers();
    }

    const station = screen.getByRole('heading', { name: 'Station im Orbit' }).parentElement as HTMLElement;
    expect(within(station).getByText('Außenposten Kessel')).toBeTruthy();
    expect(within(station).getByText('Außenposten')).toBeTruthy();
    expect(within(station).getByText('Besitzer: Rivale')).toBeTruthy();
    expect(screen.getByText('11:06 Uhr')).toBeTruthy();
    expect(screen.getByAltText('Tag').getAttribute('src')).toBe('/assets/buttons/t_2.png');
    expect(screen.getByText('20h 52m 48s')).toBeTruthy();
    expect(screen.getByAltText('Eigenrotationsdauer').getAttribute('src')).toBe(
      '/assets/buttons/classm.png',
    );
    expect(screen.getByRole('link', { name: 'Testsystem' }).getAttribute('href')).toBe(
      '/database/systems/7',
    );
  });

  it('takes local time and rotation from the SWU ecosystem when present', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(11 * 60_000));
    try {
      render(
        <MemoryRouter>
          <PanelInfo
            colony={colony}
            detail={{
              ...detail,
              surface: { width: 10, rotationFactor: 87, layers: ['SURFACE'], hasUnderground: false },
            }}
            ecosystem={{
              archetype: 'Wüste', rotation: 'rotating', primaryBiome: 'Wüste', secondaryBiome: null,
              temperatureRangeK: null, solarOutputTJ: null, settlement: null,
              tidalLocked: false, zoneSlot: 2, dayNightSwitchMinutes: 10, dayNightPhaseHours: 0,
            }}
            environmentScan={environmentScan}
            environmentScanError={null}
            onOpenOrbitManagement={vi.fn()}
            orbitProps={orbitProps}
          />
        </MemoryRouter>,
      );
    } finally {
      vi.useRealTimers();
    }

    expect(screen.getByText('06:00 Uhr')).toBeTruthy();
    expect(screen.getByAltText('Morgen').getAttribute('src')).toBe('/assets/buttons/t_1.png');
    expect(screen.getByText('20h')).toBeTruthy();
    expect(screen.queryByText('Tagesdauer')).toBeNull();
  });

  it('has no station box without a visible station', () => {
    render(
      <MemoryRouter>
        <PanelInfo
          colony={colony}
          detail={{ ...detail, orbitStation: null }}
          environmentScan={environmentScan}
          environmentScanError={null}
          onOpenOrbitManagement={vi.fn()}
          orbitProps={orbitProps}
        />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('heading', { name: 'Station im Orbit' })).toBeNull();
  });
});
