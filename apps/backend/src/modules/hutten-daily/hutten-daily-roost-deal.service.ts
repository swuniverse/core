import { Injectable, OnModuleInit } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { WsEventType } from '@swuniverse/shared';
import { TradeDeal } from '../trade/entities/trade-deal.entity';
import { TradeDealService } from '../trade/trade-deal.service';
import { GameGateway } from '../websocket/game.gateway';
import { returnedRows } from './hutten-daily-cleanup';
import { HuttenDailyAssignment } from './entities/hutten-daily-assignment.entity';
import { HuttenDailyService } from './hutten-daily.service';
import { resolveReward } from './hutten-daily.logic';
import type { HuttenMissionDef } from './hutten-daily.pool';

/** Aurodium ("Credits") ist die Währung; der Roost-Deal zahlt die Belohnung in Aurodium aus. */
const CREDITS_COMMODITY_ID = 800000354;

/** Der private Deal am Roost (Ware gegen Credits) und die Erfüllung, wenn er angenommen wird. */
@Injectable()
export class HuttenDailyRoostDealService implements OnModuleInit {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly moduleRef: ModuleRef,
    private readonly deals: TradeDealService,
    private readonly gateway: GameGateway,
  ) {}

  onModuleInit(): void {
    this.deals.registerPrivateDealListener((userId, dealId) => this.onDealTaken(userId, dealId));
  }

  /** Legt das Angebot an (nur für den Spieler sichtbar, bis zum Ende der Frist) und liefert seine ID. */
  async open(
    assignment: HuttenDailyAssignment,
    mission: HuttenMissionDef,
    commodityId: number,
    wantAmount = 1,
    /** Auszahlung in Credits; Standard ist die Belohnung des Auftrags. */
    credits?: number,
  ): Promise<number> {
    const draw = await this.dataSource.query(`SELECT "expiresAt" FROM hutten_daily_draws WHERE id = $1`, [assignment.drawId]);
    const endsAt = new Date(draw[0].expiresAt as string);
    const now = new Date();
    const reward = resolveReward(mission, assignment.params.stages);
    const deal = await this.dataSource.manager.save(
      TradeDeal,
      this.dataSource.manager.create(TradeDeal, {
        auction: false,
        amount: 1,
        giveCommodityId: CREDITS_COMMODITY_ID,
        giveCommodityAmount: Math.max(1, credits ?? reward.credits),
        wantCommodityId: commodityId,
        wantCommodityAmount: Math.max(1, wantAmount),
        wantPrestige: null,
        factionId: null,
        forUserId: assignment.userId,
        startsAt: new Date(now.getTime() - 1000),
        endsAt: endsAt > now ? endsAt : new Date(now.getTime() + 3600_000),
        notifiedAt: now,
      }),
    );
    this.gateway.emitToUser(assignment.userId, WsEventType.HUTTEN_DAILY_UPDATED, {});
    return deal.id;
  }

  /** Das private Angebot wurde angenommen: der Auftrag, zu dem es gehört, ist erfüllt (bei zwei Deals nach dem letzten). */
  async onDealTaken(userId: number, dealId: number): Promise<void> {
    const repo = this.dataSource.getRepository(HuttenDailyAssignment);
    const rows: Array<{ id: number; distress: boolean }> = await repo.query(
      `SELECT id, params->'distress' IS NOT NULL AS distress FROM hutten_daily_assignments
       WHERE "userId" = $1 AND status = 'ACCEPTED'
         AND ((params->'debris'->>'dealId')::int = $2 OR (params->'courier'->>'dealId')::int = $2
              OR (params->'hunt'->>'dealId')::int = $2 OR (params->'escort'->>'dealId')::int = $2 OR (params->'sabotage'->>'dealId')::int = $2
              OR params->'distress'->'dealIds' @> to_jsonb($2::int))
       ORDER BY id DESC LIMIT 1`,
      [userId, dealId],
    );
    if (!rows[0]) return;
    if (rows[0].distress) {
      // Zwei Deals: erst wenn beide angenommen sind, ist der Auftrag erfüllt.
      const taken = returnedRows<{ taken: number; total: number }>(await repo.query(
        `UPDATE hutten_daily_assignments
         SET params = jsonb_set(params, '{distress,dealsTaken}', to_jsonb(COALESCE((params->'distress'->>'dealsTaken')::int, 0) + 1))
         WHERE id = $1
         RETURNING (params->'distress'->>'dealsTaken')::int AS taken, jsonb_array_length(params->'distress'->'dealIds') AS total`,
        [rows[0].id],
      ));
      const row = taken[0];
      if (!row || row.taken < row.total) return;
    }
    await this.moduleRef.get(HuttenDailyService, { strict: false }).completeAssignment(rows[0].id);
  }
}
