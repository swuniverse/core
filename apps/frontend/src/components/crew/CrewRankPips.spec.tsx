import { render } from '@testing-library/react';
import { CrewRankPips } from './CrewRankPips';

const pips = (rank: string) =>
  Array.from(render(<CrewRankPips rank={rank} />).container.querySelectorAll('[data-pip]')).map((pip) => pip.getAttribute('data-pip'));

it('draws Starfleet pips like STU crew cards', () => {
  expect(pips('JUNIOR_LIEUTENANT')).toEqual(['empty', 'full']);
  expect(pips('CADET')).toEqual(['bar']);
  expect(pips('UNKNOWN')).toEqual([]);
});
