import type { TradeDealBuildplanDto } from '@swuniverse/shared';
import { formatNumber } from '../../lib/format';

/**
 * Key figures of a buildplan ship in two columns that become one on a narrow screen: fighting values left,
 * crew, cargo and capacities right.
 */
export function ShipFacts({ plan }: { plan: TradeDealBuildplanDto }) {
  return (
    <div className="grid gap-x-8 gap-y-0.5 sm:grid-cols-2" aria-label="Schiffswerte">
      <div>
        <div>Hüllenstärke: {formatNumber(plan.hull)}</div>
        <div>Schildstärke: {formatNumber(plan.shield)}</div>
        <div>Waffenschaden: {formatNumber(plan.weaponDamage)}</div>
        {plan.torpedo && <div>Torpedolevel: {plan.torpedo.level} (Schaden {formatNumber(plan.torpedo.damage)})</div>}
        <div>Sensorreichweite: {plan.sensorRange}</div>
        <div>Ausweichchance: {formatNumber(plan.evadeChance)} %</div>
      </div>
      <div>
        <div>Crew: min. {plan.crew} / max. {plan.crewMax}</div>
        <div>Frachtkapazität: {formatNumber(plan.cargo)}</div>
        <div>Flugkosten: {plan.flightCost} EPS/Feld</div>
        <div>Hyperantrieb-Kapazität: {formatNumber(plan.warpdrive)}</div>
        <div>EPS-Kapazität: {formatNumber(plan.eps)}</div>
      </div>
    </div>
  );
}
