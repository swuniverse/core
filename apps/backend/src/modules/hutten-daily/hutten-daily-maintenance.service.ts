import { Injectable } from '@nestjs/common';
import type { MaintenanceHandler } from '../tick/maintenance.service';
import { HuttenDailyClock } from './hutten-daily.clock';
import { HuttenDailyService } from './hutten-daily.service';

/** Wartungstick (03:00 Berlin): beendet abgelaufene Hutten-Aufträge und zieht den Auftrag des Tages. */
@Injectable()
export class HuttenDailyMaintenanceService implements MaintenanceHandler {
  readonly name = 'hutten-daily';

  constructor(
    private readonly service: HuttenDailyService,
    private readonly clock: HuttenDailyClock,
  ) {}

  /** Bei gesetztem Test-Datum läuft der Tick zur simulierten Zeit. */
  run(now: Date): Promise<string> {
    return this.service.runDaily(this.clock.isSimulated() ? this.clock.now() : now);
  }
}
