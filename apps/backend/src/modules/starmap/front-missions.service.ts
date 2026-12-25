import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { FrontMissionKind, FrontMissionTarget } from '@swuniverse/shared';
import { DataSource, type EntityManager } from 'typeorm';
import {
  CivilWarControlService,
  controlStatus,
} from './civil-war-control.service';

const DOONIUM = 800000276;
const LOAD = 10;
const TODAY =
  "((clock_timestamp() AT TIME ZONE 'Europe/Berlin')-interval '3 hours')::date";
const knownTargets = ` FROM civil_war_front f JOIN civil_war_eligible e USING(system_id)
 JOIN star_systems s ON s.id=f.system_id JOIN layers l ON l.id=s."layerId" AND NOT l."isHidden"
 JOIN layer_knowledge k ON k."layerId"=l.id AND k."userId"=$1
 JOIN system_explorations x ON x."starSystemId"=s.id AND x."userId"=$1
 JOIN users u ON u.id=$1 AND u."factionId" IN (1,2)`;
const ships = `
 SELECT s.id,s.name,
 COALESCE(s."runtimeSystems"#>>'{LONG_RANGE_SENSORS,active}'='true'
 AND (s."runtimeSystems"#>>'{LONG_RANGE_SENSORS,integrity}')::numeric>0
 AND EXISTS (SELECT FROM spacecraft_modules sm WHERE sm."spacecraftId"=s.id
   AND upper(sm.category)='SENSORS' AND sm.integrity>0),false) sensors,
 COALESCE(c.amount,0) "supplyStock"
 FROM spacecraft s JOIN space_locations l ON l.id=s."locationId"
 LEFT JOIN galaxy_fields g ON g.id=l."galaxyFieldId"
 LEFT JOIN system_fields sf ON sf.id=l."systemFieldId"
 LEFT JOIN cargo_items c ON c."spacecraftId"=s.id AND c."commodityId"=${DOONIUM}
 WHERE s."userId"=$1 AND s.kind='SHIP' AND s.status='IDLE'
 AND NOT s.disabled AND NOT s."rpgHidden" AND s."privateToUserId" IS NULL
 AND s."carriedById" IS NULL AND s."dockedAtId" IS NULL
 AND (g."starSystemId"=$2 OR sf."starSystemId"=$2)
 AND s."crewRequired"<=(SELECT count(*) FROM crew_assignments WHERE "spacecraftId"=s.id)`;

@Injectable()
export class FrontMissionsService {
  constructor(
    private readonly db: DataSource,
    private readonly control: CivilWarControlService,
  ) {}

  async access(user: number) {
    const deliveryKey = 'front-unlocked:' + user;
    const [result] = await this.db.query(
      `SELECT EXISTS (SELECT 1 ${knownTargets}) AS unlocked,
       EXISTS (SELECT 1 FROM messages WHERE "deliveryKey"=$2) AS notified`,
      [user, deliveryKey],
    );
    return {
      unlocked: result.unlocked,
      notify: result.unlocked && !result.notified ? deliveryKey : null,
    };
  }

  private async targets(
    m: EntityManager,
    user: number,
    system: number | null = null,
  ): Promise<FrontMissionTarget[]> {
    return m.query(
      `WITH d AS MATERIALIZED (SELECT ${TODAY} AS day)
 SELECT s.id "systemId",s.name,s.cx,s.cy,s."layerId",f.score,u."factionId" faction,
 to_char(d.day,'YYYY-MM-DD') AS day,${LOAD} "supplyAmount",
 (SELECT name FROM commodity_defs WHERE id=${DOONIUM}) "supplyName",
 (SELECT COALESCE(sum(abs(after_score-before_score)),0)::int FROM civil_war_contribution
 WHERE account_id=u.id AND game_day=d.day) used,
 (SELECT COALESCE(sum(abs(after_score-before_score)),0)::int FROM civil_war_contribution
 WHERE faction=u."factionId" AND system_id=s.id AND game_day=d.day) "factionUsed",
 COALESCE((SELECT json_agg(json_build_object('id',o.id,'kind',o.kind,'before',c.before_score,'after',c.after_score) ORDER BY o.accepted_at)
 FROM civil_war_mission o LEFT JOIN civil_war_contribution c ON c.execution_id=o.id
 WHERE o.account_id=u.id AND o.system_id=s.id AND o.game_day=d.day AND o.cancelled_at IS NULL AND o.faction=u."factionId"),'[]') orders
 ${knownTargets} CROSS JOIN d
 WHERE ($2::integer IS NULL OR s.id=$2) ORDER BY s.name`,
      [user, system],
    );
  }

  async overview(user: number) {
    const targets = await this.targets(this.db.manager, user);
    return targets.map(
      ({ systemId, name, cx, cy, layerId, score, orders }) => ({
        systemId,
        name,
        cx,
        cy,
        layerId,
        score,
        status: controlStatus(score),
        orders: orders.map(({ kind, after }) => ({
          kind,
          done: after !== null,
        })),
      }),
    );
  }

