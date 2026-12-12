import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { Crew, CrewType } from '../colony/entities/crew.entity';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { CrewSkill } from './entities/crew-skill.entity';
import { Spacecraft } from './entities/spacecraft.entity';
import {
  automaticCrewRank,
  CREW_ENHANCEMENT_AMOUNTS,
  CREW_ENHANCEMENT_COOLDOWNS,
  CrewEnhancementEvent,
  crewRankDefinition,
  CrewRank,
  nextPromotableRank,
} from './crew-expertise';
import { CrewRankName, loadCrewRankNames } from './crew-rank-names';

/** STU `CreateEnhancementLog::getPromotion`. */
function promotionText(rankName: CrewRankName, userId: number, from: CrewRank, to: CrewRank): string {
  return `Beförderung ${rankName(userId, from)} -> ${rankName(userId, to)}`;
}

@Injectable()
export class CrewEnhancementService {
  constructor(private readonly dataSource: DataSource) {}

  async enhanceSpacecraft(
    spacecraftId: number,
    event: CrewEnhancementEvent,
    manager?: EntityManager,
    /** STU `CrewExperienceEvent::percentage`: scales the base amount. */
    percentage = 100,
  ): Promise<void> {
    const run = async (entityManager: EntityManager) => {
      const assignments = await entityManager.find(CrewAssignment, {
        where: { spacecraftId },
        relations: ['crew'],
      });
      const skills = assignments.length > 0 ? await entityManager.find(CrewSkill, {
        where: { crewId: In(assignments.map((assignment) => assignment.crewId)) },
      }) : [];
      const amounts = CREW_ENHANCEMENT_AMOUNTS[event];
      const cooldown = CREW_ENHANCEMENT_COOLDOWNS[event];
      let shipName: string | undefined;
      let rankName: CrewRankName | undefined;
      for (const assignment of assignments) {
        if (!assignment.slot) continue;
        const amount = Math.ceil(((amounts[assignment.slot] ?? 0) * percentage) / 100);
        if (amount <= 0) continue;
        if (cooldown && !(await this.claimCooldown(entityManager, assignment.crewId, event, cooldown))) continue;
        const skill =
          skills.find((value) => value.crewId === assignment.crewId && value.position === assignment.slot) ??
          entityManager.create(CrewSkill, {
            crewId: assignment.crewId,
            position: assignment.slot,
            expertise: 0,
          });
        skill.expertise += amount;
        await entityManager.save(skill);
        const oldRank = assignment.crew.rank ?? CrewRank.CADET;
        const automaticRank = automaticCrewRank(skill.expertise);
        const promoted = crewRankDefinition(automaticRank).expertise > crewRankDefinition(oldRank).expertise;
        if (promoted) {
          assignment.crew.rank = automaticRank;
          await entityManager.save(assignment.crew);
        }
        shipName ??= (await entityManager.findOne(Spacecraft, { where: { id: spacecraftId }, select: ['id', 'name'] }))?.name ?? '';
        rankName ??= await loadCrewRankNames(entityManager, assignments.map((value) => value.userId));
        await this.log(entityManager, {
          crew: assignment.crew,
          event,
          position: assignment.slot,
          amount,
          expertiseSum: skill.expertise,
          shipName,
          promotion: promoted ? promotionText(rankName, assignment.crew.userId, oldRank, automaticRank) : null,
        });
      }
    };
    if (manager) return run(manager);
    await this.dataSource.transaction(run);
  }

  /**
   * STU `SkillEnhancementLogRepository::hasCrewExperienceSince`, as one atomic upsert: the row lock makes a
   * concurrent grant for the same crew and event wait and then see the fresh timestamp.
   */
  private async claimCooldown(
    manager: EntityManager,
    crewId: number,
    event: CrewEnhancementEvent,
    seconds: number,
  ): Promise<boolean> {
    const claimed: unknown[] = await manager.query(
      `INSERT INTO crew_enhancement_cooldowns ("crewId", event, "grantedAt") VALUES ($1, $2, now())
       ON CONFLICT ("crewId", event) DO UPDATE SET "grantedAt" = now()
        WHERE crew_enhancement_cooldowns."grantedAt" <= now() - make_interval(secs => $3)
       RETURNING "crewId"`,
      [crewId, event, seconds],
    );
    return claimed.length > 0;
  }

  /** STU `CreateEnhancementLog::createEnhancementLog`. */
  /** Where the crew serves, for the log line (STU freezes the ship name there). */
  private async serviceLocationName(manager: EntityManager, crewId: number): Promise<string> {
    const assignment = await manager.findOne(CrewAssignment, { where: { crewId } });
    const [row] = assignment
      ? ((await manager.query(
          `SELECT COALESCE(
             (SELECT name FROM spacecraft WHERE id = $1),
             (SELECT name FROM colonies WHERE id = $2),
             (SELECT name FROM trade_posts WHERE id = $3)) AS name`,
          [assignment.spacecraftId, assignment.colonyId, assignment.tradePostId],
        )) as Array<{ name: string | null }>)
      : [];
    return row?.name ?? '';
  }

  private async log(
    manager: EntityManager,
    entry: {
      crew: Crew;
      event: CrewEnhancementEvent | null;
      position: CrewType | null;
      amount: number;
      expertiseSum: number;
      shipName: string;
      promotion: string | null;
    },
  ): Promise<void> {
    await manager.query(
      `INSERT INTO crew_enhancement_log ("crewId", event, position, amount, "expertiseSum", "crewName", "shipName", promotion)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [entry.crew.id, entry.event, entry.position, entry.amount, entry.expertiseSum, entry.crew.name, entry.shipName, entry.promotion],
    );
  }

  /** STU `PromoteCrew`: by crew id, wherever the crew serves; only its owner may promote. */
  async promote(userId: number, crewId: number): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      // Serializes all promotions of one player so the per-rank limit cannot be exceeded concurrently.
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`crew-promote:${userId}`]);
      const crew = await manager.findOne(Crew, {
        where: { id: crewId, userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!crew) throw new NotFoundException('Crewmitglied nicht gefunden');
      const skills = await manager.find(CrewSkill, { where: { crewId } });
      const highestExpertise = Math.max(0, ...skills.map((skill) => skill.expertise));
      const next = nextPromotableRank(crew.rank ?? CrewRank.CADET, highestExpertise);
      if (!next) throw new BadRequestException('Dieses Crewmitglied kann nicht befördert werden');
      const definition = crewRankDefinition(next.rank);
      const limit = 'limit' in definition ? definition.limit : null;
      const rankCount = await manager.count(Crew, { where: { userId, rank: next.rank } });
      if (limit != null && rankCount >= limit) {
        const rankName = await loadCrewRankNames(manager, [userId]);
        throw new BadRequestException(`Das Limit für den Rang ${rankName(userId, next.rank)} ist erreicht`);
      }
      const oldRank = crew.rank ?? CrewRank.CADET;
      crew.rank = next.rank;
      await manager.save(crew);
      await this.log(manager, {
        crew,
        event: null,
        position: null,
        amount: 0,
        expertiseSum: highestExpertise,
        shipName: await this.serviceLocationName(manager, crewId),
        promotion: promotionText(await loadCrewRankNames(manager, [userId]), userId, oldRank, next.rank),
      });
    });
  }
}
