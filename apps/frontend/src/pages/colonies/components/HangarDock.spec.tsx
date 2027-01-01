import { fireEvent, render, screen } from '@testing-library/react';
import { HangarDock } from './HangarDock';

const item = (shipClassId: number, shipClassName: string, amount: number, landedShips: unknown[] = []) => ({
  shipClassId, shipClassKey: shipClassName, shipClassName, amount, landedShips,
});
const landed = (key: string, name: string) => ({ key, name, crewRequired: 1, modules: [{ name: 'Laser', level: 2 }] });
const hangar = (...startable: unknown[]) => ({ startable }) as never;

describe('HangarDock', () => {
  it('shows amount and name only, one line per ship name', () => {
    const onOpenHangar = vi.fn();
    const ships = [landed('a', 'Rot 5'), landed('b', 'Y-Wing'), landed('c', 'Y-Wing')];
    render(
      <HangarDock hangar={hangar(item(2, 'TIE', 4), item(1, 'Y-Wing', 5, ships), item(3, 'U-Wing', 0))} onOpenHangar={onOpenHangar} />,
    );
    expect(screen.getAllByRole('listitem').map((row) => row.textContent)).toEqual(['4TIE', '1Rot 5', '4Y-Wing']);
    fireEvent.click(screen.getByRole('button', { name: 'Hangar öffnen' }));
    expect(onOpenHangar).toHaveBeenCalledOnce();
  });

  it('stays away while the hangar is empty and has no link without an active hangar', () => {
    const { container, rerender } = render(<HangarDock hangar={hangar(item(1, 'X-Wing', 0))} />);
    expect(container.textContent).toBe('');
    rerender(<HangarDock />);
    expect(container.textContent).toBe('');
    rerender(<HangarDock hangar={hangar(item(1, 'X-Wing', 1))} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
