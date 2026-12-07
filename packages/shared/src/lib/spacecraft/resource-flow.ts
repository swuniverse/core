import type { SpacecraftEnergyFlowDto } from './index.js';

type ResourceFlowInputs = Pick<
  SpacecraftEnergyFlowDto,
  | 'energy'
  | 'warpdrive'
  | 'reactorOutput'
  | 'reactorWarpSplit'
  | 'reactorAutoCarryOver'
  | 'flightCost'
  | 'totalSystemConsumption'
>;

/** Calculate the planned production and effective gains from a ship's current state. */
export function calculateSpacecraftResourceFlow({
  energy,
  warpdrive,
  reactorOutput,
  reactorWarpSplit,
  reactorAutoCarryOver,
  flightCost,
  totalSystemConsumption,
}: ResourceFlowInputs) {
  const split = Math.max(0, Math.min(100, reactorWarpSplit));
  const maxWarpGain =
    flightCost > 0
      ? Math.max(
          0,
          Math.floor((reactorOutput - totalSystemConsumption) / flightCost),
        )
      : 0;
  const warpProduction = Math.round((1 - split / 100) * maxWarpGain);
  const epsProduction = reactorOutput - warpProduction * flightCost;
  const netEps = epsProduction - totalSystemConsumption;
  const missingEps = Math.max(0, energy.max - energy.current);
  const missingWarp = Math.max(0, warpdrive.max - warpdrive.current);
  let effectiveEpsProduction = Math.min(missingEps, Math.max(0, netEps));
  let effectiveWarpProduction = Math.min(missingWarp, warpProduction);

  if (reactorAutoCarryOver && flightCost > 0) {
    const potential = Math.max(0, reactorOutput - totalSystemConsumption);
    const excess = Math.max(
      0,
      potential - effectiveEpsProduction - effectiveWarpProduction * flightCost,
    );
    effectiveEpsProduction = Math.min(missingEps, Math.max(0, netEps + excess));
    effectiveWarpProduction = Math.min(
      missingWarp,
      warpProduction + Math.floor(excess / flightCost),
    );
  }

  const reactorUsage =
    totalSystemConsumption +
    effectiveEpsProduction +
    effectiveWarpProduction * flightCost;

  return {
    reactorWarpSplit: split,
    epsProduction,
    warpProduction,
    effectiveEpsProduction,
    effectiveWarpProduction,
    reactorUsage,
    netEps,
  };
}
