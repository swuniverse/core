import { isRpgHidden } from '../spacecraft/rpg-visibility';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { isVacationEffective, type CombatReportDto } from '@swuniverse/shared';
import {
  RelationshipResolverService,
  type ResolvedStance,
} from '../alliance/relationship-resolver.service';
import { BattleResolverService } from '../combat/battle-resolver.service';
import { attackingParty } from '../combat/battle-parties';
import { CombatCause } from '../combat/combat-cause';
import { MessagingService } from '../messaging/messaging.service';
import {
  AlertState,
  Spacecraft,
  SpacecraftOperatingMode,
  SpacecraftStatus,
} from '../spacecraft/entities/spacecraft.entity';
import { Fleet } from '../spacecraft/entities/fleet.entity';
import { TradePost } from '../trade/entities/trade-post.entity';
import { isNeutralPortLocation } from './neutral-port';
import { isHiddenFromViewer } from '../spacecraft/spacecraft-cloak';
import {
  MOVEMENT_REACTIONS,
  type MovementReaction,
  type MovementReactionContext,
  type MovementReactionOutcome,
} from '../spacecraft/movement-reaction.port';
import { spacecraftSectorString } from '../spacecraft/spacecraft-field';
import { sendAttackCycleMessages } from '../combat/attack-cycle-messages';

export const COMBAT_RELATIONS = [
  'user',
  'location',
  'location.galaxyField',
  'location.galaxyField.fieldType',
  'location.systemField',
  'location.systemField.fieldType',
  'location.systemField.starSystem',
];

/** STU `SkipDetection`: yellow fires on enemies only, red on everyone but friends. */
export function reactsToIncoming(alertState: AlertState, stance: Pick<ResolvedStance, 'isFriend' | 'isEnemy'>): boolean {
  if (alertState === AlertState.YELLOW) return stance.isEnemy;
  if (alertState === AlertState.RED) return !stance.isFriend;
  return false;
}

export const ALERT_DESCRIPTIONS: Partial<Record<AlertState, string>> = {
  [AlertState.YELLOW]: '[b][color=yellow]Alarm-Gelb[/color][/b]',
  [AlertState.RED]: '[b][color=red]Alarm Rot[/color][/b]',
};

/** STU `AlertedShipInformation`: alerted parties on the reached field by alert state and fleet/single ship. */
function alertedShipInformation(parties: Spacecraft[], { x, y }: { x: number; y: number }): string[] {
  return [
    [AlertState.RED, false, 'Flotte(n) auf [b][color=red]Alarm Rot![/color][/b]'],
    [AlertState.RED, true, 'Einzelschiff(e) auf [b][color=red]Alarm Rot![/color][/b]'],
    [AlertState.YELLOW, false, 'Flotte(n) auf [b][color=yellow]Alarm-Gelb![/color][/b]'],
    [AlertState.YELLOW, true, 'Einzelschiff(e) auf [b][color=yellow]Alarm-Gelb![/color][/b]'],
  ].flatMap(([alertState, single, label]) => {
    const count = parties.filter((ship) => ship.alertState === alertState && (ship.fleetId == null) === single).length;
    return count ? [`In Sektor ${x}|${y} ${count > 1 ? 'befinden sich' : 'befindet sich'} ${count} ${label}`] : [];
  });
}

