import { HttpException, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { WsEventType, type FrontMissionUpdate } from '@swuniverse/shared';
import { SpacecraftScanService } from '../spacecraft/spacecraft-scan.service';
import { SpacecraftService } from '../spacecraft/spacecraft.service';
import { TransferService } from '../spacecraft/transfer.service';
import type { MaintenanceHandler } from '../tick/maintenance.service';
import { GameGateway } from '../websocket/game.gateway';
import { FrontMissionsService } from './front-missions.service';

/** Front missions are fulfilled by ordinary ship actions: this connects scans and transfers to them. */
@Injectable()
export class FrontMissionActionsService implements OnModuleInit, MaintenanceHandler {
  readonly name = 'front-missions';
  private readonly logger = new Logger(FrontMissionActionsService.name);

  constructor(
    private readonly missions: FrontMissionsService,
    private readonly scans: SpacecraftScanService,
    private readonly spacecraft: SpacecraftService,
    private readonly transfers: TransferService,
    private readonly gateway: GameGateway,
  ) {}

  onModuleInit(): void {
    this.scans.registerSectorScanListener(({ userId, locationId }) => this.scanned(userId, { locationId }));
    this.spacecraft.registerTargetScanListener(({ userId, targetShipId }) =>
      this.scanned(userId, { shipId: targetShipId }),
    );
    this.spacecraft.registerMissionTargetSource(async (userId, systemId) => {
      try {
        return await this.missions.sightings(userId, systemId);
      } catch (error) {
        // The sensors work without the marks.
        this.logger.error('Front mission targets failed', error instanceof Error ? error.stack : error);
        return [];
      }
    });
    this.transfers.registerPrivateDeliveryListener(async (manager, d) => {
      const delivery = await this.missions.deliver(manager, d.userId, d.targetShipId, d.commodityId, d.amount);
      if (!delivery) return null;
      return async () => {
        this.emit(d.userId, { result: delivery.result, error: null });
        if (delivery.result) await this.missions.removeShip(d.targetShipId, d.userId);
      };
    });
  }

  /** Maintenance tick (03:00 Berlin): the ships of expired missions disappear. */
  async run(): Promise<string> {
    return `${await this.missions.removeLeftovers()} front mission ships removed`;
  }

  /** The scan itself has succeeded: a mission that cannot count must not make it fail. */
  private async scanned(userId: number, target: { locationId: number } | { shipId: number }): Promise<void> {
    try {
      const result = await this.missions.scanned(userId, target);
      if (result) this.emit(userId, { result, error: null });
    } catch (error) {
      if (error instanceof HttpException) this.emit(userId, { result: null, error: error.message });
      else this.logger.error('Front mission scan failed', error instanceof Error ? error.stack : error);
    }
  }

  private emit(userId: number, update: FrontMissionUpdate): void {
    void this.gateway.emitToUser(userId, WsEventType.FRONT_MISSION_UPDATED, update);
  }
}
