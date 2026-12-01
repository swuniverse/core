import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DashboardAttention } from './DashboardAttention';
import type { DashboardData } from './types';

describe('DashboardAttention', () => {
  it('shows STU button assets instead of emoji (sh-AUD-14)', () => {
    const data = {
      baustelleAlerts: [
        { id: 'crew-1', severity: 'critical', icon: '/assets/buttons/crew.png', label: 'Falke', detail: 'Ohne Crew', linkTo: '/spacecraft/1' },
        { id: 'storage-2', severity: 'warning', icon: '/assets/buttons/lager.png', label: 'Tatooine', detail: 'Lager 96% voll', linkTo: '/colonies?selected=2' },
      ],
    } as DashboardData;
    const { container } = render(
      <MemoryRouter>
        <DashboardAttention data={data} />
      </MemoryRouter>,
    );
    const section = screen.getByRole('region', { name: 'Handlungsbedarf' });
    expect(
      Array.from(container.querySelectorAll('img')).map((img) => img.getAttribute('src')),
    ).toEqual(['/assets/buttons/crew.png', '/assets/buttons/lager.png']);
    expect(section.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});
