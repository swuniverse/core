import { FlightService } from '../flight.service';
import type { SpacecraftService } from '../spacecraft.service';

/** A flight service on the same test doubles as an in-memory `SpacecraftService`. */
export function flightServiceFor(
  spacecraft: SpacecraftService,
  deps: object,
): FlightService {
  return Object.assign(Object.create(FlightService.prototype), spacecraft, {
    spacecraft,
    ...deps,
  });
}
