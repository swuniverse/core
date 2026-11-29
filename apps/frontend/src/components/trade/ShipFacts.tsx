import type { TradeDealBuildplanDto } from '@swuniverse/shared';
import { formatNumber } from '../../lib/format';

/** Key figures of a buildplan ship: crew, cargo, flight cost, hyperdrive and EPS capacity. */
export function ShipFacts({ plan }: { plan: TradeDealBuildplanDto }) {
  return (
    <>
      <div>Crew: min. {plan.crew} / max. {plan.crewMax}</div>
      <div>Frachtkapazität: {formatNumber(plan.cargo)}</div>
      <div>Flugkosten: {plan.flightCost} EPS/Feld</div>
      <div>Hyperantrieb-Kapazität: {formatNumber(plan.warpdrive)}</div>
      <div>EPS-Kapazität: {formatNumber(plan.eps)}</div>
    </>
  );
}
