import { requirePlayerSpacecraft } from '../spacecraft/rpg-visibility';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { RpgActionLockService } from '../spacecraft/rpg-action-lock.service';
import {
  FieldEffect,
  knownFieldEffects,
  WsEventType,
} from '@swuniverse/shared';
import { Spacecraft } from '../spacecraft/entities/spacecraft.entity';
import { SpacecraftModule } from '../spacecraft/entities/spacecraft-module.entity';
import { SpacecraftDestructionService } from '../spacecraft/spacecraft-destruction.service';
import { escapePodClassIds } from '../spacecraft/escape-pod.service';
import { SpacecraftDestructionCause } from '../spacecraft/spacecraft-destruction-cause';
import { GameGateway } from '../websocket/game.gateway';
import {
  COMBATS_EVENT,
  DESTROYED_SHIPS_EVENT,
} from '../statistics/statistic-events';
import { StatisticsService } from '../statistics/statistics.service';
import { CombatAction, CombatEngine, type EnergyFiringMode } from './combat.engine';
import { CombatCause } from './combat-cause';
import { CombatReportFormatter } from './combat-report.formatter';
import { BattlePreparationService } from './battle-preparation.service';
import { CrewEnhancementService } from '../spacecraft/crew-enhancement.service';
import { CrewEnhancementEvent } from '../spacecraft/crew-expertise';

/**
 * Already authoritatively determined parties of a battle. The resolver never
 * checks ownership or authorization; callers (manual attack adapter, alarm
 * reactions) decide who fights.
 */
export interface BattleResolutionInput {
  attackers: Spacecraft[];
  defenders: Spacecraft[];
  /** Ship that triggered the battle (for combat-started events). */
  initiatorShipId: number;
  /** Ship that was targeted (for combat-started events). */
  targetShipId: number;
  /** User credited with kills of defending ships. */
  attackerUserId: number;
  /** User credited with kills of attacking ships. */
  defenderUserId: number;
  /** Defaults to an ordinary two-way ship fight. */
  cause?: CombatCause;
  /** Caller-supplied energy targeting modes; ordinary battles default to focus. */
  energyFiringModes?: Readonly<Record<number, EnergyFiringMode>>;
}

/** Context-free battle execution: engine, destruction, statistics, report. */
@Injectable()
export class BattleResolverService {
  private readonly logger = new Logger(BattleResolverService.name);

  constructor(
    @InjectRepository(SpacecraftModule)
    private readonly moduleRepo: Repository<SpacecraftModule>,
    private readonly engine: CombatEngine,
    private readonly gateway: GameGateway,
    private readonly destructionService: SpacecraftDestructionService,
    private readonly reportFormatter: CombatReportFormatter,
    private readonly statisticsService: StatisticsService,
    private readonly preparation: BattlePreparationService,
    @Optional() private readonly actions?: RpgActionLockService,
    @Optional() private readonly crewEnhancement?: CrewEnhancementService,
  ) {}

  async resolve(
    input: BattleResolutionInput,
  ): Promise<ReturnType<CombatReportFormatter['formatBattle']>> {
    if (!this.actions) return this.resolveVisible(input);
    const ids = [...input.attackers, ...input.defenders].map((ship) => ship.id);
    return this.actions.runPlayer(ids, async (manager) => {
      const current = await manager.find(Spacecraft, {
        where: { id: In(ids) },
      });
      for (const id of ids)
        requirePlayerSpacecraft(current.find((ship) => ship.id === id));
      return this.resolveVisible(input);
    });
  }

  /** STU AbstractWeaponPhase: every missed energy or projectile shot trains the target's crew. */
  private async grantEvasions(log: Array<{ action: CombatAction | string; targetId?: number | null }>) {
    const misses = new Map<number, number>();
    for (const entry of log) {
      if (entry.targetId == null) continue;
      if (entry.action !== CombatAction.ENERGY_MISS && entry.action !== CombatAction.PROJECTILE_MISS) continue;
      misses.set(entry.targetId, (misses.get(entry.targetId) ?? 0) + 1);
    }
    for (const [targetId, count] of misses) {
      await this.crewEnhancement
        ?.enhanceSpacecraft(targetId, CrewEnhancementEvent.EVADE_ATTACK, undefined, 100 * count)
        .catch((error: unknown) => this.logger.error('Crew experience for evaded shots failed', error));
    }
  }

