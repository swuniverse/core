import { Injectable } from '@nestjs/common';
import { VACATION_DELAY_MS } from '@swuniverse/shared';
import { EntityManager, IsNull } from 'typeorm';
import { MessageFolder } from '../messaging/message-folder';
import { ESCAPE_POD_CATEGORY } from '../spacecraft/escape-pod-category';
import { SpacecraftKind } from '../spacecraft/entities/spacecraft.entity';
import { GameRoundStats } from './entities/game-round-stats.entity';
import { GameRound } from './entities/game-round.entity';

const DAY_MS = 24 * 3_600_000;
const INACTIVE_AFTER_MS = 14 * DAY_MS;

/** STU `TickManager`: jeder erfolgreiche Haupttick beendet die laufende Runde und startet die nächste. */
@Injectable()
export class GameRoundService {
  /** Muss in einer Transaktion laufen; überlappende Ticks wechseln durch die Tabellensperre nacheinander. */
  async startNextRound(manager: EntityManager, now = new Date()): Promise<void> {
    await manager.query(`LOCK TABLE game_rounds IN SHARE ROW EXCLUSIVE MODE`);
    const current = await manager.findOneBy(GameRound, { endedAt: IsNull() });
    if (!current) throw new Error('Keine laufende Spielrunde vorhanden');

    const next = { number: current.number + 1, startedAt: now, endedAt: null };
    await manager.update(GameRound, { number: current.number }, { endedAt: now });
    await manager.insert(GameRound, next);
    await manager.insert(GameRoundStats, {
      roundNumber: next.number,
      ...(await this.collectStats(manager, current.startedAt, now)),
    });
  }

  private async collectStats(
    manager: EntityManager,
    previousRoundStart: Date,
    now: Date,
  ): Promise<Omit<GameRoundStats, 'roundNumber' | 'round'>> {
    const dayAgo = new Date(now.getTime() - DAY_MS);
    const [users] = await manager.query(
      `SELECT
         COUNT(*)::int AS "userCount",
         COUNT(*) FILTER (WHERE "lastActiveAt" > $1)::int AS "logins24h",
         COUNT(*) FILTER (WHERE "lastActiveAt" < $2)::int AS "inactiveCount",
         COUNT(*) FILTER (WHERE "vacationMode" AND "vacationStartedAt" < $3)::int AS "vacationCount"
       FROM users
       WHERE NOT "isNpc"`,
      [
        dayAgo,
        new Date(now.getTime() - INACTIVE_AFTER_MS),
        new Date(now.getTime() - VACATION_DELAY_MS),
      ],
    );
    // Wie STU zählt „bemannt“ auch Stationen und misst an der Grundbesatzung der Klasse.
    const [ships] = await manager.query(
      `SELECT
         COUNT(*) FILTER (WHERE s.kind = $2)::int AS "shipCount",
         COUNT(*) FILTER (WHERE c."crewMin" <= (
           SELECT COUNT(*) FROM crew_assignments ca WHERE ca."spacecraftId" = s.id
         ))::int AS "shipCountManned",
         COUNT(*) FILTER (WHERE s.kind = $2 AND u."isNpc")::int AS "shipCountNpc"
       FROM spacecraft s
       JOIN ship_class_defs c ON c.id = s."shipClassId"
       JOIN users u ON u.id = s."userId"
       WHERE c.category <> $1`,
      [ESCAPE_POD_CATEGORY, SpacecraftKind.SHIP],
    );
    // Jeder Flug hinterlässt zwei Signaturen (Abflug und Ankunft).
    const [signatures] = await manager.query(
      `SELECT
         (COUNT(*) / 2)::int AS "flightSignatures24h",
         (COUNT(*) FILTER (WHERE l."systemFieldId" IS NOT NULL) / 2)::int AS "flightSignaturesSystem24h"
       FROM flight_signatures f
       LEFT JOIN space_locations l ON l.id = f."locationId"
       WHERE f."createdAt" > $1`,
      [dayAgo],
    );
    // "createdAt" der Nachrichten entsteht aus now() der Sitzung; der Cast vergleicht in derselben Zeitzone.
    const [posts] = await manager.query(
      `SELECT
         (SELECT COUNT(*) FROM holonet_posts WHERE "deletedAt" IS NULL)::int AS "holonetPostCount",
         (SELECT COUNT(*) FROM messages
          WHERE "createdAt" > $1::timestamptz AND folder <> $2)::int AS "newMessageCount"`,
      [previousRoundStart, MessageFolder.OUTBOX],
    );
    return { ...users, ...ships, ...signatures, ...posts };
  }
}
