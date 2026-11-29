import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../auth/user.entity';
import { AwardService } from './award.service';
import { factionAwardKey, TESTPILOT_REGISTRATION_DEADLINE } from './faction-awards';

/**
 * "Testpilot": everyone who registered before 1 March 2027 and has completed the
 * onboarding (faction chosen, first colony founded). Granted when the onboarding
 * finishes and retroactively by the missing-awards maintenance.
 */
@Injectable()
export class TestpilotAwardService {
  private readonly logger = new Logger(TestpilotAwardService.name);

  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly awards: AwardService,
  ) {}

  /** Grants the award if the player qualifies; returns whether it was newly granted. */
  async grantIfEligible(userId: number): Promise<boolean> {
    const user = await this.users.findOneBy({ id: userId });
    if (
      !user ||
      user.isNpc ||
      !user.onboardingCompleted ||
      !user.faction ||
      user.createdAt >= TESTPILOT_REGISTRATION_DEADLINE
    ) {
      return false;
    }
    return (await this.awards.grant(userId, factionAwardKey('TESTPILOT_REBEL', user.faction))).granted;
  }

  /** Retroactive grant for every qualifying player that does not have the award yet. */
  async backfill(): Promise<number> {
    const rows: Array<{ id: number }> = await this.users
      .createQueryBuilder('u')
      .select('u.id', 'id')
      .where('u."isNpc" = false')
      .andWhere('u."onboardingCompleted" = true')
      .andWhere('u.faction IS NOT NULL')
      .andWhere('u."createdAt" < :deadline', { deadline: TESTPILOT_REGISTRATION_DEADLINE })
      .andWhere(
        `NOT EXISTS (SELECT 1 FROM user_awards a WHERE a."userId" = u.id AND a."awardKey" LIKE 'TESTPILOT\\_%')`,
      )
      .orderBy('u.id')
      .getRawMany();
    let granted = 0;
    for (const { id } of rows) {
      try {
        if (await this.grantIfEligible(id)) granted++;
      } catch (error) {
        this.logger.error(`Testpilot award for user ${id} failed: ${String(error)}`);
      }
    }
    return granted;
  }
}
