import { SpacecraftTorpedoStorage } from '../spacecraft/entities/spacecraft-torpedo-storage.entity';
import { escapePodClassIds, isEscapePod } from '../spacecraft/escape-pod.service';
import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { DataSource, In, MoreThan } from 'typeorm';
import { Colony } from '../colony/entities/colony.entity';
import { Anomaly } from '../anomaly/entities/anomaly.entity';
import { cancelShipyardJobs } from '../spacecraft/shipyard-job-cancel';
import {
  AlertState,
  Spacecraft,
  SpacecraftStatus,
} from '../spacecraft/entities/spacecraft.entity';
import { SpacecraftRepairService } from '../spacecraft/spacecraft-repair.service';
import { SpacecraftCrewService } from '../spacecraft/spacecraft-crew.service';
import { SpacecraftAlertService } from '../spacecraft/spacecraft-alert.service';
import { initializeSpacecraftRuntimeSystems } from '../spacecraft/spacecraft-runtime-state.service';
import {
  CombatAction,
  type BattleParticipant,
  type CombatLogEntry,
} from './combat.engine';
import { CombatCause, isOneWayCombat } from './combat-cause';

const HELD_BY_TRACTOR = 'Das Schiff wird von einem Traktorstrahl gehalten';
const TRACTOR_REASONS = [HELD_BY_TRACTOR, 'Traktorstrahl ist aktiviert'];
const REACTION_LINES = [
  ['SHIELDS', 'Die Schilde wurden aktiviert'],
  ['SHORT_RANGE_SENSORS', 'Die Nahbereichssensoren wurden aktiviert'],
  ['WEAPONS', 'Die Energiewaffe wurde aktiviert'],
  ['TORPEDO_BANK', 'Der Torpedowerfer wurde aktiviert'],
] as const;

/** Persistent FightLib::ready actions before the pure engine takes its first turn. */
@Injectable()
export class BattlePreparationService {
  constructor(
    private readonly db: DataSource,
    private readonly repairs: SpacecraftRepairService,
    private readonly crew: SpacecraftCrewService,
    private readonly alerts: SpacecraftAlertService,
  ) {}

