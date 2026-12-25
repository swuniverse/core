import { ConflictException, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

export function controlStatus(score: number) {
  if (score <= -61) return 'EMPIRE';
  if (score <= -21) return 'EMPIRE_INFLUENCE';
  if (score <= 20) return 'CONTESTED';
  if (score <= 60) return 'REBEL_INFLUENCE';
  return 'REBEL';
}

// Internal only. The mission service verifies ownership, location, knowledge,
// cargo and expiry before calling this within its settlement transaction.
interface ConfirmedMission {
  executionId: string;
  accountId: number;
  systemId: number;
  kind: 'SCAN' | 'SUPPLY';
}

@Injectable()
export class CivilWarControlService {
  async initialize(manager: EntityManager) {
    await manager.query(
      'INSERT INTO civil_war_front(system_id) SELECT system_id FROM civil_war_eligible ON CONFLICT DO NOTHING',
    );
  }

  async credit(manager: EntityManager, mission: ConfirmedMission) {
    if (!manager.queryRunner?.isTransactionActive)
      throw new Error('Einsatzabschluss benötigt eine Transaktion');
    const { executionId, accountId, systemId, kind } = mission;
    if (kind !== 'SCAN' && kind !== 'SUPPLY')
      throw new ConflictException('Unbekannter Einsatz');
    // Serialize the global account budget first, then the faction budget at this target.
    const [user] = await manager.query(
      'SELECT "factionId" FROM users WHERE id=$1 FOR UPDATE',
      [accountId],
    );
    const faction = user?.factionId;
    if (faction !== 1 && faction !== 2)
      throw new ConflictException('Keine Kriegsfraktion');
    const [front] = await manager.query(
      `SELECT f.score FROM civil_war_front f JOIN civil_war_eligible e USING(system_id)
      WHERE system_id=$1 FOR UPDATE OF f`,
      [systemId],
    );
    if (!front) throw new ConflictException('Kein gültiges Frontziel');
    const points = kind === 'SCAN' ? 2 : 3;
    const before: number = front.score;
    const after = before + (faction === 1 ? points : -points);
    if (Math.abs(after) > 100)
      throw new ConflictException('Kontrollgrenze erreicht');
    const [entry] = await manager.query(
      `
      WITH today AS (SELECT ((clock_timestamp() AT TIME ZONE 'Europe/Berlin')-interval '3 hours')::date AS day)
      INSERT INTO civil_war_contribution
        (execution_id,account_id,system_id,mission,faction,game_day,before_score,after_score,before_status,after_status)
      SELECT $1,$2,$3,$4,$5,day,$6,$7,$8,$9 FROM today
      WHERE (SELECT COALESCE(sum(abs(after_score-before_score)),0) FROM civil_war_contribution
        WHERE account_id=$2 AND game_day=day)+$10 <= 5
      AND (SELECT COALESCE(sum(abs(after_score-before_score)),0) FROM civil_war_contribution
        WHERE system_id=$3 AND faction=$5 AND game_day=day)+$10 <= 15
      ON CONFLICT DO NOTHING RETURNING id`,
      [
        executionId,
        accountId,
        systemId,
        kind,
        faction,
        before,
        after,
        controlStatus(before),
        controlStatus(after),
        points,
      ],
    );
    if (!entry)
      throw new ConflictException(
        'Einsatz bereits gewertet oder Tageslimit erreicht',
      );
    await manager.query(
      'UPDATE civil_war_front SET score=$1 WHERE system_id=$2',
      [after, systemId],
    );
    return {
      before,
      after,
      delta: after - before,
      beforeStatus: controlStatus(before),
      afterStatus: controlStatus(after),
    };
  }
}
