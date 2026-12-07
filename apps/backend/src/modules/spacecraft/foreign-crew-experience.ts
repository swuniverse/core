import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { RelationshipResolverService } from '../alliance/relationship-resolver.service';
import { User } from '../auth/user.entity';
import { CrewEnhancementService } from './crew-enhancement.service';
import { CrewEnhancementEvent } from './crew-expertise';

/** STU's "foreign" crew experience: only against another player who is neither an NPC nor a friend. */
@Injectable()
export class ForeignCrewExperience {
  constructor(
    private readonly dataSource: DataSource,
    private readonly relationships: RelationshipResolverService,
    private readonly crewEnhancement: CrewEnhancementService,
  ) {}

  async grant(
    source: { id: number; userId: number },
    otherUserId: number | null | undefined,
    event: CrewEnhancementEvent,
    manager?: EntityManager,
  ): Promise<void> {
    if (otherUserId == null || otherUserId === source.userId) return;
    const [other, stance] = await Promise.all([
      (manager ?? this.dataSource.manager).findOneBy(User, { id: otherUserId }),
      this.relationships.resolve(source.userId, otherUserId),
    ]);
    if (!other || other.isNpc || stance.isFriend) return;
    await this.crewEnhancement.enhanceSpacecraft(source.id, event, manager);
  }
}
