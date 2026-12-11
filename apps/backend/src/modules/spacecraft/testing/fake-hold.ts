interface CargoRow {
  spacecraftId?: number;
  commodityId: number;
  amount: number;
}
type Call = (...args: any[]) => any;

/**
 * Gives an EntityManager test double the cargo rows `ship-hold` works on. Rows
 * change in place, emptied ones stay at 0; everything else keeps its mock.
 */
export function withHold<T extends object>(manager: T, rows: () => CargoRow[]): T {
  const own = { ...manager } as Record<string, Call | undefined>;
  const isCargo = (entity: unknown) => (entity as { name?: string })?.name === 'CargoItem';
  const aboard = (where: { spacecraftId: number }) =>
    rows().filter((row) => row.spacecraftId == null || row.spacecraftId === where.spacecraftId);
  const fake = (method: string, cargo: Call) =>
    jest.fn(async (entity: unknown, ...args: unknown[]) =>
      isCargo(entity) ? cargo(...args) : own[method]?.(entity, ...args),
    );
  return Object.assign(manager, {
    findOne: fake('findOne', ({ where }) =>
      aboard(where).find((row) => row.commodityId === where.commodityId) ?? null,
    ),
    sum: fake('sum', (_column, where) => aboard(where).reduce((sum, row) => sum + row.amount, 0)),
    create: jest.fn((entity: unknown, value: unknown) =>
      isCargo(entity) ? value : own.create?.(entity, value),
    ),
    save: fake('save', (row) => {
      if (!rows().includes(row)) rows().push(row);
      return row;
    }),
    remove: fake('remove', (row) => row),
  });
}
