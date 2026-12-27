import type { TradeDealBuildplanDto } from '@swuniverse/shared';
import { formatNumber } from '../../lib/format';
import { t } from '../../lib/i18n';

/**
 * Key figures of a buildplan ship in two columns that become one on a narrow screen: fighting values left,
 * crew, cargo and capacities right.
 */
export function ShipFacts({ plan }: { plan: TradeDealBuildplanDto }) {
  return (
    <div className="grid gap-x-8 gap-y-0.5 sm:grid-cols-2" aria-label={t('Schiffswerte')}>
      <div>
        <div>{t('Hüllenstärke: {{hull}}', { hull: formatNumber(plan.hull) })}</div>
        <div>{t('Schildstärke: {{shield}}', { shield: formatNumber(plan.shield) })}</div>
        <div>{t('Waffenschaden: {{weaponDamage}}', { weaponDamage: formatNumber(plan.weaponDamage) })}</div>
        {plan.torpedo && <div>{t('Torpedolevel: {{level}} (Schaden {{damage}})', { level: plan.torpedo.level, damage: formatNumber(plan.torpedo.damage) })}</div>}
        <div>{t('Sensorreichweite: {{sensorRange}}', { sensorRange: plan.sensorRange })}</div>
        <div>{t('Ausweichchance: {{evadeChance}} %', { evadeChance: formatNumber(plan.evadeChance) })}</div>
      </div>
      <div>
        <div>{t('Crew: min. {{crew}} / max. {{crewMax}}', { crew: plan.crew, crewMax: plan.crewMax })}</div>
        <div>{t('Frachtkapazität: {{cargo}}', { cargo: formatNumber(plan.cargo) })}</div>
        <div>{t('Flugkosten: {{flightCost}} Energie/Feld', { flightCost: plan.flightCost })}</div>
        <div>{t('Hyperantrieb-Kapazität: {{warpdrive}}', { warpdrive: formatNumber(plan.warpdrive) })}</div>
        <div>{t('Energiekapazität: {{eps}}', { eps: formatNumber(plan.eps) })}</div>
      </div>
    </div>
  );
}