  private async resolveVisible(
    input: BattleResolutionInput,
  ): Promise<ReturnType<CombatReportFormatter['formatBattle']>> {
    const { attackers, defenders } = input;
    const participants = [...attackers, ...defenders];
    for (const ship of participants) requirePlayerSpacecraft(ship);
    const modules = await this.moduleRepo.find({
      where: participants.map((ship) => ({ spacecraftId: ship.id })),
    });
    const party = (ships: Spacecraft[]) =>
      ships.map((ship) => ({
        ship,
        modules: modules.filter((module) => module.spacecraftId === ship.id),
        energyFiringMode: input.energyFiringModes?.[ship.id],
        ...this.fieldEffectContext(ship),
      }));

    const attackerParty = party(attackers);
    const defenderParty = party(defenders);
    const cause = input.cause ?? CombatCause.SHIP_FIGHT;
    const preparationLog = await this.preparation.prepare(
      attackerParty,
      defenderParty,
      cause,
    );

    const result = await this.engine.resolveBattle(
      attackerParty,
      defenderParty,
      cause,
    );
    if (preparationLog.length) {
      if (!result.rounds.length) result.rounds.push({ round: 1, log: [] });
      result.rounds[0].log.unshift(...preparationLog);
    }
    const destroyedIds = new Set(result.destroyedShipIds);
    const destructionCause =
      cause === CombatCause.ALERT_YELLOW || cause === CombatCause.ALERT_RED
        ? SpacecraftDestructionCause[cause]
        : SpacecraftDestructionCause.SHIP_FIGHT;
    const log = result.rounds.flatMap((round) => round.log);
    // Before destruction: a destroyed ship's crew leaves for an escape pod.
    await this.grantEvasions(log);
    for (const ship of participants.filter(({ id }) => destroyedIds.has(id))) {
      const lost = log.find((entry) => entry.action === CombatAction.DESTROYED && entry.sourceId === ship.id);
      const before = lost ? log.slice(0, log.indexOf(lost)) : [...log];
      const killerId = before.reverse().find(
        (entry) =>
          entry.targetId === ship.id &&
          (entry.action === CombatAction.ENERGY_HIT || entry.action === CombatAction.PROJECTILE_HIT),
      )?.sourceId;
      const killer = participants.find(({ id }) => id === killerId);
      const isAttacker = attackers.includes(ship);
      // Without a logged hit the opposing initiator/target stands in as destroyer.
      const standIn = participants.find(({ id }) => id === (isAttacker ? input.targetShipId : input.initiatorShipId));
      const destroyer = killer
        ? { userId: killer.userId, shipId: killer.id, name: killer.name }
        : { userId: isAttacker ? input.defenderUserId : input.attackerUserId, name: standIn?.name ?? '' };
      const lines = await this.destructionService.destroyFromCombat(ship.id, destroyer, destructionCause);
      // STU `CrewEvacuation`: the evacuation follows the destruction line in the fight log.
      const round = result.rounds.find((candidate) => lost && candidate.log.includes(lost)) ?? result.rounds.at(-1);
      round?.log.splice(
        lost ? round.log.indexOf(lost) + 1 : round.log.length,
        0,
        ...lines.map((detail) => ({
          action: CombatAction.DESTROYED,
          source: isAttacker ? ('attacker' as const) : ('defender' as const),
          sourceId: ship.id,
          detail,
        })),
      );
    }
    const report = this.reportFormatter.formatBattle(
      result,
      attackers,
      defenders,
    );
    for (const ship of participants) {
      if (destroyedIds.has(ship.id)) continue;
      ship.lastCombatReport = report;
      await this.destructionService.saveCombatSurvivor(ship);
    }
    await this.moduleRepo.save(modules);
    // Pods belong to Niemand and are no player ships (like `PLAYER_SHIPS`).
    const podClassIds = await escapePodClassIds(this.moduleRepo.manager);
    await this.countCombat(
      participants.filter((ship) => destroyedIds.has(ship.id) && !podClassIds.has(ship.shipClassId)).length,
    );
    // Destruction and survivor saves commit in their own transactions, so clients may refetch now.
    for (const ownerId of new Set(participants.map((ship) => ship.userId))) {
      this.gateway.emitToUser(ownerId, WsEventType.COMBAT_FINISHED, {
        attackerId: input.initiatorShipId,
        defenderId: input.targetShipId,
      });
    }
    // STU `LogTypeEnum::BATTLE`: one line per resolved battle.
    this.logger.log(
      `Battle resolved: cause=${cause} attackers=${attackers.map(({ id }) => id).join(',')} defenders=${defenders.map(({ id }) => id).join(',')} destroyed=${[...destroyedIds].join(',') || '-'}`,
    );

    return report;
  }

  private fieldEffectContext(ship: Spacecraft): {
    fieldEffects: FieldEffect[];
    fieldTypeName?: string;
  } {
    const field =
      ship.location.kind === 'SYSTEM_FIELD'
        ? ship.location.systemField
        : ship.location.galaxyField;
    return {
      fieldEffects: knownFieldEffects([
        ...(field?.fieldType?.effects ?? []),
        ...(field && 'effects' in field ? (field.effects ?? []) : []),
      ]),
      fieldTypeName: field?.fieldType?.name,
    };
  }

  private async countCombat(destroyedShips: number): Promise<void> {
    await this.statisticsService.countEvent(COMBATS_EVENT);
    if (destroyedShips > 0) {
      await this.statisticsService.countEvent(
        DESTROYED_SHIPS_EVENT,
        destroyedShips,
      );
    }
  }
}
