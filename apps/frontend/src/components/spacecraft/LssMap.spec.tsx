import { act, fireEvent, render, screen } from '@testing-library/react';
import { LssMap, type LocalMapGalaxy, type LocalMapSystem } from './LssMap';

const cloud = vi.hoisted(() => ({ getNebulaCloudDomStyle: vi.fn() }));
vi.mock('../../lib/nebula-cloud', () => ({ getNebulaCloudDomStyle: cloud.getNebulaCloudDomStyle }));

vi.mock('../../lib/assets', () => ({
  anomalyImage: (type: string) => `/anomaly-${type.toLowerCase()}.png`,
  shipCursorImage: (key?: string | null) => (key ? `/cursor-${key}.png` : null),
  planetThumbnail: (classId: number) => `/planet-${classId}.png`,
  spaceBackgroundTile: () => '/space.png',
  starTileImage: (tileId: number) => `/star-${tileId}.png`,
  systemTypeImage: () => '/system.png',
}));

function systemMap(
  classId: number,
  objectType = 1,
  isColonizable = false,
): LocalMapSystem {
  return {
    mode: 'system',
    shipX: 1,
    shipY: 13,
    sensorRange: 1,
    bounds: { minX: 1, maxX: 1, minY: 14, maxY: 14 },
    systemId: 1,
    systemName: 'Testsystem',
    systemTypeId: 1058,
    stars: [{ centerX: 1, centerY: 14, role: 'primary' }],
    fields: [
      {
        id: 1,
        sx: 1,
        sy: 14,
        fieldType: { id: 1, key: 'EMPTY_SPACE', name: 'Weltraum' },
        celestialObjectId: 10,
        celestialObject: {
          id: 10,
          name: 'Testobjekt',
          objectType,
          classId,
          posX: 1,
          posY: 14,
          isColonizable,
        },
      },
    ],
    canEnterSystem: false,
    canLeaveSystem: false,
  };
}