/** Fisher-Yates like STU's `shuffle` of the alerted battle parties. */
function shuffled<T>(items: T[]): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(Math.random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

export const operational = (ship: Spacecraft) =>
  !isRpgHidden(ship) &&
  !ship.disabled &&
  ship.status === SpacecraftStatus.IDLE &&
  ship.operatingMode !== SpacecraftOperatingMode.STANDBY;

const ALERT_LEVEL: Record<AlertState, number> = {
  [AlertState.GREEN]: 0,
  [AlertState.YELLOW]: 1,
  [AlertState.RED]: 2,
};

/** STU `isWarped`: hyperdrive running in open space. */
const isWarped = (ship: Spacecraft) =>
  ship.location?.kind === 'GALAXY_FIELD' &&
  (ship.runtimeSystems?.WARPDRIVE as { active?: boolean } | undefined)?.active === true;

/** STU `AlertStateBattleParty::initMembers`: not warped and alerted at least like the leader. */
const joinsAlertParty = (ship: Spacecraft, leader: Spacecraft, warped: (ship: Spacecraft) => boolean) =>
  !warped(ship) && ALERT_LEVEL[ship.alertState] >= ALERT_LEVEL[leader.alertState];

/**
 * Alert reaction on a reached field (STU `AlertReactionFacade`): every
 * eligible foreign alerted ship or fleet attacks the incoming party in random
 * order until it is defeated. Like STU the flight itself continues with the
 * survivors.
 */
@Injectable()
export class AlertReactionService implements MovementReaction, OnModuleInit {
  constructor(
    @Inject(MOVEMENT_REACTIONS)
    private readonly reactions: MovementReaction[],
    @InjectRepository(Spacecraft)
    private readonly shipRepo: Repository<Spacecraft>,
    @InjectRepository(Fleet)
    private readonly fleetRepo: Repository<Fleet>,
    @InjectRepository(TradePost)
    private readonly tradePostRepo: Repository<TradePost>,
    private readonly relationships: RelationshipResolverService,
    private readonly battleResolver: BattleResolverService,
    private readonly messaging: MessagingService,
  ) {}

  onModuleInit(): void {
    if (!this.reactions.includes(this)) this.reactions.push(this);
  }

  async afterTransition(context: MovementReactionContext): Promise<MovementReactionOutcome | void> {
    const { leader, participants, tractoringShip } = context;
    if (await isNeutralPortLocation(this.tradePostRepo, leader.locationId)) return;
    const ships = await this.shipRepo.find({
      where: { locationId: leader.locationId, carriedById: IsNull() },
      relations: COMBAT_RELATIONS,
      order: { id: 'ASC' },
    });
    const participantIds = new Set(participants.map((ship) => ship.id));
    // STU `ShipMover::alertReactionCheck`: ships towed by the incoming party
    // get their own reaction afterwards, collected before the fight.
    const tows = tractoringShip
      ? []
      : ships.flatMap((tower) => {
          const towed = ships.find((ship) => ship.id === tower.tractoredShipId);
          return participantIds.has(tower.id) && towed ? [{ tower, towed }] : [];
        });
    const reports = await this.fight(context, ships);
    for (const { tower, towed } of tows) {
      if (towed.status === SpacecraftStatus.DESTROYED) continue;
      const outcome = await this.afterTransition({
        ...context,
        leader: towed,
        participants: [towed],
        tractoringShip: tower,
      });
      reports.push(...(outcome?.reports ?? []));
    }
    if (!reports.length) return;
    return { reports, changedParticipants: true };
  }

  private async fight(
    { leader, participants, tractoringShip, coordinate }: MovementReactionContext,
    ships: Spacecraft[],
  ): Promise<CombatReportDto[]> {
    const incomingUserId = leader.userId;
    const participantIds = new Set(participants.map((ship) => ship.id));
    const towers = new Map(ships.map((ship) => [ship.tractoredShipId, ship]));
    // STU `Ship::isWarped`: a towed ship shares its puller's hyperspace state.
    const warped = (ship: Spacecraft) => isWarped(towers.get(ship.id) ?? ship);
    // STU `IncomingBattleParty`: ships in hyperspace are not attacked.
    let incoming = ships.filter((ship) => participantIds.has(ship.id) && operational(ship) && !warped(ship));
    const incomingUser = ships.find((ship) => ship.id === leader.id)?.user;
    if (!incoming.length || !incomingUser || isVacationEffective(incomingUser)) return [];

    const foreign = ships.filter(
      (ship) =>
        ship.userId !== incomingUserId &&
        operational(ship) &&
        !isHiddenFromViewer(ship, incomingUserId) &&
        !isVacationEffective(ship.user),
    );
    const fleetIds = [...new Set(foreign.flatMap((ship) => (ship.fleetId == null ? [] : [ship.fleetId])))];
    const fleetLeaders = new Map(
      (fleetIds.length ? await this.fleetRepo.findBy({ id: In(fleetIds) }) : []).map((fleet) => [
        fleet.id,
        fleet.leaderId,
      ]),
    );
    const candidates = foreign.filter(
      (ship) =>
        ship.alertState !== AlertState.GREEN &&
        !warped(ship) &&
        (ship.fleetId == null || fleetLeaders.get(ship.fleetId) === ship.id),
    );
    if (!candidates.length) return [];

    const stance = async (userId: number, otherId: number) =>
      userId === otherId ? { isFriend: true, isEnemy: false } : this.relationships.resolve(userId, otherId);
    const eligible: Spacecraft[] = [];
    const trojanHorseWitnesses = new Set<number>();
    for (const candidate of candidates) {
      const towardsIncoming = await stance(candidate.userId, incomingUserId);
      // STU `SkipDetection`: friends of the puller hold fire and learn about the trojan horse.
      if (
        tractoringShip &&
        (candidate.alertState !== AlertState.YELLOW || towardsIncoming.isEnemy) &&
        (await stance(candidate.userId, tractoringShip.userId)).isFriend
      ) {
        if (!towardsIncoming.isFriend) trojanHorseWitnesses.add(candidate.userId);
        continue;
      }
      if (reactsToIncoming(candidate.alertState, towardsIncoming)) eligible.push(candidate);
    }
    if (tractoringShip) {
      // STU `TrojanHorseNotifier`.
      const text = `Die ${tractoringShip.name} von Spieler ${tractoringShip.user?.username} ist in Sektor ${spacecraftSectorString(tractoringShip)} eingeflogen und hat dabei die ${leader.name} von Spieler ${incomingUser.username} gezogen`;
      for (const userId of trojanHorseWitnesses) await this.messaging.sendSystem(userId, text);
    }

    const reports: CombatReportDto[] = [];
    let information = alertedShipInformation(eligible, coordinate);
    for (const candidate of shuffled(eligible)) {
      if (!incoming.length) break;
      if (candidate.status === SpacecraftStatus.DESTROYED) continue;
      const attackers = attackingParty(
        candidate,
        candidate.fleetId == null ? null : fleetLeaders.get(candidate.fleetId),
        foreign.filter(
          (ship) => ship.status !== SpacecraftStatus.DESTROYED && joinsAlertParty(ship, candidate, warped),
        ),
      );
      const defenders = incoming.filter((ship) => !isHiddenFromViewer(ship, candidate.userId));
      if (!defenders.length) continue;

      const report: CombatReportDto = await this.battleResolver.resolve({
        attackers,
        defenders,
        initiatorShipId: candidate.id,
        targetShipId: defenders.find((ship) => ship.id === leader.id)?.id ?? defenders[0].id,
        attackerUserId: candidate.userId,
        defenderUserId: incomingUserId,
        cause: candidate.alertState === AlertState.RED ? CombatCause.ALERT_RED : CombatCause.ALERT_YELLOW,
      });
      reports.push(report);
      const destroyed = new Set(report.outcome.destroyedShipIds);
      // STU `performAttackCycle`: no "Angriff durchgeführt" once the incoming leader is destroyed.
      report.information = destroyed.has(leader.id)
        ? information
        : [
            ...information,
            `${ALERT_DESCRIPTIONS[candidate.alertState] ?? 'Alarm'} fremder Schiffe auf Feld ${coordinate.x}|${coordinate.y}, Angriff durchgeführt`,
          ];
      information = [];
      for (const ship of [...attackers, ...defenders]) {
        if (destroyed.has(ship.id)) ship.status = SpacecraftStatus.DESTROYED;
      }
      for (const ship of participants) {
        if (destroyed.has(ship.id)) ship.status = SpacecraftStatus.DESTROYED;
      }
      incoming = incoming.filter((ship) => !destroyed.has(ship.id));
      await sendAttackCycleMessages(this.messaging, {
        description: ALERT_DESCRIPTIONS[candidate.alertState] ?? 'Alarm',
        alerted: candidate,
        incomingUserId,
        sector: spacecraftSectorString(ships.find((ship) => ship.id === leader.id) ?? leader),
        participants: [...attackers, ...defenders],
        report,
      });
    }
    return reports;
  }
}
