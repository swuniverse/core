import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { DeploymentMaintenanceGuard } from './deployment-maintenance.guard';
import { ReadinessController } from './readiness.controller';

@Module({
  controllers: [ReadinessController],
  providers: [
    DeploymentMaintenanceGuard,
    { provide: APP_GUARD, useExisting: DeploymentMaintenanceGuard },
  ],
})
export class DeploymentModule {}
