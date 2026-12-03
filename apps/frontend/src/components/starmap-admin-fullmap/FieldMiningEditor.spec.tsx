import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FieldMiningEditor } from './FieldMiningEditor';
import type { StarmapFieldTypeDto } from '@swuniverse/shared';
const mocks = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn() }));
vi.mock('../../services/api', () => ({ api: mocks }));
it('edits named resources, rates and stock for an entire field type', async () => {
  mocks.get.mockResolvedValue([
    { id: 3, name: 'Tibanna-Gas' },
    { id: 9, name: 'Phrik-Erz' },
  ]);
  mocks.patch.mockResolvedValue([
    { commodityId: 9, rate: 75, maxStock: 4_000 },
  ]);
  const saved = vi.fn();
  render(
    <FieldMiningEditor
      fieldType={
        {
          id: 8,
          name: 'Nebel',
          miningResources: [{ commodityId: 3, rate: 100, maxStock: 10_000 }],
        } as StarmapFieldTypeDto
      }
      onSaved={saved}
    />,
  );
  await screen.findByRole('option', { name: 'Phrik-Erz' });
  fireEvent.change(screen.getByLabelText('Ware 1'), { target: { value: '9' } });
  fireEvent.change(screen.getByLabelText('Rate 1'), {
    target: { value: '75' },
  });
  expect((screen.getByLabelText('Vorrat 1') as HTMLInputElement).value).toBe(
    '10000',
  );
  fireEvent.change(screen.getByLabelText('Vorrat 1'), {
    target: { value: '0' },
  });
  expect(
    (
      screen.getByRole('button', {
        name: 'Ressourcen speichern',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  fireEvent.change(screen.getByLabelText('Vorrat 1'), {
    target: { value: '4000' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Ressourcen speichern' }));
  await waitFor(() =>
    expect(saved).toHaveBeenCalledWith([
      { commodityId: 9, rate: 75, maxStock: 4_000 },
    ]),
  );
  expect(mocks.patch).toHaveBeenCalledWith(
    '/starmap/admin/field-types/8/mining',
    { resources: [{ commodityId: 9, rate: 75, maxStock: 4_000 }] },
  );
});
