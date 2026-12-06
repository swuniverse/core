import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { Crew } from '../colony/entities/crew.entity';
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
import { loadCrewRankNames } from './crew-rank-names';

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
        const automaticRank = automaticCrewRank(skill.expertise);
        if (
          crewRankDefinition(automaticRank).expertise >
          crewRankDefinition(assignment.crew.rank ?? CrewRank.CADET).expertise
        ) {
          assignment.crew.rank = automaticRank;
          await entityManager.save(assignment.crew);
        }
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

  async promote(userId: number, spacecraftId: number, crewId: number): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      // Serializes all promotions of one player so the per-rank limit cannot be exceeded concurrently.
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`crew-promote:${userId}`]);
      // STU PromoteCrew loads the crew through the player's ship.
      const onShip =
        (await manager.count(Spacecraft, { where: { id: spacecraftId, userId } })) > 0 &&
        (await manager.count(CrewAssignment, { where: { crewId, userId, spacecraftId } })) > 0;
      const crew = onShip
        ? await manager.findOne(Crew, {
            where: { id: crewId, userId },
            lock: { mode: 'pessimistic_write' },
          })
        : null;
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
      crew.rank = next.rank;
      await manager.save(crew);
    });
  }
}