describe('LssMap', () => {
  beforeEach(() => {
    cloud.getNebulaCloudDomStyle.mockReset().mockImplementation((_index, x, y) => ({
      backgroundImage: `url(/cloud-${x}-${y}.png)`,
      backgroundSize: '100% 100%',
    }));
  });

  it('shows supplied texture and a known empty-space halo while ignoring redacted metadata', () => {
    const visual = { version: 2 as const, seed: 'known-cloud', width: 10, height: 10, density: 'RICH' as const };
    const localMap: LocalMapGalaxy = {
      mode: 'galaxy',
      shipX: 1,
      shipY: 1,
      sensorRange: 1,
      bounds: { minX: 1, maxX: 5, minY: 1, maxY: 1 },
      fields: [
        {
          id: 1,
          cx: 1,
          cy: 1,
          fieldType: { id: 100, key: 'NEBULA', name: 'Nebel', category: 'nebula' },
          nebulaTexture: '/known-nebula.png',
          nebulaVisual: visual,
        },
        {
          id: 2,
          cx: 2,
          cy: 1,
          fieldType: { id: 1, key: 'EMPTY_SPACE', name: 'Leerer Raum', category: 'space' },
        },
        {
          id: 3,
          cx: 3,
          cy: 1,
          fieldType: { id: 1, key: 'EMPTY_SPACE', name: 'Leerer Raum' },
          nebulaTexture: '/known-space-halo.png',
        },
        {
          id: 4,
          cx: 4,
          cy: 1,
          redacted: true,
          fieldType: { id: 1, key: 'EMPTY_SPACE', name: 'Leerer Raum' },
          nebulaTexture: '/hidden-nebula.png',
          nebulaVisual: {
            version: 2,
            seed: 'hidden-seed',
            width: 40,
            height: 40,
            density: 'RICH',
          },
        },
        {
          id: 5,
          cx: 5,
          cy: 1,
          fieldType: { id: 0, key: 'UNKNOWN', name: 'Unbekannt' },
          nebulaTexture: '/unknown-nebula.png',
          nebulaVisual: {
            version: 2,
            seed: 'unknown-seed',
            width: 40,
            height: 40,
            density: 'RICH',
          },
        },
      ],
      canEnterSystem: false,
      canLeaveSystem: false,
    };

    render(
      <LssMap
        localMap={localMap}
        navTarget={null}
        onFieldClick={vi.fn()}
      />,
    );

    const knownField = screen.getByRole('button', { name: /Feld 1,1/ });
    expect(knownField.querySelector('img')?.getAttribute('src')).toBe(
      '/space.png',
    );
    const nebulaOverlay = knownField.querySelector('div');
    expect(nebulaOverlay?.style.backgroundImage).toContain(
      '/known-nebula.png',
    );
    expect(knownField.querySelector('img')?.getAttribute('style')).not.toContain('mask-image');

    const haloField = screen.getByRole('button', { name: /Feld 2,1/ });
    expect(haloField.querySelector('img')?.getAttribute('src')).toBe('/space.png');
    expect(haloField.querySelector('img')?.getAttribute('style')).not.toContain('mask-image');
    expect(haloField.querySelector('div')?.getAttribute('style')).toContain('/cloud-2-1.png');
    expect(cloud.getNebulaCloudDomStyle).toHaveBeenCalledTimes(1);
    expect(cloud.getNebulaCloudDomStyle).toHaveBeenCalledWith(expect.objectContaining({
      sources: expect.any(Map),
    }), 2, 1);

    const suppliedHaloField = screen.getByRole('button', { name: /Feld 3,1/ });
    expect(suppliedHaloField.querySelector('div')?.getAttribute('style')).toContain('/known-space-halo.png');
    expect(suppliedHaloField.querySelector('img')?.getAttribute('style')).not.toContain('mask-image');

    const redactedField = screen.getByLabelText(
      'Feld 4,1: Sensordaten blockiert',
    );
    expect(redactedField.querySelector('img')).toBeNull();
    expect(redactedField.querySelector('div')).toBeNull();
    expect((redactedField as HTMLElement).style.backgroundImage).toBe('');
    expect(screen.getByLabelText('Feld 5,1: Sensordaten blockiert')).not.toBeNull();
  });

  it('keeps legacy galaxy nebula on the existing edge mask', () => {
    const localMap: LocalMapGalaxy = {
      mode: 'galaxy',
      shipX: 1,
      shipY: 1,
      sensorRange: 1,
      bounds: { minX: 1, maxX: 1, minY: 1, maxY: 1 },
      fields: [{
        id: 1,
        cx: 1,
        cy: 1,
        fieldType: { id: 100, key: 'NEBULA', name: 'Nebel' },
      }],
      canEnterSystem: false,
      canLeaveSystem: false,
    };

    render(<LssMap localMap={localMap} navTarget={null} onFieldClick={vi.fn()} />);

    expect(screen.getByRole('button').querySelector('img')?.getAttribute('style')).toContain('mask-image');
    expect(cloud.getNebulaCloudDomStyle).not.toHaveBeenCalled();
  });

  it('keeps a legacy nebula tile beside an active source out of the cloud helper', () => {
    const localMap: LocalMapGalaxy = {
      mode: 'galaxy',
      shipX: 1,
      shipY: 1,
      sensorRange: 1,
      bounds: { minX: 1, maxX: 2, minY: 1, maxY: 1 },
      fields: [
        {
          id: 1,
          cx: 1,
          cy: 1,
          fieldType: { id: 120, key: 'NEBULA', name: 'Nebel', category: 'nebula' },
          nebulaVisual: { version: 2, seed: 'active-cloud', width: 10, height: 10, density: 'RICH' },
        },
        {
          id: 2,
          cx: 2,
          cy: 1,
          fieldType: { id: 121, key: 'NEBULA', name: 'Alter Nebel', category: 'nebula' },
        },
      ],
      canEnterSystem: false,
      canLeaveSystem: false,
    };

    render(<LssMap localMap={localMap} navTarget={null} onFieldClick={vi.fn()} />);

    const legacyField = screen.getByRole('button', { name: /Feld 2,1/ });
    expect(legacyField.querySelector('img')?.getAttribute('src')).toBe('/star-121.png');
    expect(legacyField.querySelector('img')?.getAttribute('style')).toContain('mask-image');
    expect(cloud.getNebulaCloudDomStyle).toHaveBeenCalledTimes(1);
    expect(cloud.getNebulaCloudDomStyle).toHaveBeenCalledWith(expect.anything(), 1, 1);
    expect(cloud.getNebulaCloudDomStyle).not.toHaveBeenCalledWith(expect.anything(), 2, 1);
  });

  it('refreshes the count at scan expiry and cancels the timer on unmount', () => {
    vi.useFakeTimers();
    try {
      const localMap = {
        ...systemMap(201),
        tachyonScanExpiresAt: Date.now() + 300_000,
      };
      const onScanExpired = vi.fn();
      const view = render(
        <LssMap
          localMap={localMap}
          navTarget={null}
          onFieldClick={vi.fn()}
          onScanExpired={onScanExpired}
        />,
      );
      act(() => vi.advanceTimersByTime(299_999));
      expect(onScanExpired).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(1));
      expect(onScanExpired).toHaveBeenCalledOnce();
      view.rerender(
        <LssMap
          localMap={{ ...localMap, tachyonScanExpiresAt: Date.now() + 300_000 }}
          navTarget={null}
          onFieldClick={vi.fn()}
          onScanExpired={onScanExpired}
        />,
      );
      view.unmount();
      act(() => vi.advanceTimersByTime(300_000));
      expect(onScanExpired).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders dubious signatures without a numeric count', () => {
    const localMap = systemMap(201);
    localMap.overlays = {
      signatures: [{ x: 1, y: 14, state: 'DUBIOUS' }],
    };

    render(
      <LssMap
        localMap={localMap}
        navTarget={null}
        onFieldClick={vi.fn()}
      />,
    );

    expect(screen.getByText('!')).toBeTruthy();
  });

  it('renders subspace trace directions and highlights an analyzed trace', () => {
    const localMap = systemMap(201);
    localMap.overlays = {
      signatures: [],
      subspaceTraces: [
        {
          signatureId: 77,
          x: 1,
          y: 14,
          directions: ['WEST', 'EAST'],
          analyzed: true,
        },
      ],
    };

    render(
      <LssMap localMap={localMap} navTarget={null} onFieldClick={vi.fn()} />,
    );

    const trace = screen.getByLabelText(
      'Subraumspur auf Feld 1,14: WEST, EAST, analysiert',
    );
    expect(trace.className).toContain('text-amber-300');
    expect(trace.querySelectorAll('span')).toHaveLength(2);
  });

  it('renders the long-range sensor malfunction warning', () => {
    const localMap = systemMap(201);
    localMap.warning = 'Langstreckensensoren liefern keine verwertbaren Daten';

    render(
      <LssMap
        localMap={localMap}
        navTarget={null}
        onFieldClick={vi.fn()}
      />,
    );

    expect(
      screen.getByText('Langstreckensensoren liefern keine verwertbaren Daten'),
    ).toBeTruthy();
  });

  it('includes field effect descriptions in the tooltip', () => {
    const localMap = systemMap(201);
    localMap.fields[0].effects = ['SHIELD_MALFUNCTION'];

    render(
      <LssMap localMap={localMap} navTarget={null} onFieldClick={vi.fn()} />,
    );

    expect(screen.getByRole('button').getAttribute('aria-label')).toContain(
      'Störung der Schildemitter',
    );
  });
  it.each([
    ['planet', 201, 1],
    ['moon', 203, 2],
    ['asteroid', 701, 3],
  ])('renders a %s over an overlapping star tile', (_, classId, objectType) => {
    render(
      <LssMap
        localMap={systemMap(classId, objectType)}
        navTarget={null}
        onFieldClick={vi.fn()}
      />,
    );

    const field = screen.getByRole('button', { name: /Feld 1,14/ });
    expect(field.querySelector('img')?.getAttribute('src')).toBe(
      `/planet-${classId}.png`,
    );
  });

  it('renders the colonizable marker with the celestial object', () => {
    render(
      <LssMap
        localMap={systemMap(201, 1, true)}
        navTarget={null}
        onFieldClick={vi.fn()}
      />,
    );

    const field = screen.getByRole('button', { name: /Feld 1,14/ });
    expect(field.textContent).toContain('K');
  });

  it('renders the celestial object and signature instead of an overlapping wreck', () => {
    const localMap = systemMap(201);
    localMap.wrecks = [{ id: 1, x: 1, y: 14, hull: 47 }];
    localMap.overlays = {
      signatures: [{ x: 1, y: 14, state: 'COUNT', count: 1 }],
    };

    render(
      <LssMap
        localMap={localMap}
        navTarget={null}
        onFieldClick={vi.fn()}
      />,
    );

    const field = screen.getByRole('button', { name: /Feld 1,14/ });
    expect(field.querySelector('img')?.getAttribute('src')).toBe(
      '/planet-201.png',
    );
    expect(field.textContent).toBe('1');
    expect(field.textContent).not.toContain('✹');
  });

  it('keeps the star tile for a star object', () => {
    render(
      <LssMap
        localMap={systemMap(9001)}
        navTarget={null}
        onFieldClick={vi.fn()}
      />,
    );

    const field = screen.getByRole('button', { name: /Feld 1,14/ });
    expect(field.querySelector('img')?.getAttribute('src')).toMatch(
      /^\/star-\d+\.png$/,
    );    // space background under the transparent sun edge, as in the starmap
    expect(Array.from(field.querySelectorAll('img')).map((img) => img.getAttribute('src'))).toContain('/space.png');
  });

  it('marks supplied cartography points on system fields', () => {
    render(
      <LssMap
        localMap={systemMap(201)}
        navTarget={null}
        cartographyPoints={[{ x: 1, y: 14 }]}
        onFieldClick={vi.fn()}
      />,
    );

    const field = screen.getByRole('button', {
      name: /Feld 1,14.*verbleibender Messpunkt/,
    });
    expect(field.className).toContain('ring-amber-400');
  });

  it.each([
    ['SCAN', null, 'gesuchtes Feld'],
    ['IDENTIFY', null, 'unbekanntes Schiff'],
    ['SUPPLY', 'TON_FALK', 'Kreuzer für die Lieferung'],
  ] as const)('marks a sighted %s mission target', (kind, shipClassKey, label) => {
    const target = { id: 'a', kind, x: 1, y: 14, shipClassKey };
    const map = { ...systemMap(201), missionTargets: [target] };
    const { rerender } = render(
      <LssMap localMap={map} navTarget={null} onFieldClick={vi.fn()} />,
    );
    const field = screen.getByRole('button', {
      name: new RegExp(`Feld 1,14.*Auftragsziel: ${label}`),
    });
    expect(field.className.includes('ring-amber-400')).toBe(kind === 'SCAN');
    expect(screen.queryByTestId('mission-unknown')?.textContent).toBe(
      kind === 'IDENTIFY' ? '?' : undefined,
    );
    expect(screen.queryByTestId('mission-ship')?.getAttribute('src')).toBe(
      kind === 'SUPPLY' ? '/cursor-TON_FALK.png' : undefined,
    );

    rerender(
      <LssMap localMap={{ ...map, missionTargets: [] }} navTarget={null} onFieldClick={vi.fn()} />,
    );
    expect(screen.queryByRole('button', { name: /Auftragsziel/ })).toBeNull();
  });

  it('does not mark unmatched system fields', () => {
    render(
      <LssMap
        localMap={systemMap(201)}
        navTarget={null}
        cartographyPoints={[{ x: 2, y: 14 }]}
        onFieldClick={vi.fn()}
      />,
    );

    const field = screen.getByRole('button', { name: /Feld 1,14/ });
    expect(field.className).not.toContain('ring-amber-400');
    expect(field.getAttribute('aria-label')).not.toContain('Messpunkt');
  });

  it('renders field anomalies with their icon, name and remaining duration', () => {
    const localMap = systemMap(201);
    localMap.fields[0].anomalies = [
      { type: 'SUBSPACE_ELLIPSE', name: 'Subraumellipse', remainingTicks: 1 },
    ];

    const { container } = render(
      <LssMap localMap={localMap} navTarget={null} onFieldClick={vi.fn()} />,
    );

    const field = screen.getByRole('button', { name: /Feld 1,14/ });
    expect(field.getAttribute('aria-label')).toContain(
      'Anomalie: Subraumellipse (noch 1 Tick)',
    );
    const icon = container.querySelector('img[src="/anomaly-subspace_ellipse.png"]');
    expect(icon).toBeTruthy();
    expect(icon?.getAttribute('title')).toBe('Subraumellipse (noch 1 Tick)');
  });

  it('renders ion storm fields with their icon and intensity', () => {
    const localMap = systemMap(201);
    localMap.fields[0].anomalies = [
      { type: 'ION_STORM', name: 'Ionensturm', remainingTicks: 12, intensity: 175 },
    ];

    const { container } = render(
      <LssMap localMap={localMap} navTarget={null} onFieldClick={vi.fn()} />,
    );

    expect(container.querySelector('img[src="/anomaly-ion_storm.png"]')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: /Feld 1,14/ }).getAttribute('aria-label'),
    ).toContain('Anomalie: Ionensturm (Intensität 175, noch 12 Ticks)');
  });

  it('falls back to a marker when the anomaly asset is missing', () => {
    const localMap = systemMap(201);
    localMap.fields[0].anomalies = [
      { type: 'SUBSPACE_ELLIPSE', name: 'Subraumellipse', remainingTicks: 2 },
    ];
    const { container } = render(
      <LssMap localMap={localMap} navTarget={null} onFieldClick={vi.fn()} />,
    );

    const icon = container.querySelector('img[src="/anomaly-subspace_ellipse.png"]');
    if (!icon) throw new Error('anomaly icon missing');
    fireEvent.error(icon);

    expect(container.querySelector('img[src="/anomaly-subspace_ellipse.png"]')).toBeNull();
    expect(screen.getByTestId('anomaly-fallback').getAttribute('title')).toBe(
      'Subraumellipse (noch 2 Ticks)',
    );
  });
  it('shows persisted nebula terrain in sensors without revealing redacted neighbors', () => {
    const localMap = systemMap(201);
    localMap.systemTypeId = 0;
    localMap.stars = [];
    localMap.bounds = { minX: 1, maxX: 2, minY: 14, maxY: 14 };
    localMap.fields = [
      { id: 1, sx: 1, sy: 14, fieldType: { id: 120, key: 'neon_nebel_120', name: 'Neon-Nebel' } },
      { id: 2, sx: 2, sy: 14, redacted: true, fieldType: { id: 121, key: 'neon_nebel_121', name: 'Geheimer Nebel' } },
    ];
    render(<LssMap localMap={localMap} navTarget={null} onFieldClick={vi.fn()} />);
    const cloud = screen.getByRole('button', { name: /Feld 1,14: Neon-Nebel/ });
    expect(cloud.querySelector('img')?.getAttribute('src')).toBe('/star-120.png');
    const redacted = screen.getByLabelText('Feld 2,14: Sensordaten blockiert');
    expect(redacted.querySelector('img')).toBeNull();
    expect(screen.queryByRole('button', { name: /Geheimer Nebel/ })).toBeNull();
  });

  it('shows the corona and core hints the backend sends per field', () => {
    const field = (id: number, sx: number, sunZone: 'core' | 'corona' | null) => ({ id, sx, sy: 1, sunZone, fieldType: { id, key: 'EMPTY_SPACE', name: 'Weltraum' } });
    const localMap: LocalMapSystem = {
      ...systemMap(1),
      shipX: 9,
      shipY: 9,
      systemTypeId: undefined,
      stars: [],
      bounds: { minX: 1, maxX: 3, minY: 1, maxY: 1 },
      fields: [field(1, 1, 'core'), field(2, 2, 'corona'), field(3, 3, null)],
    };
    render(<LssMap localMap={localMap} navTarget={null} onFieldClick={vi.fn()} />);

    expect(screen.getByRole('button', { name: /Feld 2,1: .*Korona/ }).getAttribute('title')).toContain('Korona');
    expect(screen.getByRole('button', { name: /Feld 2,1/ }).className).not.toContain('ring-orange');
    expect(screen.getByRole('button', { name: /Feld 1,1/ }).getAttribute('aria-label')).not.toContain('Korona');
    expect(screen.getByRole('button', { name: /Feld 1,1/ }).getAttribute('title')).toContain('zerstört');
    expect(screen.getByRole('button', { name: /Feld 3,1/ }).getAttribute('aria-label')).not.toContain('Korona');
  });

  it('lays the space background under every system field, like STU', () => {
    const localMap: LocalMapSystem = {
      ...systemMap(1), shipX: 9, shipY: 9, systemTypeId: undefined, stars: [],
      bounds: { minX: 1, maxX: 1, minY: 1, maxY: 1 },
      fields: [{ id: 1, sx: 1, sy: 1, fieldType: { id: 4, key: 'PLANET_ORBIT', name: 'Planetenorbit' } }],
    };
    render(<LssMap localMap={localMap} navTarget={null} onFieldClick={vi.fn()} />);
    const field = screen.getByRole('button', { name: /Feld 1,1/ });
    expect(Array.from(field.querySelectorAll('img')).map((img) => img.getAttribute('src'))).toContain('/space.png');
    expect(field.className).not.toContain('bg-sky-900');
  });

});
