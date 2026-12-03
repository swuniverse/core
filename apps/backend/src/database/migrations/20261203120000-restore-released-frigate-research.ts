import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Frigate research was released in game data on 2026-12-02, but every backend start
 * still retired it (deleting the completed rows). Restores research completed since
 * then from its completion message. Credited refund points stay with the players.
 */
const RELEASED = [
  { faction: 'GALACTIC_EMPIRE', name: 'Fregattenwerft', techId: 275203, effort: 10, commodityId: 1701 },
  { faction: 'REBEL_ALLIANCE', name: 'Fregattenwerft', techId: 275201, effort: 10, commodityId: 1701 },
  { faction: 'REBEL_ALLIANCE', name: 'CR90 Fregatte', techId: 432201, effort: 30, commodityId: 1702 },
  { faction: 'REBEL_ALLIANCE', name: 'Nebulon-B Fregatte', techId: 451101, effort: 60, commodityId: 1703 },
];

export class RestoreReleasedFrigateResearch1796299200000 implements MigrationInterface {
  name = 'RestoreReleasedFrigateResearch1796299200000';

  async up(runner: QueryRunner): Promise<void> {
    for (const tech of RELEASED) {
      await runner.query(
        `
        INSERT INTO "research"
          ("userId", "techId", "status", "progress", "spentPoints", "remainingPoints",
           "sourceCommodityId", "completedAt")
        SELECT u.id, $1, 'COMPLETED', $2, $2, 0, $3, MAX(m."createdAt")
          FROM "messages" m
          JOIN "users" u ON u.id = m."recipientId"
         WHERE m."isSystem" = true
           AND m."deliveryKey" LIKE 'research-completed:%'
           AND m."body" = $4
           AND m."createdAt" >= '2026-12-02 20:11:00'
           AND u."faction" = $5
           AND NOT EXISTS (
             SELECT 1 FROM "research" r WHERE r."userId" = u.id AND r."techId" = $1)
         GROUP BY u.id
      `,
        [tech.techId, tech.effort, tech.commodityId, `Forschung '${tech.name}' wurde abgeschlossen`, tech.faction],
      );
    }
  }

  async down(): Promise<void> {
    // Restored research is player progress.
  }
}
