import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TransferDialog } from './TransferDialog';
const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../services/api', () => ({ api: mocks }));
vi.mock('../../lib/assets', () => ({ commodityImage: () => '/commodity.png' }));

it('offers crew separately from blocked cargo through the generic transfer, capped at the quoted maximum', async () => {
  const shipQuote = {
    available: false,
    reason: 'Transfer nur zwischen Freunden erlaubt',
    sourceCargo: [],
    targetCargo: [],
    sourceUsed: 0,
    sourceMax: 10,
    targetUsed: 0,
    targetMax: 10,
    sourceTorpedoes: null,
    targetTorpedoes: null,
    torpedoTransferAvailable: false,
    torpedoTransferReason: 'Transfer nur zwischen Freunden erlaubt',
  };
  const crewQuote = {
    available: true,
    reason: null,
    maximum: 1,
    source: { type: 'SHIP', id: 1, name: 'Falke', crew: 5, ownCrew: 5, minimum: 2, capacity: 10 },
    target: { type: 'SHIP', id: 2, name: 'Sensorphalanx', crew: 2, ownCrew: 0, minimum: 2, capacity: 10 },
  };
  mocks.get.mockImplementation(async (url: string) => (url.startsWith('/transfer/quote') ? crewQuote : shipQuote));
  mocks.post.mockResolvedValue({ amount: 1, message: 'Die Falke hat 1 Crewman zu der Sensorphalanx transferiert.' });
  const update = vi.fn();
  render(
    <TransferDialog
      shipId={1}
      targetShipId={2}
      targetName="Sensorphalanx"
      direction="TO_TARGET"
      onClose={vi.fn()}
      onTransfer={update}
    />,
  );
  await waitFor(() => expect(mocks.get).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('button', { name: 'Crew' }));
  const slider = await screen.findByLabelText('Crewmenge');
  expect((slider as HTMLInputElement).max).toBe('1');
  expect(mocks.get).toHaveBeenCalledWith(
    '/transfer/quote?transferType=CREW&sourceType=SHIP&sourceId=1&targetType=SHIP&targetId=2&isUnload=true',
  );
  expect(screen.getByText(/Aktuelle Crewanzahl 2 · Minimalcrew 2 · Maximalcrew 10/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'max' }));
  await waitFor(() => expect(update).toHaveBeenCalled());
  expect(mocks.post).toHaveBeenCalledWith('/transfer', {
    source: { type: 'SHIP', id: 1 },
    target: { type: 'SHIP', id: 2 },
    isUnload: true,
    transferType: 'CREW',
    amount: 1,
  });
});

