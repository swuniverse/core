import { FlightService } from '../flight.service';
import { FlightStep } from '../flight-step';
import type { SpacecraftService } from '../spacecraft.service';

/** A flight service on the same test doubles as an in-memory `SpacecraftService`. */
export function flightServiceFor(
  spacecraft: SpacecraftService,
  deps: object,
): FlightService {
  const parts = { ...spacecraft, ...deps } as unknown as Record<string, never>;
  return Object.assign(Object.create(FlightService.prototype), parts, {
    spacecraft,
    flightStep: new FlightStep(
      parts.flightConsequencePipeline,
      parts.flightSignatureService,
      parts.fieldTransitionExecutor,
      parts.shipRepo,
    ),
  });
}
