import { BadRequestException, Injectable } from '@nestjs/common';
import {
  activationBlock,
  activateSystem,
  type ActivationContext,
} from './system-activation';
import {
  AlertState,
  Spacecraft,
  SpacecraftOperatingMode,
} from './entities/spacecraft.entity';
import {
  SpacecraftRuntimeStateService,
  SpacecraftRuntimeSystemKey,
} from './spacecraft-runtime-state.service';

const LABELS: Partial<Record<SpacecraftRuntimeSystemKey, string>> = {
  COMPUTER: 'Computer',
  SHIELDS: 'Schilde',
  SHORT_RANGE_SENSORS: 'Nahbereichssensoren',
  WEAPONS: 'Strahlenwaffen',
  TORPEDO_BANK: 'Projektilwaffe',
  CLOAK: 'Tarnung',
};

export interface SpacecraftAlertOptions extends ActivationContext {
  /** STU combat reaction from GREEN only raises the level on this cycle. */
  combatReaction?: 'raise-only' | 'prepare';
}

@Injectable()
export class SpacecraftAlertService {
  constructor(private readonly runtimeState: SpacecraftRuntimeStateService) {}

  apply(
    ship: Spacecraft,
    alertState: AlertState,
    options: SpacecraftAlertOptions = {},
  ) {
    const systems = this.runtimeState.initialize(ship);
    const messages: string[] = [];
    const rejections: Array<{
      systemKey: SpacecraftRuntimeSystemKey;
      reason: string;
    }> = [];
    const reject = (key: SpacecraftRuntimeSystemKey, reason: string) => {
      rejections.push({ systemKey: key, reason });
      messages.push(
        `${LABELS[key] ?? key} konnte nicht aktiviert werden: ${reason}`,
      );
    };
    const levelCost =
      alertState === AlertState.RED && ship.alertState !== AlertState.RED
        ? 2
        : alertState === AlertState.YELLOW &&
            ship.alertState === AlertState.GREEN
          ? 1
          : 0;
    if (levelCost > 0) {
      if (ship.energy < levelCost)
        throw new BadRequestException(
          'Nicht genügend Energie zum Wechsel der Alarmstufe',
        );
      ship.energy -= levelCost;
    }
    const activate: SpacecraftRuntimeSystemKey[] = [];
    const deactivate: SpacecraftRuntimeSystemKey[] = [];
    if (alertState === AlertState.GREEN) {
      deactivate.push('SHIELDS', 'WEAPONS', 'TORPEDO_BANK');
    } else if (options.combatReaction !== 'raise-only') {
      if (alertState === AlertState.RED || options.combatReaction === 'prepare') {
        deactivate.push('CLOAK');
        activate.push('SHIELDS', 'SHORT_RANGE_SENSORS', 'WEAPONS');
        if (alertState === AlertState.RED) activate.push('TORPEDO_BANK');
      } else {
        // STU AlertStateManager::setAlertYellow leaves all other switches alone.
        activate.push('SHORT_RANGE_SENSORS');
      }
    }
    for (const key of deactivate) {
      const system = systems[key];
      if (system?.active) {
        systems[key] = { ...system, active: false };
        messages.push(`${LABELS[key]} deaktiviert`);
      }
    }
    const hasEnoughCrew =
      options.hasEnoughCrew ?? (ship.crew ?? 0) >= (ship.crewRequired ?? 0);
    for (const key of activate) {
      const system = systems[key];
      if (!system) continue;
      const invalid = this.runtimeState.validateActivation(systems, key);
      if (invalid) {
        reject(key, invalid);
        continue;
      }
      if (system.active) {
        messages.push(`${LABELS[key]} bereits aktiviert`);
        continue;
      }
      const reason =
        activationBlock(ship, systems, key, alertState) ??
        activateSystem(ship, systems, key, { ...options, hasEnoughCrew });
      if (reason) {
        reject(key, reason);
        continue;
      }
      messages.push(`${LABELS[key]} aktiviert`);
    }
    ship.alertState = alertState;
    ship.operatingMode = SpacecraftOperatingMode.NORMAL;
    ship.runtimeSystems = systems;
    const label =
      alertState === AlertState.RED
        ? 'Rot'
        : alertState === AlertState.YELLOW
          ? 'Gelb'
          : 'Grün';
    messages.push(`Alarmstufe auf ${label} geändert`);
    return { systems, messages, rejections };
  }
}
