import { Injectable, OnModuleInit } from '@nestjs/common';
import { TransferService } from '../spacecraft/transfer.service';
import type { HuttenDailyAssignment, HuttenAssignmentParams } from './entities/hutten-daily-assignment.entity';
import { HuttenDailyCourierService } from './hutten-daily-courier.service';
import { HuttenDailyDistressService } from './hutten-daily-distress.service';
import { HuttenDailyEscortService } from './hutten-daily-escort.service';
import { HuttenDailyHuntService } from './hutten-daily-hunt.service';
import { HuttenDailySabotageService } from './hutten-daily-sabotage.service';
import { HuttenDailySalvageService } from './hutten-daily-salvage.service';
import { HuttenDailySmuggleService } from './hutten-daily-smuggle.service';
import type { HuttenMissionDef } from './hutten-daily.pool';
import type { HuttenScenarioPort } from './hutten-daily.scenarios';

/** Verteilt Start und Aufräumen auf das Szenario des Auftrags und leitet das Bergen aus Wracks weiter. */
@Injectable()
export class HuttenDailyScenarioRouter implements HuttenScenarioPort, OnModuleInit {
  constructor(
    private readonly transfer: TransferService,
    private readonly salvage: HuttenDailySalvageService,
    private readonly courier: HuttenDailyCourierService,
    private readonly hunt: HuttenDailyHuntService,
    private readonly distress: HuttenDailyDistressService,
    private readonly smuggle: HuttenDailySmuggleService,
    private readonly escort: HuttenDailyEscortService,
    private readonly sabotage: HuttenDailySabotageService,
  ) {}

  onModuleInit(): void {
    this.transfer.registerWreckRecoveryListener(async (info) => {
      await this.salvage.onRecovered(info);
      await this.courier.onRecovered(info);
      await this.hunt.onRecovered(info);
      await this.distress.onRecovered(info);
      await this.sabotage.onRecovered(info);
    });
  }

  pickSector(userId: number, mission: HuttenMissionDef) {
    return mission.scenario.type === 'smuggle' || mission.scenario.type === 'sabotage'
      ? this.smuggle.pickSector(userId, mission)
      : Promise.resolve(null);
  }

  async start(assignment: HuttenDailyAssignment, mission: HuttenMissionDef, now: Date, expiresAt: Date): Promise<Partial<HuttenAssignmentParams>> {
    switch (mission.scenario.type) {
      case 'courier':
        return this.courier.start(assignment, mission);
      case 'smuggle': {
        const meeting = await this.courier.start(assignment, mission);
        return { ...meeting, ...this.smuggle.start(assignment, mission) };
      }
      case 'hunt':
        return this.hunt.start(assignment, mission);
      case 'distress-signal':
        return this.distress.start(assignment, mission);
      case 'escort':
        return this.escort.start(assignment, mission);
      case 'sabotage':
        return this.sabotage.start(assignment, mission);
      default:
        return this.salvage.start(assignment, mission, now, expiresAt);
    }
  }

  async cleanup(assignment: HuttenDailyAssignment, mission: HuttenMissionDef): Promise<void> {
    if (assignment.params.debris) await this.salvage.cleanup(assignment);
    if (assignment.params.courier) await this.courier.cleanup(assignment);
    if (assignment.params.hunt) await this.hunt.cleanup(assignment);
    if (assignment.params.distress) await this.distress.cleanup(assignment);
    if (assignment.params.chase) await this.smuggle.cleanup(assignment);
    if (assignment.params.escort) await this.escort.cleanup(assignment);
    if (assignment.params.sabotage) await this.sabotage.cleanup(assignment);
    void mission;
  }
}
