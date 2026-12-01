import { BadRequestException } from '@nestjs/common';
import { Spacecraft, StationRole } from './entities/spacecraft.entity';

/** Only outposts and bases with their full crew manage ships (STU `canManageShips`). */
export function assertStationCanManageShips(station: Spacecraft): void {
  const managing: Array<StationRole | null> = [StationRole.OUTPOST, StationRole.BASE];
  if (!managing.includes(station.stationRole)) {
    throw new BadRequestException('Diese Station kann keine Schiffe verwalten');
  }
  if (station.crewRequired > 0 && station.crew < station.crewRequired) {
    throw new BadRequestException('Die Station hat nicht genug Crew');
  }
}