it('lets the colony act as source from the colony screen and flips the direction (STU Richtung wechseln)', async () => {
  const crewQuote = (isUnload: boolean) => ({
    available: false,
    reason: isUnload ? null : 'Es konnten keine Crewman transferiert werden',
    maximum: isUnload ? 3 : 0,
    source: { type: 'COLONY', id: 3, name: 'Kolonie Bespin', crew: 3, ownCrew: 3, minimum: 0, capacity: 10 },
    target: { type: 'SHIP', id: 8, name: 'Falke', crew: 0, ownCrew: 0, minimum: 2, capacity: 6 },
  });
  mocks.get.mockImplementation(async (url: string) =>
    url.startsWith('/transfer/quote') ? crewQuote(url.endsWith('isUnload=true')) : {
      available: true, reason: null, colonyId: 3, cargo: { shipUsed: 0, shipMax: 0, colonyFree: 0 }, shipCargo: [], colonyCargo: [], energyPerCapacity: 5,
    },
  );
  render(
    <TransferDialog shipId={8} colonyId={3} direction="TO_SHIP" initiator="COLONY" onClose={vi.fn()} onTransfer={vi.fn()} />,
  );
  await waitFor(() => expect(mocks.get).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('button', { name: 'Crew' }));
  expect(await screen.findByText('Crew zu Falke transferieren')).toBeTruthy();
  expect(mocks.get).toHaveBeenCalledWith(
    '/transfer/quote?transferType=CREW&sourceType=COLONY&sourceId=3&targetType=SHIP&targetId=8&isUnload=true',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Richtung wechseln' }));
  expect(await screen.findByText('Crew von Falke transferieren')).toBeTruthy();
  // STU: nothing to move is a slider at 0, not an error.
  await waitFor(() => expect((screen.getByLabelText('Crewmenge') as HTMLInputElement).max).toBe('0'));
  expect(screen.queryByText('Es konnten keine Crewman transferiert werden')).toBeNull();
  expect((screen.getByRole('button', { name: 'Transferieren' }) as HTMLButtonElement).disabled).toBe(true);
});

it('quotes a foreign orbit ship as the colony without crew transfer and shows the block reason', async () => {
  mocks.get.mockResolvedValue({
    available: false,
    reason: 'Schilde müssen deaktiviert sein',
    colonyId: 3,
    cargo: { shipUsed: 0, shipMax: 0, colonyFree: 0 },
    shipCargo: [],
    colonyCargo: [],
    energyPerCapacity: 5,
  });
  render(
    <TransferDialog
      shipId={8}
      colonyId={3}
      direction="TO_COLONY"
      initiator="COLONY"
      crewTransfer={false}
      onClose={vi.fn()}
      onTransfer={vi.fn()}
    />,
  );
  await waitFor(() =>
    expect(mocks.get).toHaveBeenCalledWith(
      '/spacecraft/8/transfer-quote?colonyId=3&initiator=COLONY&direction=TO_COLONY',
    ),
  );
  expect(await screen.findByText(/Schilde müssen deaktiviert sein/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Crew' })).toBeNull();
});

it('switches the crew tab to individual crewmen (STU Einzelne Crewman transferieren)', async () => {
  const side = (type: string, id: number, name: string) => ({
    type, id, name, crew: 0, ownCrew: 0, minimum: 0, capacity: 10, shipClassId: null, shipClassKey: null, planet: null, members: [], positions: [],
  });
  mocks.get.mockImplementation(async (url: string) =>
    url.startsWith('/transfer/quote')
      ? { available: true, reason: null, maximum: 0, source: side('SHIP', 1, 'Falke'), target: side('SHIP', 2, 'Sensorphalanx') }
      : { available: true, reason: null, sourceCargo: [], targetCargo: [], sourceUsed: 0, sourceMax: 10, targetUsed: 0, targetMax: 10 },
  );
  render(<TransferDialog shipId={1} targetShipId={2} targetName="Sensorphalanx" direction="TO_TARGET" onClose={vi.fn()} onTransfer={vi.fn()} />);
  await waitFor(() => expect(mocks.get).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('button', { name: 'Crew' }));
  fireEvent.click(screen.getByRole('button', { name: 'Einzelne Crewman' }));

  expect(await screen.findByRole('button', { name: 'Transferieren' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Einzelne Crewman' }).getAttribute('aria-pressed')).toBe('true');
});

it('beams every filled commodity with one Verladen click (STU), capped by free capacity', async () => {
  mocks.get.mockReset();
  mocks.post.mockReset();
  mocks.get.mockResolvedValue({
    available: true,
    reason: null,
    colonyId: 5,
    cargo: { shipUsed: 0, shipMax: 30, colonyFree: 100 },
    shipCargo: [],
    colonyCargo: [
      { commodityId: 1, commodityName: 'Deuterium', amount: 20 },
      { commodityId: 2, commodityName: 'Erz', amount: 15 },
      { commodityId: 3, commodityName: 'Nahrung', amount: 9 },
    ],
    energyPerCapacity: 25,
  });
  mocks.post.mockResolvedValue(undefined);
  const update = vi.fn();
  render(
    <TransferDialog shipId={7} colonyId={5} colonyName="Alpha" direction="TO_SHIP" onClose={vi.fn()} onTransfer={update} />,
  );
  const beam = await screen.findByRole('button', { name: 'Verladen' });
  expect((beam as HTMLButtonElement).disabled).toBe(true);

  fireEvent.click(screen.getByRole('button', { name: 'max' }));
  expect((screen.getByLabelText('Menge Erz') as HTMLInputElement).value).toBe('15');
  fireEvent.change(screen.getByLabelText('Menge Nahrung'), { target: { value: '' } });
  fireEvent.click(beam);

  await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
  expect(mocks.post.mock.calls).toEqual([
    ['/spacecraft/7/cargo/load', { colonyId: 5, commodityId: 1, amount: 20, initiator: 'SHIP' }],
    ['/spacecraft/7/cargo/load', { colonyId: 5, commodityId: 2, amount: 10, initiator: 'SHIP' }],
  ]);
});

it('asks a shielded foreign colony for its shield frequency before beaming', async () => {
  mocks.get.mockResolvedValue({
    available: true,
    reason: null,
    colonyId: 3,
    cargo: { shipUsed: 0, shipMax: 100, colonyFree: 500 },
    shipCargo: [],
    colonyCargo: [{ commodityId: 7, commodityName: 'Tibanna', amount: 40 }],
    shieldFrequencyRequired: true,
    energyPerCapacity: 10,
  });
  mocks.post.mockResolvedValue(undefined);
  render(
    <TransferDialog
      shipId={8}
      colonyId={3}
      colonyName="Wolkenstadt"
      direction="TO_SHIP"
      crewTransfer={false}
      onClose={vi.fn()}
      onTransfer={vi.fn()}
    />,
  );

  fireEvent.change(await screen.findByLabelText('Menge Tibanna'), { target: { value: '5' } });
  const beam = screen.getByRole('button', { name: 'Verladen' }) as HTMLButtonElement;
  expect(beam.disabled).toBe(true);
  expect(screen.queryByRole('button', { name: 'Crew' })).toBeNull();
  fireEvent.change(screen.getByLabelText('Schildfrequenz'), { target: { value: '4711' } });
  fireEvent.click(beam);
  await waitFor(() =>
    expect(mocks.post).toHaveBeenCalledWith('/spacecraft/8/cargo/load', {
      colonyId: 3,
      commodityId: 7,
      amount: 5,
      initiator: 'SHIP',
      frequency: 4711,
    }),
  );
});
