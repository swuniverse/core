import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Optional,
} from '@nestjs/common';
import { nextDrawAfter } from './hutten-daily.logic';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Testwerkzeuge des Hutten-Auftrags (Testdatum, Ziehung erzwingen, Läufe auslösen) gibt es nur außerhalb der Produktion. */
export function huttenTestToolsEnabled(nodeEnv: string | undefined = process.env.NODE_ENV): boolean {
  return nodeEnv !== 'production';
}

/** Optionaler Provider für die echte Zeit (Tests); sonst `new Date()`. */
export const HUTTEN_REAL_NOW = 'HUTTEN_REAL_NOW';

/**
 * Die Uhr des Hutten-Auftrags. Normalerweise die echte Zeit; für lokale Tests lässt sich ein Datum
 * setzen (Admin-Center). Die simulierte Zeit startet kurz nach der Ziehung (03:00 Berlin) des Tages und
 * läuft von dort mit der echten Zeit weiter. Gilt nur für das Hutten-Event, nicht für das ganze Spiel,
 * und nur im Speicher (Neustart = echte Zeit). In Produktion ist das Setzen gesperrt.
 */
@Injectable()
export class HuttenDailyClock {
  private offsetMs = 0;
  private simulatedDay: string | null = null;

  constructor(
    @Optional()
    @Inject(HUTTEN_REAL_NOW)
    private readonly realNow: () => Date = () => new Date(),
  ) {}

  now(): Date {
    return new Date(this.realNow().getTime() + this.offsetMs);
  }

  /** Gesetztes Datum (`YYYY-MM-DD`) oder `null` für die echte Zeit. */
  setDate(day: string | null, allowed = huttenTestToolsEnabled()): void {
    if (!allowed)
      throw new ForbiddenException('Datum setzen ist in Produktion gesperrt');
    if (day == null) {
      this.offsetMs = 0;
      this.simulatedDay = null;
      return;
    }
    if (!DAY.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`)))
      throw new BadRequestException('Datum erwartet das Format JJJJ-MM-TT');
    // 03:00 Berlin des Tages, plus 10 Sekunden: gleich nach der Ziehung.
    const before = new Date(Date.parse(`${day}T00:00:00Z`) - 12 * 3600_000);
    const target = nextDrawAfter(before).getTime() + 10_000;
    this.offsetMs = target - this.realNow().getTime();
    this.simulatedDay = day;
  }

  isSimulated(): boolean {
    return this.simulatedDay != null;
  }

  state(): { simulated: boolean; day: string | null; now: string; realNow: string; enabled: boolean } {
    return {
      enabled: huttenTestToolsEnabled(),
      simulated: this.simulatedDay != null,
      day: this.simulatedDay,
      now: this.now().toISOString(),
      realNow: this.realNow().toISOString(),
    };
  }
}
