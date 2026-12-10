import { Module } from '@nestjs/common';
import { AnomalyModule } from '../anomaly/anomaly.module';
import { AdminLiveMapController } from './admin-live-map.controller';
import { AdminLiveMapService } from './admin-live-map.service';

/** Own module: the live map needs the anomaly registry, which StarmapModule must not import. */
@Module({
  imports: [AnomalyModule],
  controllers: [AdminLiveMapController],
  providers: [AdminLiveMapService],
})
export class AdminLiveMapModule {}
