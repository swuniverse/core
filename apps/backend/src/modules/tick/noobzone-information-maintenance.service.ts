import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { STARTER_NOOBZONE_MAX_ACCOUNT_AGE_MS } from '../colonization/colonization.service';
import { MessagingService } from '../messaging/messaging.service';
import type { MaintenanceHandler } from './maintenance.service';

const DAY_MS = 24 * 60 * 60 * 1000;
/** STU warns one month (30 days) before the Noobzone closes for an account. */
export const NOOBZONE_WARNING_AGE_MS = STARTER_NOOBZONE_MAX_ACCOUNT_AGE_MS - 30 * DAY_MS;

const NOTICES = [
  {
    key: 'warning',
    ageMs: NOOBZONE_WARNING_AGE_MS,
    text: (layers: string) =>
      `Du bist jetzt seit ${NOOBZONE_WARNING_AGE_MS / DAY_MS} Tagen in der Galaxis unterwegs. Deine Fraktion gestattet dir noch 30 Tage, neue Kolonien in der Noobzone ${layers} zu gründen. Halte schon einmal Ausschau nach Kolonien in anderen Sektoren. Deine bestehenden Kolonien bleiben natürlich erhalten, solange du sie nicht aufgibst.`,
  },
  {
    key: 'closed',
    ageMs: STARTER_NOOBZONE_MAX_ACCOUNT_AGE_MS,
    text: (layers: string) =>
      `Du kannst ab sofort keine neuen Kolonien mehr in der Noobzone ${layers} gründen. Deine bestehenden Kolonien bleiben erhalten, bis du sie aufgibst.`,
  },
] as const;

/**
 * STU `UserInformation`: players with a colony in a Noobzone layer are told
 * 30 days before and on the day their account age ends Noobzone colonization
 * (`STARTER_NOOBZONE_MAX_ACCOUNT_AGE_MS`, 150 days). Each notice is keyed per
 * player, so a rerun of the same window sends nothing twice.
 */
@Injectable()
export class NoobzoneInformationMaintenanceService implements MaintenanceHandler {
  readonly name = 'user-information';

  constructor(
    private readonly dataSource: DataSource,
    private readonly messaging: MessagingService,
  ) {}

  async run(now: Date): Promise<string> {
    let sent = 0;
    for (const notice of NOTICES) {
      const latest = new Date(now.getTime() - notice.ageMs);
      const rows = (await this.dataSource.query(
        `SELECT u."id", string_agg(DISTINCT l."name", ', ' ORDER BY l."name") AS "layers"
           FROM "users" u
           JOIN "colonies" c ON c."userId" = u."id" AND NOT c."isAbandoned"
           JOIN "star_systems" s ON s."id" = c."starSystemId"
           JOIN "layers" l ON l."id" = s."layerId" AND l."isNoobzone"
          WHERE NOT u."isNpc" AND u."createdAt" <= $1 AND u."createdAt" > $2
          GROUP BY u."id"
          ORDER BY u."id"`,
        [latest, new Date(latest.getTime() - DAY_MS)],
      )) as Array<{ id: number; layers: string }>;
      for (const { id, layers } of rows) {
        await this.messaging.sendSystem(id, notice.text(layers), `noobzone-${notice.key}:${id}`);
        sent += 1;
      }
    }
    return `${sent} Noobzone-Hinweise`;
  }
}
