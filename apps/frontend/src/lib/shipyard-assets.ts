const ASSET_BASE = import.meta.env.VITE_ASSET_BASE_URL || '/assets';

export function shipyardHullLayoutImage(imageKey: string): string {
  return `${ASSET_BASE}/shipyard/${imageKey}.svg`;
}

const DRYDOCK_FILES: Record<string, string> = {
  REBEL_FIGHTER_X_WING: 'rebel-fighter-x-wing.png',
  REBEL_SHUTTLE_U_WING: 'rebel-shuttle-u-wing.png',
  REBEL_COLONIZER_ICARUS: 'rebel-colonizer-icarus.png',
  REBEL_CORVETTE_HAMMERHEAD: 'rebel-escort-hammerhead.png',
  REBEL_DESTROYER_MC75: 'rebel-destroyer-mc75.png',
  EMPIRE_FRIGATE_LANCER: 'empire-frigate-lancer.png',
  REBEL_CRUISER_MC80: 'rebel-cruiser-mc80.png',
  REBEL_COLONIZER_CR90: 'rebel-colonizer-cr90.png',
  REBEL_FREIGHTER_BFF1: 'rebel-freighter-bff1.png',
  REBEL_FREIGHTER_GR75: 'rebel-freighter-gr75.png',
  EMPIRE_FIGHTER_TIE_LN: 'empire-fighter-tie-ln.png',
  EMPIRE_FIGHTER_TIE_INTERCEPTOR: 'empire-fighter-tie-interceptor.png',
  EMPIRE_SHUTTLE_LAMBDA: 'empire-shuttle-lambda.png',
  EMPIRE_COLONIZER_SENTINEL: 'empire-colonizer-sentinel.png',
  EMPIRE_CORVETTE_RAIDER: 'empire-corvette-raider.png',
  EMPIRE_CRUISER_IMPERIAL: 'empire-cruiser-imperial.png',
  EMPIRE_COLONIZER_LAMBDA_SETTLEMENT: 'empire-colonizer-lambda-settlement.png',
};

export function shipyardDrydockImage(shipClassKey: string): string | undefined {
  const file = DRYDOCK_FILES[shipClassKey];
  return file ? ASSET_BASE + '/shipyard/drydock/' + file : undefined;
}
