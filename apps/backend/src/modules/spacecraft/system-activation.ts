import { FieldEffect, knownFieldEffects } from '@swuniverse/shared';
import type { AlertState, Spacecraft } from './entities/spacecraft.entity';
import type {
  SpacecraftRuntimeSystemKey,
  SpacecraftRuntimeSystems,
} from './spacecraft-runtime-state.service';
import { resolveSpacecraftLocation } from './spacecraft-field';
import {
  CLOAK_ACTIVATION_EPS,
  CLOAK_EXCLUSIVE_SYSTEMS,
} from './spacecraft-cloak';
import { TACHYON_ACTIVATION_EPS } from './spacecraft-tachyon-scan';

export interface ActivationContext {
  hasEnoughCrew?: boolean;
  hasColony?: boolean;
  hasTorpedoes?: boolean;
  shieldBlocked?: string;
  now?: number;
}

const costs: Partial<Record<SpacecraftRuntimeSystemKey, number>> = {
  SHIELDS: 1,
  WARPDRIVE: 1,
  WEAPONS: 1,
  TORPEDO_BANK: 1,
  SHORT_RANGE_SENSORS: 1,
  LONG_RANGE_SENSORS: 1,
  ASTROMETRY_LAB: 1,
  SUBLIGHT_DRIVE: 1,
  CLOAK: CLOAK_ACTIVATION_EPS,
  SUBSPACE_SCANNER: 30,
  TACHYON_SCANNER: TACHYON_ACTIVATION_EPS,
};

// Evaluate before any inventory lookup. An alert request uses the incoming level.
export function activationBlock(
  ship: Spacecraft,
  systems: SpacecraftRuntimeSystems,
  key: SpacecraftRuntimeSystemKey,
  level: AlertState = ship.alertState,
): string | null {
  if (
    systems.CLOAK?.active &&
    CLOAK_EXCLUSIVE_SYSTEMS.some((other) => other === key)
  )
    return 'Die Tarnung ist aktiviert';
  if (
    (key === 'WEAPONS' || key === 'TORPEDO_BANK') &&
    (level === 'GREEN' || !systems.COMPUTER)
  )
    return `${ship.name}: System ${key === 'WEAPONS' ? 'Strahlenwaffe' : 'Projektilwaffe'} konnte nicht aktiviert werden, weil die Alarmstufe Grün ist`;
  if (key === 'CLOAK') {
    if (ship.tractoredShipId != null || systems.TRACTOR_BEAM?.active)
      return 'Traktorstrahl ist aktiviert';
    if (systems.SUBSPACE_SCANNER?.active)
      return 'Subraumfeldsensoren sind aktiviert';
  }
  if (key === 'ASTROMETRY_LAB') {
    const sensors = [systems.SHORT_RANGE_SENSORS, systems.LONG_RANGE_SENSORS];
    if (sensors.some((sensor) => !sensor?.active || sensor.integrity <= 0))
      return 'Astrometrie-Labor benötigt aktive intakte Kurz- und Langstreckensensoren';
  }
  if (key === 'WARPDRIVE') {
    if (resolveSpacecraftLocation(ship)?.scope === 'SYSTEM')
      return 'Der Hyperantrieb kann nur außerhalb eines Sternensystems aktiviert werden';
    if (!systems.REACTOR || systems.REACTOR.integrity <= 0)
      return 'Kein funktionsfähiger Reaktor';
  }
  return null;
}

/** After activationBlock and runtime validation, check external facts before committing any changes. */
export function activateSystem(
  ship: Spacecraft,
  systems: SpacecraftRuntimeSystems,
  key: SpacecraftRuntimeSystemKey,
  context: ActivationContext,
): string | null {
  const system = systems[key];
  if (!system) return 'System nicht verfügbar';
  if (system.active) return null;
  if (context.hasEnoughCrew === false) return 'Nicht ausreichend Crew';
  if (key === 'SHIELDS') {
    if (ship.tractoredShipId != null || systems.TRACTOR_BEAM?.active)
      return 'Traktorstrahl ist aktiviert';
    if (context.shieldBlocked) return context.shieldBlocked;
    if (ship.shields <= 0) return 'Schildemitter sind erschöpft';
    const field = ship.location?.systemField ?? ship.location?.galaxyField;
    const effects = knownFieldEffects([
      ...(field?.fieldType?.effects ?? []),
      ...((field && 'effects' in field ? field.effects : []) ?? []),
    ]);
    if (effects.includes(FieldEffect.SHIELD_MALFUNCTION))
      return 'Schildstörung am Feld';
  }
  if (key === 'SHORT_RANGE_SENSORS') {
    if (context.hasColony === false) return 'Noch keine Kolonie kolonisiert';
    if (
      ship.shortRangeSensorsCooldownUntil &&
      ship.shortRangeSensorsCooldownUntil.getTime() >
        (context.now ?? Date.now())
    )
      return 'Nahbereichssensoren im Cooldown';
  }
  if (key === 'TORPEDO_BANK' && !context.hasTorpedoes)
    return 'Keine Torpedos vorhanden';
  const cost = costs[key] ?? 0;
  if (
    cost &&
    (!systems.EPS || systems.EPS.integrity <= 0 || ship.energy < cost)
  )
    return 'Nicht genug Energie';

  ship.energy -= cost;
  if (key === 'CLOAK') {
    for (const other of CLOAK_EXCLUSIVE_SYSTEMS) {
      const state = systems[other];
      if (state?.active) systems[other] = { ...state, active: false };
    }
  }
  if (key === 'SHIELDS' || key === 'CLOAK' || key === 'WARPDRIVE')
    ship.dockedAtId = null;
  systems[key] = { ...system, active: true };
  return null;
}
