import { Module } from '@nestjs/common';
import { MessagingModule } from '../messaging/messaging.module';
import { CrewSpeciesController, CrewSpeciesModerationController } from './crew-species.controller';
import { CrewSpeciesSubmissionService } from './crew-species-submission.service';

/** Player-submitted crew species, their portraits and moderation (soc-AUD-12f). */
@Module({
  imports: [MessagingModule],
  controllers: [CrewSpeciesController, CrewSpeciesModerationController],
  providers: [CrewSpeciesSubmissionService],
})
export class CrewSpeciesModule {}
