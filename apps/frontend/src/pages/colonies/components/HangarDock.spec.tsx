import { fireEvent, render, screen } from '@testing-library/react';
import { HangarDock } from './HangarDock';

const item = (shipClassId: number, shipClassName: string, amount: number, landedShips: unknown[] = []) => ({
  shipClassId, shipClassKey: shipClassName, shipClassName, amount, landedShips,
});
const landed = {
  key: 'a', name: 'Rot 5', crewRequired: 1, modules: [{ name: 'Laser', level: 2 }], startLockReason: 'Wird gerade umgerüstet',
};
const hangar = (...startable: unknown[]) => ({ startable }) as never;

describe('HangarDock', () => {
  it('lists landed ships with class, modules and lock reason before the new hulls', () => {
    const onOpenHangar = vi.fn();
    render(
      <HangarDock hangar={hangar(item(2, 'TIE', 4), item(1, 'X-Wing', 3, [landed]), item(3, 'U-Wing', 0))} onOpenHangar={onOpenHangar} />,
    );
    const rows = screen.getAllByRole('listitem').map((row) => row.textContent);
    expect(rows).toEqual([
      '1Rot 5X-WingModule: Laser 2Wird gerade umgerüstet',
      '4TIENeuer Rumpf mit Standardausrüstung',
      '2X-WingNeuer Rumpf mit Standardausrüstung',
    ]);
    expect(screen.getByText('1 gelandet · 6 neue Rümpfe')).toBeTruthy();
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
