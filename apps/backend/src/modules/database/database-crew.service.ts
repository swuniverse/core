import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  SPACECRAFT_CREW_POSITION_LABELS,
  type DatabaseCrewDismissResultDto,
  type DatabaseCrewDto,
  type DatabaseCrewLocationDto,
  type DatabaseCrewMemberDto,
  type DatabaseCrewmanDetailsDto,
} from '@swuniverse/shared';
import { DataSource, EntityManager, In } from 'typeorm';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { ColonyChangeable } from '../colony/entities/colony-changeable.entity';
import { Colony } from '../colony/entities/colony.entity';
import { Crew, CrewGender, CrewType } from '../colony/entities/crew.entity';
import {
  CREW_ENHANCEMENT_DESCRIPTIONS,
  CrewEnhancementEvent,
  CrewRank,
  CREW_RANKS,
  crewRankDefinition,
  followingCrewRank,
  nextPromotableRank,
  skillRank,
} from '../spacecraft/crew-expertise';
import { CrewEnhancementService } from '../spacecraft/crew-enhancement.service';
import { CREW_POSITION_ORDER } from '../spacecraft/crew-positions';
import { loadCrewRankNames, type CrewRankName } from '../spacecraft/crew-rank-names';
import { crewPortraitUrl } from '../spacecraft/crew-species';
import { CrewSkill } from '../spacecraft/entities/crew-skill.entity';
import { isEscapePod, settleEscapePods } from '../spacecraft/escape-pod.service';
import { Spacecraft, SpacecraftKind } from '../spacecraft/entities/spacecraft.entity';
import { resolveSpaceLocation } from '../spacecraft/spacecraft-field';
import { CREW_LOCATION_RELATIONS } from '../spacecraft/crew-trade-post';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import { TradePost } from '../trade/entities/trade-post.entity';
import { shutdownSystemsBelowMinimumCrew } from '../spacecraft/spacecraft-crew-shutdown';
import { sendTractorReleaseNotices } from '../spacecraft/tractor-beam-release';
import { MessagingService } from '../messaging/messaging.service';

const MAX_DISMISS_IDS = 500;

const POSITION_LABELS = SPACECRAFT_CREW_POSITION_LABELS as Record<CrewType, string>;
const POSITION_ORDER = [
  CrewType.CAPTAIN,
  CrewType.COMMAND,
  CrewType.SECURITY,
  CrewType.SCIENCE,
  CrewType.TECHNICAL,
  CrewType.NAVIGATION,
  CrewType.CREWMAN,
];

const GENDER_LABELS: Record<CrewGender, string> = {
  [CrewGender.MALE]: 'männlich',
  [CrewGender.FEMALE]: 'weiblich',
  [CrewGender.DIVERSE]: 'divers',
};

interface CrewEnhancementLogRow {
  id: number;
  event: CrewEnhancementEvent | null;
  position: CrewType | null;
  amount: number;
  expertiseSum: number;
  crewName: string;
  shipName: string;
  promotion: string | null;
  createdAt: Date;
}

const SECTOR_RELATIONS = CREW_LOCATION_RELATIONS.map((relation) => `location.${relation}`);

