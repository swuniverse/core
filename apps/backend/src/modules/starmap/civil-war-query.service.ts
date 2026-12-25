import { Injectable, NotFoundException } from '@nestjs/common';
import type { CivilWarFrontDto } from '@swuniverse/shared';
import { DataSource } from 'typeorm';
import { controlStatus } from './civil-war-control.service';

type FrontRow = Omit<CivilWarFrontDto, 'status' | 'lastChange'> & {
  changed: Date | null;
  delta: number | null;
};

@Injectable()
export class CivilWarQueryService {
  constructor(private readonly db: DataSource) {}

  // System discovery includes the home system even without an exploration_states
  // row. Terrain, FULL field scans and layer completion alone do not grant entry.
  async visible(
    userId: number,
    layerId: number,
    systemId?: number,
  ): Promise<CivilWarFrontDto[]> {
    const rows: FrontRow[] = await this.db.query(
      `
      SELECT s.id AS "systemId", s.name, s.cx, s.cy, f.score, last.changed, last.delta
      FROM civil_war_front f
      JOIN civil_war_eligible e USING (system_id)
      JOIN star_systems s ON s.id=f.system_id
      JOIN layers l ON l.id=s."layerId" AND NOT l."isHidden"
      JOIN layer_knowledge k ON k."layerId"=l.id AND k."userId"=$1
      JOIN system_explorations x ON x."starSystemId"=s.id AND x."userId"=$1
      LEFT JOIN LATERAL (
        SELECT completed_at AS changed, after_score-before_score AS delta
        FROM civil_war_contribution WHERE system_id=s.id ORDER BY id DESC LIMIT 1
      ) last ON true
      WHERE l.id=$2 AND ($3::integer IS NULL OR s.id=$3)
      ORDER BY s.id
    `,
      [userId, layerId, systemId ?? null],
    );
    return rows.map(({ changed, delta, ...target }) => ({
      ...target,
      status: controlStatus(target.score),
      lastChange:
        changed && delta !== null ? { at: changed.toISOString(), delta } : null,
    }));
  }

  async detail(
    userId: number,
    layerId: number,
    systemId: number,
  ): Promise<CivilWarFrontDto> {
    if (systemId < 1 || systemId > 2147483647)
      throw new NotFoundException('System not found');
    const [target] = await this.visible(userId, layerId, systemId);
    if (!target) throw new NotFoundException('System not found');
    return target;
  }
}
