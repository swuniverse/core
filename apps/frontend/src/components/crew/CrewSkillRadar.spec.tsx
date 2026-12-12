import { render, screen } from '@testing-library/react';
import { CrewSkillRadar } from './CrewSkillRadar';

const positions = ['COMMAND', 'FIRST_OFFICER', 'SECURITY', 'SCIENCE', 'ENGINEERING', 'NAVIGATION'] as const;
const labels = ['Kommandierender Offizier', '1. Offizier', 'Taktik', 'Wissenschaftler', 'Ingenieur', 'Navigator'];
const rings = [100, 1000, 10000, 100000].map((expertise, i) => ({ label: `Rang ${i + 1}`, expertise }));
const profile = (expertise: Partial<Record<(typeof positions)[number], number>>) => ({
  axes: positions.map((position, i) => ({ position, label: labels[i], expertise: expertise[position] ?? 0 })),
  rings,
});

it('draws one ring per rank and splits long labels onto two lines like STU', () => {
  const { container } = render(<CrewSkillRadar profile={profile({})} />);
  expect(screen.getAllByTestId('radar-ring')).toHaveLength(4);
  expect(screen.queryByTestId('radar-value')).toBeNull();
  const lines = Array.from(container.querySelector('text')?.querySelectorAll('tspan') ?? []);
  expect(lines.map((line) => line.textContent)).toEqual(['Kommandierender', 'Offizier']);
});

it('widens a single skill into a triangle with one marker', () => {
  render(<CrewSkillRadar profile={profile({ SECURITY: 1000 })} />);
  expect(screen.getByTestId('radar-value').getAttribute('points')?.split(' ')).toHaveLength(3);
  expect(screen.getAllByTestId('radar-marker')).toHaveLength(1);
});