/** STU `ShowCrewManagement` and `DismissCrew`: the player's whole crew in one list. */
@Injectable()
export class DatabaseCrewService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly messaging: MessagingService,
    private readonly enhancement: CrewEnhancementService,
  ) {}

  async list(userId: number): Promise<DatabaseCrewDto> {
    const manager = this.dataSource.manager;
    const assignments = await manager.find(CrewAssignment, {
      where: { userId },
      relations: { crew: { species: true } },
      order: { crewId: 'ASC' },
    });
    const rankName = await loadCrewRankNames(manager, [userId]);
    return {
      members: await this.members(manager, userId, assignments, rankName),
      ranks: CREW_RANKS.map(({ rank, expertise }) => ({ rank, label: rankName(userId, rank), expertise })),
      positions: POSITION_ORDER.map((position) => ({ position, label: POSITION_LABELS[position] })),
    };
  }

  /** STU `ShowCrewmanDetails`: one own crew member wherever it serves; foreign crew stays hidden. */
  async details(userId: number, crewId: number, count = 5): Promise<DatabaseCrewmanDetailsDto> {
    const manager = this.dataSource.manager;
    const assignment = await this.ownAssignment(manager, userId, crewId);
    const limit = Math.min(100, Math.max(1, Math.trunc(count) || 5));
    const [rankName, rows] = await Promise.all([
      loadCrewRankNames(manager, [userId]),
      manager.query(
        `SELECT id, event, position, amount, "expertiseSum", "crewName", "shipName", promotion, "createdAt"
           FROM crew_enhancement_log WHERE "crewId" = $1 ORDER BY id DESC LIMIT $2`,
        [crewId, limit],
      ) as Promise<CrewEnhancementLogRow[]>,
    ]);
    const [member] = await this.members(manager, userId, [assignment], rankName);
    const skills = await manager.find(CrewSkill, { where: { crewId } });
    const nextStep = (rank: CrewRank, expertise: number) => {
      const next = followingCrewRank(rank);
      return next ? { label: rankName(userId, next.rank), missingExpertise: Math.max(0, next.expertise - expertise) } : null;
    };
    const expertiseOf = (position: CrewType) => skills.find((skill) => skill.position === position)?.expertise ?? 0;
    const promotion = nextPromotableRank(member.rank as CrewRank, member.highestExpertise);
    return {
      member: {
        ...member,
        gender: assignment.crew.gender,
        genderLabel: GENDER_LABELS[assignment.crew.gender] ?? '',
        promotion: promotion ? { rank: promotion.rank, label: rankName(userId, promotion.rank) } : null,
      },
      nextRank: nextStep(member.rank as CrewRank, member.highestExpertise),
      skills: CREW_POSITION_ORDER.flatMap((position) =>
        skills
          .filter((skill) => skill.position === position)
          .map((skill) => ({
            position,
            positionLabel: POSITION_LABELS[position],
            rank: skillRank(skill.expertise),
            rankLabel: rankName(userId, skillRank(skill.expertise)),
            expertise: skill.expertise,
            next: nextStep(skillRank(skill.expertise), skill.expertise),
          })),
      ),
      profile: {
        axes: CREW_POSITION_ORDER.filter((position) => position !== CrewType.CREWMAN).map((position) => ({
          position,
          label: POSITION_LABELS[position],
          expertise: expertiseOf(position),
        })),
        rings: CREW_RANKS.filter(({ expertise }) => expertise > 0).map(({ rank, expertise }) => ({ label: rankName(userId, rank), expertise })),
      },
      log: rows.map((row) => ({
        id: row.id,
        positionLabel: row.position ? (POSITION_LABELS[row.position] ?? row.position) : null,
        promotion: row.promotion,
        // STU SkillEnhancementLog::getDescription
        description: row.event
          ? `${row.crewName} von der ${row.shipName} hat nun ${row.expertiseSum} (${row.amount >= 0 ? '+' : ''}${row.amount}) Expertise` +
            `${row.promotion ? '' : ` (Rang ${rankName(userId, skillRank(row.expertiseSum))})`} für ${CREW_ENHANCEMENT_DESCRIPTIONS[row.event]}`
          : null,
        createdAt: new Date(row.createdAt).toISOString(),
      })),
    };
  }

  /** STU `RenameCrewman`: by crew id, wherever the crew serves. */
  async rename(userId: number, crewId: number, name: string): Promise<DatabaseCrewmanDetailsDto> {
    const trimmed = name?.trim();
    if (!trimmed) throw new BadRequestException('Der Crewmanname darf nicht leer sein');
    if (/\p{Cc}/u.test(trimmed)) throw new BadRequestException('Der Crewmanname enthält Steuerzeichen');
    if ([...trimmed].length > 255) throw new BadRequestException('Der Crewmanname ist zu lang');
    const assignment = await this.ownAssignment(this.dataSource.manager, userId, crewId);
    await this.dataSource.manager.update(Crew, { id: assignment.crewId, userId }, { name: trimmed });
    return this.details(userId, crewId);
  }

  /** STU `PromoteCrew`: by crew id, wherever the crew serves. */
  async promote(userId: number, crewId: number): Promise<DatabaseCrewmanDetailsDto> {
    await this.enhancement.promote(userId, crewId);
    return this.details(userId, crewId);
  }

  private async ownAssignment(manager: EntityManager, userId: number, crewId: number): Promise<CrewAssignment> {
    const assignment = await manager.findOne(CrewAssignment, {
      where: { crewId, crew: { userId } },
      relations: { crew: { species: true } },
    });
    if (!assignment) throw new NotFoundException('Crewmitglied nicht gefunden');
    return assignment;
  }

  /** Location, labels and skills of the given assignments (STU crew cards). */
  private async members(
    manager: EntityManager,
    userId: number,
    assignments: CrewAssignment[],
    rankName: CrewRankName,
  ): Promise<DatabaseCrewMemberDto[]> {
    const ids = (pick: (assignment: CrewAssignment) => number | null) => [
      ...new Set(assignments.map(pick).filter((id): id is number => id != null)),
    ];
    const [skills, ships, colonies, posts] = await Promise.all([
      manager.find(CrewSkill, { where: { crewId: In(assignments.map((a) => a.crewId)) } }),
      manager.find(Spacecraft, {
        where: { id: In(ids((a) => a.spacecraftId)) },
        relations: ['shipClass', 'location', ...SECTOR_RELATIONS],
      }),
      manager.find(Colony, { where: { id: In(ids((a) => a.colonyId)) }, relations: { celestialObject: true } }),
      manager.find(TradePost, { where: { id: In(ids((a) => a.tradePostId)) } }),
    ]);
    const [stations, postLocations] = await Promise.all([
      manager.find(Spacecraft, {
        where: { id: In(posts.flatMap((post) => (post.stationId == null ? [] : [post.stationId]))) },
      }),
      manager.find(SpaceLocation, {
        where: { id: In(posts.map((post) => post.locationId)) },
        relations: CREW_LOCATION_RELATIONS,
      }),
    ]);

    const skillsByCrew = new Map<number, CrewSkill[]>();
    for (const skill of skills) {
      skillsByCrew.set(skill.crewId, [...(skillsByCrew.get(skill.crewId) ?? []), skill]);
    }
    const skillsOf = (crewId: number) => skillsByCrew.get(crewId) ?? [];
    const shipById = new Map(ships.map((ship) => [ship.id, ship]));
    const colonyById = new Map(colonies.map((colony) => [colony.id, colony]));
    const postById = new Map(posts.map((post) => [post.id, post]));
    const stationById = new Map(stations.map((station) => [station.id, station]));

    const members = assignments.map((assignment): DatabaseCrewMemberDto => {
      const { crew } = assignment;
      const crewSkills = skillsOf(crew.id);
      const rank = crew.rank ?? CrewRank.CADET;
      let location: DatabaseCrewLocationDto | null = null;
      let foreignStation = false;
      let onShip = false;
      const host = assignment.spacecraftId == null ? undefined : shipById.get(assignment.spacecraftId);
      const pod = host && isEscapePod(host) ? host : undefined;
      const ship = pod ? undefined : host;
      const colony = assignment.colonyId == null ? undefined : colonyById.get(assignment.colonyId);
      const post = assignment.tradePostId == null ? undefined : postById.get(assignment.tradePostId);
      if (ship) {
        const isStation = ship.kind === SpacecraftKind.STATION;
        onShip = true;
        foreignStation = isStation && ship.userId !== userId;
        const own = ship.userId === userId;
        // Foreign hosts only show their name (STU): no live position, nothing of hidden RPG ships.
        const hidden = !own && ship.rpgHidden;
        location = {
          type: isStation ? 'STATION' : 'SHIP',
          id: hidden ? 0 : ship.id,
          name: hidden ? 'Verborgenes Schiff' : ship.name,
          own,
          shipClassId: hidden ? null : ship.shipClassId,
          shipClassKey: hidden ? null : (ship.shipClass?.key ?? null),
          sector: own ? resolveSpaceLocation(ship.location) : null,
          planet: null,
        };
      } else if (colony) {
        location = {
          type: 'COLONY',
          id: colony.id,
          name: colony.name,
          own: true,
          shipClassId: null,
          shipClassKey: null,
          sector: null,
          planet: {
            classId: colony.celestialObject?.classId ?? colony.colonyClassId,
            name: colony.celestialObject?.name ?? null,
            objectType: colony.celestialObject?.objectType ?? null,
          },
        };
      } else if (post) {
        const station = post.stationId == null ? undefined : stationById.get(post.stationId);
        foreignStation = (station?.userId ?? post.ownerId) !== userId;
        location = {
          type: 'TRADE_POST',
          id: post.id,
          name: station ? `${station.name} ${post.name}` : post.name,
          own: !foreignStation,
          shipClassId: station?.shipClassId ?? null,
          shipClassKey: null,
          sector: resolveSpaceLocation(postLocations.find((entry) => entry.id === post.locationId)),
          planet: null,
        };
      } else if (pod) {
        location = {
          type: 'ESCAPE_POD',
          id: pod.id,
          name: pod.name,
          own: true,
          shipClassId: null,
          shipClassKey: null,
          sector: resolveSpaceLocation(pod.location),
          planet: null,
        };
      }
      const position = onShip ? assignment.slot : null;
      return {
        id: crew.id,
        name: crew.name,
        rank,
        rankLabel: rankName(userId, rank),
        speciesLabel: crew.species?.name ?? '',
        portraitUrl: crewPortraitUrl(crew, position),
        rankExpertise: crewRankDefinition(rank).expertise,
        highestExpertise: Math.max(0, ...crewSkills.map((skill) => skill.expertise)),
        skills: crewSkills
          .map((skill) => ({
            position: skill.position,
            positionLabel: POSITION_LABELS[skill.position] ?? skill.position,
            rank: skillRank(skill.expertise),
            rankLabel: rankName(userId, skillRank(skill.expertise)),
            expertise: skill.expertise,
          }))
          .sort((a, b) => b.expertise - a.expertise),
        position,
        positionLabel: position ? (POSITION_LABELS[position] ?? position) : null,
        location,
        inEscapePod: pod !== undefined,
        onForeignStation: foreignStation,
        onForeignStationInactive: foreignStation && (post !== undefined || !assignment.slot),
      };
    });
    return members;
  }

  /** Dismisses the player's own crew; foreign or unknown ids are skipped and reported. */
  async dismiss(userId: number, crewIds: number[]): Promise<DatabaseCrewDismissResultDto> {
    const requested = [...new Set(crewIds)];
    if (requested.length > MAX_DISMISS_IDS) {
      throw new BadRequestException(`Es können höchstens ${MAX_DISMISS_IDS} Crewmitglieder auf einmal entlassen werden`);
    }
    const { releaseNotices, ...result } = await this.dataSource.transaction(async (manager) => {
      // Locks the hosts (pods are ships) before the crew like EscapePodService.landPod and syncs ship
      // counts under the ship lock, so a concurrent transfer cannot be overwritten with a stale count.
      const preview = await manager.find(CrewAssignment, { where: { crewId: In(requested), userId } });
      const lockedShips = new Set<number>();
      const lockHosts = async (assignments: CrewAssignment[]) => {
        const ships = [...new Set(assignments.flatMap((a) => (a.spacecraftId == null ? [] : [a.spacecraftId])))]
          .filter((id) => !lockedShips.has(id))
          .sort((a, b) => a - b);
        if (ships.length) {
          await manager.find(Spacecraft, { where: { id: In(ships) }, order: { id: 'ASC' }, lock: { mode: 'pessimistic_write' } });
          ships.forEach((id) => lockedShips.add(id));
        }
      };
      await lockHosts(preview);
      const owned = await manager.find(CrewAssignment, {
        where: { crewId: In(requested), userId },
        lock: { mode: 'pessimistic_write' },
        order: { crewId: 'ASC' },
      });
      await lockHosts(owned); // crew moved between the preview and the lock
      const dismissedIds = owned.map((assignment) => assignment.crewId);
      const shipIds = [...new Set(owned.flatMap((a) => (a.spacecraftId == null ? [] : [a.spacecraftId])))];
      const colonyIds = [...new Set(owned.flatMap((a) => (a.colonyId == null ? [] : [a.colonyId])))];
      if (dismissedIds.length) {
        // Assignments and skills go with the crew row (ON DELETE CASCADE).
        await manager.delete(Crew, { id: In(dismissedIds) });
      }
      await this.refreshShipCrew(manager, shipIds);
      const releaseNotices = await shutdownSystemsBelowMinimumCrew(manager, shipIds);
      await this.refreshColonyCrew(manager, colonyIds);
      const removedEscapePods = await settleEscapePods(manager, shipIds);
      const owns = new Set(dismissedIds);
      return {
        dismissed: dismissedIds.length,
        skippedIds: requested.filter((id) => !owns.has(id)),
        removedEscapePods,
        releaseNotices,
      };
    });
    await sendTractorReleaseNotices(this.messaging, releaseNotices);
    return result;
  }

  private async refreshShipCrew(manager: EntityManager, shipIds: number[]) {
    for (const id of shipIds) {
      const crew = await manager.count(CrewAssignment, { where: { spacecraftId: id } });
      await manager.update(Spacecraft, { id }, { crew });
    }
  }

  private async refreshColonyCrew(manager: EntityManager, colonyIds: number[]) {
    for (const colonyId of colonyIds) {
      const trainedCrew = await manager.count(CrewAssignment, { where: { colonyId } });
      await manager.update(ColonyChangeable, { colonyId }, { trainedCrew });
    }
  }
}
