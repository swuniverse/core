import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ShipControlCenter } from './ShipControlCenter';
import type { LocalMapResponse } from './LssMap';

const apiMocks = vi.hoisted(() => ({
  patch: vi.fn(),
  post: vi.fn(),
  get: vi.fn(),
}));
vi.mock('../../services/api', () => ({ api: apiMocks }));

const onUpdate = vi.fn<() => void>();
const baseProps: {
  shipId: number;
  localMap: LocalMapResponse;
  onUpdate: () => void;
} = {
  shipId: 2,
  localMap: {
    mode: 'galaxy' as const,
    shipX: 5,
    shipY: 5,
    sensorRange: 2,
    fields: [],
    canEnterSystem: false,
    canLeaveSystem: false,
    context: {
      layerId: null,
      sectorX: 5,
      sectorY: 5,
      sectorNumber: 1,
      coordinates: { x: 5, y: 5 },
      galaxyCoordinates: { x: 5, y: 5 },
      sensorRange: 2,
      factionZone: 'REBEL',
      adminRegionKey: null,
      systemName: null,
      nearestSystem: null,
      nearbyRouteNames: [],
    },
  },
  onUpdate,
};

describe('ShipControlCenter', () => {
  it('offers "Konstrukt errichten" only when the ship can build one and confirms it', async () => {
    apiMocks.get.mockResolvedValue(null);
    apiMocks.post.mockResolvedValue({});
    const { rerender } = render(<ShipControlCenter shipId={7} onUpdate={onUpdate} systems={{}} />);
    expect(screen.queryByRole('button', { name: 'Konstrukt errichten' })).toBeNull();

    rerender(<ShipControlCenter shipId={7} onUpdate={onUpdate} systems={{}} canBuildConstruction />);
    fireEvent.click(screen.getByRole('button', { name: 'Konstrukt errichten' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bestätigen' }));

    await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith('/spacecraft/7/construction', {}));
  });
  it('lists Bussard and Aggregation after the cloak and before the tachyon scanner like STU', () => {
    apiMocks.get.mockResolvedValue(null);
    render(
      <ShipControlCenter
        shipId={2}
        onUpdate={onUpdate}
        systems={{
          CLOAK: { active: false, cooldown: 0, integrity: 100 },
          TACHYON_SCANNER: { active: false, cooldown: 0, integrity: 100 },
          UPLINK: { active: false, cooldown: 0, integrity: 100 },
          RESOURCE_CONVERTER: { active: false, cooldown: 0, integrity: 100 },
          RESOURCE_COLLECTOR: { active: false, cooldown: 0, integrity: 0 },
          REACTOR_CHARGE_TRANSFER: { active: true, cooldown: 0, integrity: 100 },
        }}
      />,
    );
    const labels = screen.getAllByRole('button').map((button) => button.textContent ?? '');
    const at = (text: string) => labels.findIndex((label) => label.includes(text));
    expect(at('Tarnung')).toBeLessThan(at('Bussardkollektor Einstellungen'));
    expect(at('Bussardkollektor Einstellungen')).toBeLessThan(at('Aggregationssystem Einstellungen'));
    expect(at('Aggregationssystem Einstellungen')).toBeLessThan(at('Gravitationswellenscanner'));
    expect(at('Gravitationswellenscanner')).toBeLessThan(at('Reaktorladungstransfer Einstellungen'));
    // A destroyed system cannot open its settings.
    expect(screen.getByRole('button', { name: 'Bussardkollektor Einstellungen' }).hasAttribute('disabled')).toBe(true);
  });
  it('opens the Bussard collector settings as a dialog', async () => {
    apiMocks.get.mockResolvedValue(null);
    render(
      <ShipControlCenter
        shipId={2}
        onUpdate={onUpdate}
        systems={{ RESOURCE_COLLECTOR: { active: false, cooldown: 0, integrity: 100 } }}
      />,
    );
    expect(screen.queryByText('Ressourcen-Kollektor')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Bussardkollektor Einstellungen' }));
    const dialog = screen.getByRole('dialog', { name: 'Bussardkollektor Einstellungen' });
    expect(dialog.textContent).toContain('Ressourcen-Kollektor');
    await waitFor(() => expect(apiMocks.get).toHaveBeenCalledWith('/spacecraft/2/resource-collection'));
  });
  it('opens the reactor charge transfer dialog and sends selected charges together', async () => {
    apiMocks.get.mockImplementation(async (path: string) =>
      path.endsWith('/reactor-transfer-targets')
        ? [
            { shipId: 3, name: 'Gamma', reactorFuel: 2, reactorFuelMax: 10 },
            { shipId: 4, name: 'Delta', reactorFuel: 0, reactorFuelMax: 5 },
          ]
        : null,
    );
    apiMocks.post.mockResolvedValue({ transferred: 9 });
    const update = vi.fn();
    render(
      <ShipControlCenter
        shipId={2}
        onUpdate={update}
        systems={{ REACTOR_CHARGE_TRANSFER: { active: true, cooldown: 0, integrity: 100 } }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Reaktorladungstransfer Einstellungen' }));
    fireEvent.change(await screen.findByLabelText('Gamma Transfermenge'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Delta Transfermenge'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Transfer ausführen' }));
    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith('/spacecraft/2/reactor-charge/transfer', {
        transfers: [
          { targetShipId: 3, amount: 4 },
          { targetShipId: 4, amount: 5 },
        ],
      }),
    );
    expect(update).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
  it('shows the built-in beamblocker without an activation or deactivation button', async () => {
    render(<ShipControlCenter shipId={2} onUpdate={onUpdate} systems={{ BEAM_BLOCKER: { active: true, cooldown: 0, integrity: 72 } }} />);
    expect(screen.getByText(/Transferblocker · aktiv · 72% · 0 Energie/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Transferblocker/ })).toBeNull();
  });
  it('opens the STU subspace sensor popup, toggles the scanner without EPS hints and reports backend errors', async () => {
    apiMocks.patch.mockRejectedValueOnce(new Error('Nicht genug Energie'));
    render(
      <ShipControlCenter
        shipId={2}
        onUpdate={onUpdate}
        systems={{
          SUBSPACE_SCANNER: { active: false, cooldown: 0, integrity: 100 },
          TACHYON_SCANNER: { active: true, cooldown: 0, integrity: 100 },
        }}
      />,
    );

    expect(screen.queryByText(/Energie/)).toBeNull();
    expect(screen.getByRole('button', { name: /Gravitationswellenscanner deaktivieren/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Subraumfeldsensoren Einstellungen' }));
    const popup = screen.getByRole('dialog');
    // Inactive scanner: STU shows only the toggle, not the capture box.
    expect(screen.queryByRole('region', { name: 'Subraum-Sensor Erfassung' })).toBeNull();
    expect(popup.textContent).not.toMatch(/Energie/);
    fireEvent.click(screen.getByRole('button', { name: /Subraumfeldsensoren aktivieren/ }));

    await waitFor(() =>
      expect(apiMocks.patch).toHaveBeenCalledWith(
        '/spacecraft/2/systems/SUBSPACE_SCANNER',
        { active: true },
      ),
    );
    expect((await screen.findByRole('alert')).textContent).toContain('Nicht genug Energie');
  });
  it('ignores a pending scanner response after selecting another ship', async () => {
    let resolveToggle: (value: unknown) => void = () => undefined;
    apiMocks.patch.mockImplementationOnce(
      () => new Promise((resolve) => { resolveToggle = resolve; }),
    );
    const update = vi.fn();
    const { rerender } = render(
      <ShipControlCenter
        shipId={2}
        onUpdate={update}
        systems={{ TACHYON_SCANNER: { active: false, cooldown: 0, integrity: 100 } }}
      />,
    );
    const activate = screen.getByRole('button', { name: /Gravitationswellenscanner aktivieren/ });
    fireEvent.click(activate);
    fireEvent.click(activate);
    expect(apiMocks.patch).toHaveBeenCalledTimes(1);
    rerender(
      <ShipControlCenter
        shipId={3}
        onUpdate={update}
        systems={{ TACHYON_SCANNER: { active: false, cooldown: 0, integrity: 100 } }}
      />,
    );
    await act(async () => resolveToggle({}));
    expect(update).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });
  beforeEach(() => {
    apiMocks.patch.mockReset();
    apiMocks.post.mockReset();
    apiMocks.get.mockReset();
    apiMocks.get.mockResolvedValue(null);
    onUpdate.mockReset();
  });

  it('renders STU-style controls only for present systems', async () => {
    apiMocks.patch.mockResolvedValue({});
    apiMocks.get.mockResolvedValue({
      capacity: 6,
      fireable: [
        {
          amount: 3,
          commodityId: 8,
          torpedoTypeId: 2,
          name: 'Schwerer Plasmatorpedo',
          isActive: true,
        },
      ],
      transport: [],
    });
    render(
      <ShipControlCenter
        shipId={baseProps.shipId}
        onUpdate={baseProps.onUpdate}
        systems={{
          SHIELDS: { active: true, cooldown: 0, integrity: 88 },
          WEAPONS: { active: false, cooldown: 0, integrity: 100 },
          TORPEDO_BANK: { active: false, cooldown: 0, integrity: 100 },
          ASTROMETRY_LAB: { active: false, cooldown: 0, integrity: 100 },
        }}
      />,
    );
    expect(screen.getByText('Schiffskontrolle')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: /Schilde deaktivieren/ }),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: /Strahlenwaffen aktivieren/ }),
    ).toBeTruthy();
    expect(screen.queryByText('Hyperantrieb aktivieren')).toBeNull();
    const shields = screen.getByRole('button', {
      name: 'Schilde deaktivieren',
    });
    const weapons = screen.getByRole('button', {
      name: 'Strahlenwaffen aktivieren',
    });
    const projectile = screen.getByRole('button', {
      name: 'Projektilwaffe aktivieren',
    });
    const torpedo = await screen.findByText('Schwerer Plasmatorpedo: 3');
    const laboratory = screen.getByRole('button', {
      name: 'Astrometrisches Labor aktivieren',
    });
    expect(shields.compareDocumentPosition(weapons)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(weapons.compareDocumentPosition(projectile)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(projectile.compareDocumentPosition(torpedo)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(torpedo.compareDocumentPosition(laboratory)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    fireEvent.click(
      screen.getByRole('button', { name: /Strahlenwaffen aktivieren/ }),
    );
    await waitFor(() =>
      expect(apiMocks.patch).toHaveBeenCalledWith(
        '/spacecraft/2/systems/WEAPONS',
        { active: true },
      ),
    );
  });

  it('toggles the astrometric laboratory with STU button assets', async () => {
    apiMocks.patch.mockResolvedValue({});
    render(
      <ShipControlCenter
        shipId={baseProps.shipId}
        onUpdate={baseProps.onUpdate}
        systems={{
          ASTROMETRY_LAB: { active: false, cooldown: 0, integrity: 100 },
        }}
      />,
    );

    const activate = screen.getByRole('button', {
      name: 'Astrometrisches Labor aktivieren',
    });
    expect(activate.querySelector('img')?.getAttribute('src')).toBe(
      '/assets/buttons/map2.png',
    );
    fireEvent.click(activate);

    await waitFor(() =>
      expect(apiMocks.patch).toHaveBeenCalledWith(
        '/spacecraft/2/systems/ASTROMETRY_LAB',
        { active: true },
      ),
    );
  });

  it('toggles the cloak with its STU icon', async () => {
    apiMocks.patch.mockResolvedValue({});
    render(
      <ShipControlCenter
        shipId={baseProps.shipId}
        onUpdate={baseProps.onUpdate}
        systems={{ CLOAK: { active: false, cooldown: 0, integrity: 100 } }}
      />,
    );

    const activate = screen.getByRole('button', { name: 'Tarnung aktivieren' });
    expect(activate.querySelector('img')?.getAttribute('src')).toBe(
      '/assets/buttons/tarn2.png',
    );
    fireEvent.click(activate);

    await waitFor(() =>
      expect(apiMocks.patch).toHaveBeenCalledWith(
        '/spacecraft/2/systems/CLOAK',
        { active: true },
      ),
    );
  });

  it('shows the alert fight after decloaking', async () => {
    apiMocks.patch.mockResolvedValue({ systems: {}, combatReports: [{
      information: ['Alarm Rot'],
      rounds: [{ number: 1, lines: [{ kind: 'HIT', text: 'Treffer', emphasis: '' }] }],
      outcome: { winner: 'DEFENDER' },
    }] });
    const onActionResult = vi.fn();
    render(
      <ShipControlCenter
        shipId={baseProps.shipId}
        onUpdate={baseProps.onUpdate}
        onActionResult={onActionResult}
        systems={{ CLOAK: { active: true, cooldown: 0, integrity: 100 } }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Tarnung deaktivieren' }));

    await waitFor(() => expect(onActionResult).toHaveBeenCalledWith(['Alarm Rot', 'Treffer']));
  });

  it('offers deactivation with the active cloak icon', () => {
    render(
      <ShipControlCenter
        shipId={baseProps.shipId}
        onUpdate={baseProps.onUpdate}
        systems={{ CLOAK: { active: true, cooldown: 0, integrity: 100 } }}
      />,
    );

    expect(
      screen
        .getByRole('button', { name: 'Tarnung deaktivieren' })
        .querySelector('img')
        ?.getAttribute('src'),
    ).toBe('/assets/buttons/tarn1.png');
  });

  it('uses the active laboratory asset for deactivation', () => {
    render(
      <ShipControlCenter
        shipId={baseProps.shipId}
        onUpdate={baseProps.onUpdate}
        systems={{
          ASTROMETRY_LAB: { active: true, cooldown: 0, integrity: 100 },
        }}
      />,
    );

    const deactivate = screen.getByRole('button', {
      name: 'Astrometrisches Labor deaktivieren',
    });
    expect(deactivate.querySelector('img')?.getAttribute('src')).toBe(
      '/assets/buttons/map1.png',
    );
    expect(deactivate.querySelector('span')?.className).toContain('leading-5');
  });

  it('shows empty torpedo storage when a torpedo bank is present', async () => {
    apiMocks.get.mockResolvedValue({
      capacity: 6,
      fireable: [],
      transport: [],
    });
    render(
      <ShipControlCenter
        shipId={baseProps.shipId}
        onUpdate={baseProps.onUpdate}
        systems={{
          TORPEDO_BANK: { active: false, cooldown: 0, integrity: 100 },
        }}
      />,
    );
    expect(await screen.findByText('keine Torpedos geladen')).toBeTruthy();
  });
  it('replaces weapon toggles with the STU hint while unalerted', () => {
    const systems = {
      WEAPONS: { active: false, cooldown: 0, integrity: 100 },
      TORPEDO_BANK: { active: false, cooldown: 0, integrity: 100 },
      COMPUTER: { active: true, cooldown: 0, integrity: 100 },
    };
    const { rerender } = render(
      <ShipControlCenter shipId={2} onUpdate={vi.fn()} systems={systems} alertState="GREEN" />,
    );
    expect(screen.getByText('Strahlenwaffen bei Alarmstufe deaktiviert')).toBeTruthy();
    expect(screen.getByText('Projektilwaffe bei Alarmstufe deaktiviert')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Strahlenwaffen aktivieren/ })).toBeNull();

    rerender(
      <ShipControlCenter shipId={2} onUpdate={vi.fn()} systems={systems} alertState="YELLOW" />,
    );
    expect(screen.getByRole('button', { name: /Strahlenwaffen aktivieren/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Projektilwaffe aktivieren/ })).toBeTruthy();

    const { COMPUTER: _computer, ...withoutComputer } = systems;
    rerender(
      <ShipControlCenter shipId={2} onUpdate={vi.fn()} systems={withoutComputer} alertState="YELLOW" />,
    );
    expect(screen.getByText('Strahlenwaffen bei Alarmstufe deaktiviert')).toBeTruthy();
  });
  it('shows the subspace sensor box under the active scanner and starts an analysis by clicking a signature', async () => {
    const signature = { id: 41, spacecraftName: 'Falke', shipClassId: 7, shipClassName: 'Jäger', createdAt: '2026-12-13T10:00:00.000Z' };
    const startedAt = Date.now();
    apiMocks.get
      .mockResolvedValueOnce({ systemWarning: false, signatures: [signature], analysis: null })
      .mockResolvedValue({
        systemWarning: false,
        signatures: [signature],
        analysis: {
          signature,
          startedAt: new Date(startedAt).toISOString(),
          completesAt: new Date(startedAt + 180_000).toISOString(),
          expiresAt: new Date(startedAt + 600_000).toISOString(),
        },
      });
    apiMocks.post.mockResolvedValue({ signatureId: 41 });
    const update = vi.fn();
    render(
      <ShipControlCenter
        shipId={2}
        onUpdate={update}
        systems={{
          SUBSPACE_SCANNER: { active: true, cooldown: 0, integrity: 100 },
          MATRIX_SCANNER: { active: false, cooldown: 0, integrity: 100 },
        }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Subraumfeldsensoren Einstellungen' }));
    const box = await screen.findByRole('region', { name: 'Subraum-Sensor Erfassung' });
    expect(apiMocks.get).toHaveBeenCalledWith('/spacecraft/2/subspace-signatures', { cache: 'no-store' });
    expect(box.textContent).toContain('Zuletzt erfasst');
    expect(box.querySelector('img')?.getAttribute('src')).toContain('/ships/7.png');
    fireEvent.click(screen.getByRole('button', { name: /Falke/ }));

    await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith('/spacecraft/2/subspace-analysis/41', {}));
    await waitFor(() => expect(box.textContent).toContain('wird analysiert...'));
    expect(box.textContent).toMatch(/[23]:\d\d/);
    expect(update).toHaveBeenCalled();
  });
  it('shows the STU warning and the empty text in the subspace sensor box', async () => {
    const systems = {
      SUBSPACE_SCANNER: { active: true, cooldown: 0, integrity: 100 },
    };
    const { unmount } = render(<ShipControlCenter shipId={2} onUpdate={vi.fn()} systems={systems} />);
    apiMocks.get.mockResolvedValueOnce({ systemWarning: true, signatures: [], analysis: null });
    fireEvent.click(screen.getByRole('button', { name: 'Subraumfeldsensoren Einstellungen' }));
    expect((await screen.findByRole('region', { name: 'Subraum-Sensor Erfassung' })).textContent).toContain(
      'aktive Matrixsensoren und Subraumfeldsensoren',
    );
    unmount();
    render(<ShipControlCenter shipId={2} onUpdate={vi.fn()} systems={systems} />);
    apiMocks.get.mockResolvedValueOnce({ systemWarning: false, signatures: [], analysis: null });
    fireEvent.click(screen.getByRole('button', { name: 'Subraumfeldsensoren Einstellungen' }));
    expect(await screen.findByText('Keine Raumschiff-Signaturen im Erfassungsbereich')).toBeTruthy();
  });
  it('refreshes the subspace sensor box when the analysis countdown ends', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const signature = { id: 41, spacecraftName: 'Falke', shipClassId: 7, shipClassName: 'Jäger', createdAt: '2026-12-13T10:00:00.000Z' };
      const startedAt = Date.now() - 175_000;
      apiMocks.get.mockResolvedValue({
        systemWarning: false,
        signatures: [signature],
        analysis: {
          signature,
          startedAt: new Date(startedAt).toISOString(),
          completesAt: new Date(startedAt + 180_000).toISOString(),
          expiresAt: new Date(startedAt + 600_000).toISOString(),
        },
      });
      const update = vi.fn();
      render(
        <ShipControlCenter
          shipId={2}
          onUpdate={update}
          systems={{ SUBSPACE_SCANNER: { active: true, cooldown: 0, integrity: 100 } }}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Subraumfeldsensoren Einstellungen' }));
      expect(await screen.findByText(/wird analysiert/)).toBeTruthy();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(6_000);
      });
      expect(apiMocks.get.mock.calls.filter(([path]) => path === '/spacecraft/2/subspace-signatures')).toHaveLength(2);
      expect(update).toHaveBeenCalled();
      expect(screen.getByText(/wurde analysiert/)).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });
});
