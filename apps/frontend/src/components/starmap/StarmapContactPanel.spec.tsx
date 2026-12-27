import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { StarmapContactDto } from '@swuniverse/shared';
import { StarmapContactPanel } from './StarmapContactPanel';

const contact = (overrides: Partial<StarmapContactDto> = {}): StarmapContactDto => ({
  spacecraftId: 10,
  spacecraftName: '[b]Viewer Ship[/b]',
  shipClassId: 100,
  ownerId: 1,
  ownerName: null,
  location: { scope: 'GALAXY', locationId: 1000, layerId: 3, x: 4, y: 5 },
  galaxyCell: { layerId: 3, x: 4, y: 5 },
  reason: 'OWN',
  management: {
    status: 'IDLE',
    alertState: 'YELLOW',
    shipClassKey: null,
    shipClassName: 'Korvette',
    hull: 80,
    hullMax: 120,
    shields: 30,
    shieldsMax: 40,
    energy: 50,
    energyMax: 60,
    warpdrive: 7,
    warpdriveMax: 8,
    crew: 9,
    crewMax: 12,
  },
  ...overrides,
});

function renderPanel(contacts: StarmapContactDto[]) {
  render(
    <MemoryRouter>
      <StarmapContactPanel
        bundle={{ key: 'k', label: '4|5', left: 0, top: 0, contacts }}
        systemName={() => null}
        onClose={() => undefined}
      />
    </MemoryRouter>,
  );
}

describe('StarmapContactPanel', () => {
  it('shows hull image, hull name, shields, EPS and hyperdrive of managed ships', () => {
    renderPanel([contact()]);
    expect(screen.getByRole('link', { name: 'Viewer Ship' }).querySelector('strong')?.textContent).toBe('Viewer Ship');
    expect(screen.getByRole('img', { name: 'Korvette' }).getAttribute('src')).toContain(
      '/ships/100.png',
    );
    screen.getByText('Korvette');
    screen.getByText(/Schilde\s*30\/\s*40/);
    screen.getByText(/Energie\s*50\/60/);
    screen.getByText(/Hyperantrieb\s*7\/\s*8/);
  });

  it('shows no ship details without management data', () => {
    renderPanel([contact({ reason: 'ALLIANCE', management: undefined })]);
    expect(screen.getByText('Viewer Ship').tagName).toBe('STRONG');
    expect(screen.queryByRole('link', { name: 'Viewer Ship' })).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByText(/Schilde|Energie|Hyperantrieb/)).toBeNull();
  });
});
