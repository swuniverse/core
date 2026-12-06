import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  AllianceRelationshipType,
  Faction,
  type AllianceDiplomacyGraphDto,
} from '@swuniverse/shared';
import type * as ApiModule from '../services/api';
import { AllianceDiplomacyGraphPage } from './alliance-diplomacy-graph';

const apiMocks = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof ApiModule>();
  return { ...actual, api: apiMocks };
});

function renderPage(graph: AllianceDiplomacyGraphDto) {
  apiMocks.get.mockResolvedValueOnce(graph);
  return render(
    <MemoryRouter>
      <AllianceDiplomacyGraphPage />
    </MemoryRouter>,
  );
}

describe('AllianceDiplomacyGraphPage', () => {
  it('draws alliances as linked nodes and relationships as coloured edges with a tooltip', async () => {
    renderPage({
      alliances: [
        {
          id: 3,
          name: 'Rogue',
          color: null,
          faction: Faction.REBEL_ALLIANCE,
          factionColor: '#2563eb',
        },
        {
          id: 7,
          name: 'Gold',
          color: '#ffcc00',
          faction: Faction.REBEL_ALLIANCE,
          factionColor: null,
        },
      ],
      relationships: [
        {
          id: 11,
          type: AllianceRelationshipType.WAR,
          firstAllianceId: 3,
          secondAllianceId: 7,
        },
      ],
    });

    const rogue = await screen.findByRole('link', { name: 'Rogue' });
    const gold = screen.getByRole('link', { name: 'Gold' });
    expect(rogue.getAttribute('href')).toBe('/alliances/3');
    expect(rogue.querySelector('rect')?.getAttribute('stroke')).toBe('#2563eb');
    expect(gold.querySelector('rect')?.getAttribute('stroke')).toBe('#ffcc00');

    const edge = await screen.findByTestId('diplomacy-edge-11');
    expect(edge.querySelector('title')?.textContent).toBe('Krieg');
    expect(edge.querySelector('path')?.getAttribute('stroke')).toBe('#810800');

    const legend = screen.getByRole('list', { name: 'Legende' });
    within(legend).getByText('Bündnis');
    expect(apiMocks.get).toHaveBeenCalledWith('/alliances/diplomacy-graph');
  });

  it('shows a hint when no relationship exists', async () => {
    renderPage({ alliances: [], relationships: [] });

    await screen.findByText('Es bestehen keine diplomatischen Beziehungen.');
    expect(await screen.findByText('/ Allianzen / Diplomatische Beziehungen')).toBeTruthy();
    expect(document.title).toBe('Diplomatische Beziehungen · Star Wars Universe');
  });
});