  async prepare(
    attackers: BattleParticipant[],
    defenders: BattleParticipant[],
    cause: CombatCause,
  ): Promise<CombatLogEntry[]> {
    const seen = new Set<number>();
    // Combat paths rarely load the ship class relation, so also know pods by class id.
    const podClassIds = await escapePodClassIds(this.db.manager);
    const selected = [
      ...attackers.map((member) => ({ ...member, role: 'attacker' as const })),
      ...(isOneWayCombat(cause)
        ? []
        : defenders.map((member) => ({
            ...member,
            role: 'defender' as const,
          }))),
    ].filter(({ ship }) => {
      // STU `FightLib::ready` skips escape pods.
      if (
        ship.hull <= 0 ||
        ship.status === SpacecraftStatus.DESTROYED ||
        isEscapePod(ship) ||
        podClassIds.has(ship.shipClassId) ||
        seen.has(ship.id)
      )
        return false;
      seen.add(ship.id);
      return true;
    });
    if (!selected.length) return [];
    const outcome = await this.db.transaction(async (manager) => {
      const ids = [...new Set(selected.map(({ ship }) => ship.id))].sort(
        (a, b) => a - b,
      );
      const current = await manager.find(Spacecraft, {
        where: { id: In(ids) },
        order: { id: 'ASC' },
        lock: { mode: 'pessimistic_write', onLocked: 'nowait' },
      });
      const changed: Array<{ original: Spacecraft; prepared: Spacecraft }> = [];
      const log: CombatLogEntry[] = [];
      // STU isUndockingMandatory: defenders undock only if one of them has enough crew.
      let defendersActive = false;
      for (const member of selected)
        if (member.role === 'defender' && (await this.crew.hasEnoughCrew(member.ship)))
          defendersActive = true;
      for (const member of selected) {
        const stored = current.find((ship) => ship.id === member.ship.id);
        if (!stored) throw new NotFoundException('Schiff nicht gefunden');
        if (stored.userId !== member.ship.userId)
          throw new ConflictException(
            'Schiffsbesitzer hat sich vor dem Kampf geändert',
          );
        if (stored.locationId !== member.ship.locationId)
          throw new ConflictException('Schiff hat den Kampfsektor verlassen');
        const ship = {
          ...member.ship,
          ...stored,
          location: member.ship.location,
          modules: member.modules,
          runtimeSystems: structuredClone(stored.runtimeSystems ?? {}),
        } as Spacecraft;
        changed.push({ original: member.ship, prepared: ship });
        if (ship.hull <= 0 || ship.status === SpacecraftStatus.DESTROYED)
          continue;
        const record = (detail: string) =>
          log.push({
            action: CombatAction.PREPARATION,
            source: member.role,
            sourceId: ship.id,
            detail,
          });
        if (
          ship.kind !== 'STATION' &&
          ship.dockedAtId != null &&
          (member.role === 'attacker' || defendersActive)
        ) {
          ship.dockedAtId = null;
          record('Das Schiff hat abgedockt');
        }
        // STU cancels repairs, retrofits and drives silently.
        await this.repairs.cancelTasks(manager, [ship.id], true);
        await cancelShipyardJobs(manager, ship.id, true);
        const systems = initializeSpacecraftRuntimeSystems(ship);
        for (const key of ['WARPDRIVE', 'CLOAK'] as const) {
          if (systems[key]?.active) systems[key]!.active = false;
        }
        const hasEnoughCrew = await this.crew.hasEnoughCrew(ship);
        // STU FightLib::readyInternal: no crew or computer means no reaction and no message.
        if (
          hasEnoughCrew &&
          systems.COMPUTER?.active &&
          systems.COMPUTER.integrity > 0
        ) {
          const anomalies =
            ship.locationId == null
              ? []
              : await manager.find(Anomaly, {
                  where: {
                    locationId: ship.locationId,
                    remainingTicks: MoreThan(0),
                  },
                  relations: ['type'],
                });
          const blocked = anomalies.find((anomaly) =>
            ['ION_STORM', 'SUBSPACE_ELLIPSE'].includes(anomaly.type?.key),
          );
          const held = await manager.exists(Spacecraft, {
            where: { tractoredShipId: ship.id },
          });
          const hasColony =
            ship.user?.isNpc === true ||
            (await manager.exists(Colony, { where: { userId: ship.userId } }));
          const wasGreen = ship.alertState === AlertState.GREEN;
          const wasActive = new Set(
            REACTION_LINES.filter(([key]) => systems[key]?.active).map(
              ([key]) => key,
            ),
          );
          try {
            const result = this.alerts.apply(
              ship,
              wasGreen ? AlertState.YELLOW : ship.alertState,
              {
                hasEnoughCrew,
                hasColony,
                hasTorpedoes: ship.alertState === AlertState.RED && !!systems.TORPEDO_BANK &&
                  await manager.exists(SpacecraftTorpedoStorage, {
                    where: { spacecraftId: ship.id, isActive: true, amount: MoreThan(0) },
                  }),
                combatReaction: wasGreen ? 'raise-only' : 'prepare',
                shieldBlocked: held
                  ? HELD_BY_TRACTOR
                  : blocked
                    ? blocked.type.key === 'ION_STORM'
                      ? 'Ionensturm am Ort'
                      : 'Subraumellipse am Ort'
                    : undefined,
              },
            );
            if (wasGreen)
              record('Erhöhung der Alarmstufe wurde durchgeführt, Grün -> Gelb');
            // STU AlertLevelBasedReaction reports only changes; other failures stay silent.
            for (const [key, line] of REACTION_LINES) {
              const tractorBlocked =
                key === 'SHIELDS' &&
                result.rejections.some(
                  ({ systemKey, reason }) =>
                    systemKey === key && TRACTOR_REASONS.includes(reason),
                );
              if (tractorBlocked)
                record(
                  'Die Schilde konnten wegen aktiviertem Traktorstrahl nicht aktiviert werden',
                );
              else if (!wasActive.has(key) && result.systems[key]?.active)
                record(line);
            }
          } catch (error) {
            // EPS shortage on the level change is an expected readiness failure.
            if (!(error instanceof BadRequestException)) throw error;
            record('Nicht genügend Energie vorhanden um auf Alarm-Gelb zu wechseln');
          }
        }
        await manager.save(Spacecraft, ship);
      }
      return { changed, log };
    });
    // Do not mutate caller snapshots until cancellation, refunds and readiness commit.
    for (const { original, prepared } of outcome.changed)
      Object.assign(original, prepared);
    return outcome.log;
  }
}
