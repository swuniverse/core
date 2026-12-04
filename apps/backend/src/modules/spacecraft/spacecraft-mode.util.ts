import { requirePlayerSpacecraft, type RpgVisibility } from './rpg-visibility';
import { BadRequestException } from '@nestjs/common';
import type { Spacecraft } from './entities/spacecraft.entity';

export function assertSpacecraftNotInStandby(
  ship: Pick<Spacecraft, 'operatingMode'> & Partial<Pick<Spacecraft, 'carriedById'>> & RpgVisibility,
  action: string,
): void {
  requirePlayerSpacecraft(ship);
  if (ship.carriedById != null) {
    throw new BadRequestException('Ein Schiff im Hangar muss zuerst gestartet werden');
  }
  if (ship.operatingMode === 'STANDBY') {
    throw new BadRequestException(`Standby muss vor ${action} beendet werden`);
  }
}