  reports() {
    return this.db
      .query(`SELECT after_status AS status, date_trunc('minute',completed_at) AS at
      FROM civil_war_contribution WHERE before_status <> after_status
      ORDER BY completed_at DESC,id DESC LIMIT 5`);
  }

  async board(user: number) {
    const targets = await this.targets(this.db.manager, user);
    for (const t of targets)
      t.ships = await this.db.query(ships + ' ORDER BY s.id', [
        user,
        t.systemId,
      ]);
    return targets;
  }

  async accept(user: number, system: number, kind: FrontMissionKind) {
    if (system < 1 || system > 2147483647 || !['SCAN', 'SUPPLY'].includes(kind))
      throw new BadRequestException('Unbekannter Einsatz');
    return this.db.transaction(async (m) => {
      await m.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [user]);
      const [t] = await this.targets(m, user, system);
      if (!t) throw new NotFoundException('Ziel nicht verfügbar');
      if (kind === 'SUPPLY' && !t.supplyName)
        throw new ConflictException('Versorgung derzeit nicht verfügbar');
      const points = kind === 'SCAN' ? 2 : 3;
      if (
        t.used + points > 5 ||
        t.factionUsed + points > 15 ||
        Math.abs(t.score + (t.faction === 1 ? points : -points)) > 100
      )
        throw new ConflictException(
          'Kein Platz im Tagesbudget oder an der Kontrollgrenze',
        );
      const [order] = await m.query(
        `INSERT INTO civil_war_mission(account_id,system_id,faction,game_day,kind)
 VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id`,
        [user, system, t.faction, t.day, kind],
      );
      if (!order) throw new ConflictException('Einsatz bereits angenommen');
      return order;
    });
  }

  async settle(user: number, id: string, shipId: number | null) {
    return this.db.transaction(async (m) => {
      await m.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [user]);
      const [o] = await m.query(
        `SELECT system_id,kind,faction,to_char(game_day,'YYYY-MM-DD') AS day
 FROM civil_war_mission o WHERE id=$1 AND account_id=$2 AND cancelled_at IS NULL
 AND game_day=${TODAY} AND NOT EXISTS(SELECT FROM civil_war_contribution WHERE execution_id=o.id)
 FOR UPDATE`,
        [id, user],
      );
      if (!o) throw new NotFoundException('Kein offener Einsatz');
      if (shipId === null) {
        await m.query(
          'UPDATE civil_war_mission SET cancelled_at=clock_timestamp() WHERE id=$1',
          [id],
        );
        return { cancelled: true };
      }
      const [target] = await this.targets(m, user, o.system_id);
      if (!target || target.faction !== o.faction || target.day !== o.day)
        throw new ConflictException('Ziel nicht verfügbar');
      if (shipId < 1 || shipId > 2147483647)
        throw new BadRequestException('Ungültiges Schiff');
      const [ship] = await m.query(ships + ' AND s.id=$3 FOR UPDATE OF s', [
        user,
        o.system_id,
        shipId,
      ]);
      if (!ship)
        throw new ConflictException(
          'Kein einsatzbereites eigenes Schiff am Ziel',
        );
      if (o.kind === 'SCAN' && !ship.sensors)
        throw new ConflictException(
          'Aktive, intakte Langstreckensensoren erforderlich',
        );
      if (o.kind === 'SUPPLY') {
        if (!target.supplyName)
          throw new ConflictException('Versorgung derzeit nicht verfügbar');
        const [stock] = await m.query(
          'SELECT amount FROM cargo_items WHERE "spacecraftId"=$1 AND "commodityId"=$2 FOR UPDATE',
          [shipId, DOONIUM],
        );
        if (!stock || stock.amount < LOAD)
          throw new ConflictException(
            'Nicht genügend ' + target.supplyName + ' an Bord',
          );
        await m.query(
          stock.amount === LOAD
            ? 'DELETE FROM cargo_items WHERE "spacecraftId"=$1 AND "commodityId"=$2'
            : 'UPDATE cargo_items SET amount=amount-$3 WHERE "spacecraftId"=$1 AND "commodityId"=$2',
          stock.amount === LOAD ? [shipId, DOONIUM] : [shipId, DOONIUM, LOAD],
        );
      }
      const receipt = await this.control.credit(m, {
        executionId: id,
        accountId: user,
        systemId: o.system_id,
        kind: o.kind,
      });
      const [valid] = await m.query(
        `SELECT 1 FROM civil_war_contribution WHERE execution_id=$1 AND game_day=$2 AND game_day=${TODAY}`,
        [id, o.day],
      );
      if (!valid) throw new ConflictException('Einsatz abgelaufen');
      return receipt;
    });
  }
}
