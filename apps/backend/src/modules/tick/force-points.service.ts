import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

/** Jedi-Tempel (Allianz) und Sith-Tempel (Imperium), inklusive der unsichtbaren Varianten. */
export const TEMPLE_BUILDING_IDS = [800300365, 800300366, 800300367, 800300368];

/** Machtpunkte pro aktivem Tempel und Tick. */
export const FORCE_POINTS_PER_TEMPLE = 1;

/** Höchstens so viele Tempel zählen pro Account (Bau-Limit `blimit`). */
export const TEMPLE_ACCOUNT_LIMIT = 2;

/**
 * Die Macht: jeder fertige, aktive Tempel auf einer nicht aufgegebenen Kolonie
 * bringt seinem Besitzer pro Haupttick einen Machtpunkt. Die Punkte werden
 * vorerst nur gesammelt und im Spielerprofil angezeigt.
 */
@Injectable()
export class ForcePointsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** Schreibt allen Tempel-Besitzern ihre Machtpunkte gut; Urlauber gehen leer aus. */
  async awardTick(excludedUserIds: number[] = []): Promise<void> {
    await this.dataSource.query(
      `UPDATE "users" AS u
          SET "forcePoints" = u."forcePoints" + t."temples" * $3
         FROM (
           SELECT c."userId", LEAST(COUNT(*), $2)::int AS "temples"
             FROM "colony_fields" f
             JOIN "colonies" c ON c."id" = f."colonyId"
            WHERE f."buildingId" = ANY($1::int[])
              AND f."isActive" = true
              AND f."isBuilding" = false
              AND c."isAbandoned" = false
              AND c."userId" IS NOT NULL
            GROUP BY c."userId"
         ) AS t
        WHERE u."id" = t."userId"
          AND NOT (u."id" = ANY($4::int[]))`,
      [
        TEMPLE_BUILDING_IDS,
        TEMPLE_ACCOUNT_LIMIT,
        FORCE_POINTS_PER_TEMPLE,
        excludedUserIds,
      ],
    );
  }
}
