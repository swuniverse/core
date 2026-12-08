import { Faction } from '@swuniverse/shared';
import { SpacecraftService } from './spacecraft.service';
import { SpacecraftStatus, type Spacecraft } from './entities/spacecraft.entity';

describe('SpacecraftService LSS signatures', () => {
  it('counts a carrier once and none of the ships in its hangar', () => {
    const service = Object.create(SpacecraftService.prototype) as SpacecraftService;
    const ship = (id: number, carriedById: number | null) =>
      ({ id, userId: 2, status: SpacecraftStatus.IDLE, carriedById, user: { faction: Faction.REBEL_ALLIANCE } }) as unknown as Spacecraft;
    const ships = [ship(1, null), ship(2, 1), ship(3, 1), ship(4, 2)];
    const count = (
      service as unknown as {
        countFieldSignatures: (
          ships: Spacecraft[],
          x: (ship: Spacecraft) => number,
          y: (ship: Spacecraft) => number,
          viewer: { userId: number; faction: Faction | null },
        ) => Array<{ x: number; y: number; visibleCount: number }>;
      }
    ).countFieldSignatures(ships, () => 4, () => 6, { userId: 9, faction: Faction.GALACTIC_EMPIRE });
    expect(count).toEqual([expect.objectContaining({ x: 4, y: 6, visibleCount: 1 })]);
  });
});
