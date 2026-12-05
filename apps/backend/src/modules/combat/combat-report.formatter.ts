import { Injectable } from '@nestjs/common';
import { BattleResult, CombatAction, CombatResult } from './combat.engine';
import { Spacecraft } from '../spacecraft/entities/spacecraft.entity';

type LogEntry = CombatResult['rounds'][number]['log'][number];

// STU shows no weapon/shield family modifier; it only affects damage.
const visible = (log: LogEntry[]) =>
  log.filter((entry) => entry.action !== CombatAction.WEAPON_SHIELD_MOD);

@Injectable()
export class CombatReportFormatter {
  format(result: CombatResult, attacker: Spacecraft, defender: Spacecraft) {
    const names = { attacker: attacker.name, defender: defender.name };
    return {
      attacker: { id: attacker.id, name: attacker.name },
      defender: { id: defender.id, name: defender.name },
      rounds: result.rounds.map((round) => ({
        number: round.round,
        lines: visible(round.log).flatMap((entry) => this.lines(entry, names).map((text) => ({
          kind: entry.action,
          text,
          emphasis: [
            CombatAction.DESTROYED,
            CombatAction.SYSTEM_DAMAGED,
            CombatAction.SYSTEM_DISABLED,
          ].includes(entry.action)
            ? 'critical'
            : [CombatAction.HULL_DAMAGE, CombatAction.CRITICAL_HIT].includes(
                  entry.action,
                )
              ? 'warning'
              : 'neutral',
        }))),
      })),
      outcome: {
        winner: result.winner,
        attackerDestroyed: result.attackerDestroyed,
        defenderDestroyed: result.defenderDestroyed,
      },
    };
  }

  formatBattle(
    result: BattleResult,
    attackers: Spacecraft[],
    defenders: Spacecraft[],
  ) {
    const ships = new Map(
      [...attackers, ...defenders].map((ship) => [ship.id, ship]),
    );
    const destroyed = new Set(result.destroyedShipIds);
    const members = (party: Spacecraft[]) =>
      party.map((ship) => ({
        id: ship.id,
        name: ship.name,
        destroyed: destroyed.has(ship.id),
      }));
    return {
      parties: { attacker: members(attackers), defender: members(defenders) },
      rounds: result.rounds.map((round) => ({
        number: round.round,
        lines: visible(round.log).flatMap((entry, index, log) => {
          const source = entry.sourceId
            ? ships.get(entry.sourceId)?.name
            : undefined;
          const target = entry.targetId
            ? ships.get(entry.targetId)?.name
            : undefined;
          const previous = log[index - 1];
          // STU FightLib::ready: one "Aktionen der X" header above a ship's preparation lines.
          const header =
            entry.action === CombatAction.PREPARATION &&
            !(
              previous?.action === CombatAction.PREPARATION &&
              previous.sourceId === entry.sourceId
            )
              ? [
                  {
                    kind: entry.action,
                    text: `Aktionen der ${source ?? 'Schiff'}`,
                    emphasis: 'neutral',
                    sourceId: entry.sourceId,
                    targetId: undefined,
                    weapon: undefined,
                    damage: undefined,
                  },
                ]
              : [];
          return [...header, ...this.battleLines(entry, source, target).map((text) => ({
            kind: entry.action,
            text,
            emphasis: [
              CombatAction.DESTROYED,
              CombatAction.SYSTEM_DAMAGED,
              CombatAction.SYSTEM_DISABLED,
            ].includes(entry.action)
              ? 'critical'
              : [CombatAction.HULL_DAMAGE, CombatAction.CRITICAL_HIT].includes(
                    entry.action,
                  )
                ? 'warning'
                : 'neutral',
            sourceId: entry.sourceId,
            targetId: entry.targetId,
            weapon: entry.weapon,
            damage: entry.value,
          }))];
        }),
      })),
      outcome: {
        winner: result.winner,
        destroyedShipIds: result.destroyedShipIds,
      },
    };
  }

  private battleLines(
    entry: CombatResult['rounds'][number]['log'][number],
    source?: string,
    target?: string,
  ): string[] {
    return this.lines(
      entry,
      entry.source === 'attacker'
        ? { attacker: source ?? 'Angreifer', defender: target ?? 'Verteidiger' }
        : {
            defender: source ?? 'Verteidiger',
            attacker: target ?? 'Angreifer',
          },
    );
  }

  /** STU EnergyWeaponPhase/ProjectileWeaponPhase shot lines; a miss adds a second line. */
  private lines(
    entry: CombatResult['rounds'][number]['log'][number],
    names: Record<'attacker' | 'defender', string>,
  ): string[] {
    const source = names[entry.source];
    const target = entry.target ? names[entry.target] : names[entry.source];
    const energy = `Die ${source} feuert mit einem ${entry.weapon} auf die ${target}`;
    const projectile = `Die ${source} feuert einen ${entry.weapon} auf die ${target}`;
    const missed = `Die ${target} wurde verfehlt`;
    switch (entry.action) {
      case CombatAction.ENERGY_HIT:
        return [energy];
      case CombatAction.PROJECTILE_HIT:
        return [projectile];
      case CombatAction.ENERGY_MISS:
        return [energy, missed];
      case CombatAction.PROJECTILE_MISS:
        return [projectile, missed];
      default:
        return [this.line(entry, source)];
    }
  }

  private line(
    entry: CombatResult['rounds'][number]['log'][number],
    source: string,
  ): string {
    switch (entry.action) {
      case CombatAction.PREPARATION:
        return `- ${entry.detail ?? 'Kampfvorbereitung'}`;
      // Damage lines carry the STU `SpacecraftDamage` text as detail.
      case CombatAction.SHIELD_ABSORB:
        return entry.detail ?? `- Schildschaden: ${entry.value ?? 0} - Status: ${entry.remaining ?? 0}`;
      case CombatAction.HULL_DAMAGE:
        return entry.detail ?? `- Hüllenschaden: ${entry.value ?? 0} - Status: ${entry.remaining ?? 0}`;
      case CombatAction.SYSTEM_DAMAGED:
        return entry.detail ?? '- Folgendes System wurde beschädigt: Unbekannt';
      case CombatAction.SYSTEM_DISABLED:
        return `- Folgendes System wurde deaktiviert: ${entry.detail ?? 'Unbekannt'}`;
      case CombatAction.CRITICAL_HIT:
        return entry.detail ?? '- Kritischer Hüllen-Treffer';
      case CombatAction.ARMOR_ABSORB:
        return `Panzerung absorbiert ${entry.value ?? 0} Schaden.`;
      case CombatAction.SHIELD_REGEN:
        return `${source} regeneriert ${entry.value ?? 0} Schildenergie.`;
      case CombatAction.DESTROYED:
        // STU `SpacecraftDamage`; a detail carries the evacuation line that follows it.
        return entry.detail ?? '-- Das Schiff wurde zerstört!';
      default:
        return entry.detail ?? entry.action;
    }
  }
}
