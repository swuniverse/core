/** What a built module adds to the ship's figures; mirrors SpacecraftStatsService.applyModule. */
export interface ModuleStatDeltas {
  /** Armour and shield bonus in percent of the class value at the standard level (see percentOfHull). */
  hullPercent?: number;
  shieldPercent?: number;
  /** Range this module gives (not additive: the best sensor counts). */
  sensorRange?: number;
  /** Damage of an energy weapon before the damage factor of the ship category (additive over weapons). */
  weaponDamage?: number;
  /** Torpedo damage factor of a launcher (the best launcher counts). */
  torpedoFactor?: number;
  /** Faction bonus of a sublight drive in percent of the hull's evade value (see engineEvadePercent). */
  evadeBonus?: number;
  warpdrive?: number;
  eps?: number;
  reactor?: number;
  cargo?: number;
}

interface DeltaSource {
  category: string;
  public: Record<string, unknown>;
  secret: Record<string, unknown>;
}

export function moduleStatDeltas(definition: DeltaSource, level: number): ModuleStatDeltas {
  const scale = 1 + (Math.max(1, level) - 1) * 0.2;
  const scaled = (value: unknown) => (typeof value === 'number' ? Math.round(value * scale) : 0);
  const percent = (value: unknown) => (typeof value === 'number' ? value : 0);
  const out: ModuleStatDeltas = {};
  const pub = definition.public;
  switch (definition.category) {
    case 'HULL': out.hullPercent = percent(pub.baseHullPoints); break;
    case 'SHIELDS': out.shieldPercent = percent(definition.secret.baseShieldStrength); break;
    case 'SUBLIGHT_ENGINE': out.evadeBonus = typeof pub.baseEvadeChance === 'number' ? pub.baseEvadeChance : 0; break;
    case 'HYPERDRIVE': out.warpdrive = scaled(pub.baseWarpdriveCapacity); break;
    case 'CARGO': out.cargo = scaled(pub.baseCargoCapacity); break;
    case 'SENSORS': out.sensorRange = (typeof pub.baseSensorRange === 'number' ? pub.baseSensorRange : 2) + Math.max(1, level) - 1; break;
    case 'WEAPONS': {
      const damage = definition.secret.baseDamage;
      if (definition.secret.weaponFamily === 'TORPEDO') out.torpedoFactor = typeof definition.secret.projectileDamageMultiplier === 'number' ? definition.secret.projectileDamageMultiplier : 1;
      else if (typeof damage === 'number') out.weaponDamage = damage * scale;
      break;
    }
    case 'SPECIAL': {
      const eps = scaled(pub.baseEpsCapacity);
      if (eps > 0) out.eps = eps;
      else {
        const reactor = scaled(pub.baseReactorOutput);
        if (reactor > 0) out.reactor = reactor;
      }
      break;
    }
    default: break;
  }
  return Object.fromEntries(Object.entries(out).filter(([, value]) => value)) as ModuleStatDeltas;
}
