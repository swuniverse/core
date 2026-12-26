import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  FrontMissionKind,
  FrontMissionResult,
  FrontMissionSighting,
  FrontMissionTarget,
} from '@swuniverse/shared';
import { DataSource, type EntityManager } from 'typeorm';
import type { PrestigeService } from '../prestige/prestige.service';
import {
  CivilWarControlService,
  FACTION_LIMIT,
  FRONT_MISSION_POINTS,
  PERSONAL_LIMIT,
  PRESTIGE_PER_POINT,
  controlStatus,
} from './civil-war-control.service';
import { SUPPLY_GOODS, supplyOf } from './front-supply';

const MISSIONS = (Object.keys(FRONT_MISSION_POINTS) as FrontMissionKind[]).map((kind) => ({
  kind,
  points: FRONT_MISSION_POINTS[kind],
  prestige: FRONT_MISSION_POINTS[kind] * PRESTIGE_PER_POINT,
}));
const TODAY =
  "((clock_timestamp() AT TIME ZONE 'Europe/Berlin')-interval '3 hours')::date";
const knownTargets = ` FROM civil_war_front f JOIN civil_war_eligible e USING(system_id)
 JOIN star_systems s ON s.id=f.system_id JOIN layers l ON l.id=s."layerId" AND NOT l."isHidden"
 JOIN layer_knowledge k ON k."layerId"=l.id AND k."userId"=$1
 JOIN system_explorations x ON x."starSystemId"=s.id AND x."userId"=$1
 JOIN users u ON u.id=$1 AND u."factionId" IN (1,2)`;
/** Fields of the system a mission may point to: the long range sensors can see them, and the player had no mission there today. Fields that are new to the player come first. */
const FREE_FIELD = `
 SELECT l.id FROM system_fields f JOIN space_locations l ON l."systemFieldId"=f.id
 JOIN galaxy_field_types ft ON ft.id=f."fieldTypeId"
 WHERE f."starSystemId"=$1 AND f."isPassable"
 AND concat(f.effects,ft.effects) !~ 'LSS_BLOCKADE|LSS_MALFUNCTION'
 AND NOT EXISTS (SELECT FROM colonies c WHERE f."celestialObjectId" IS NOT NULL AND c."celestialObjectId"=f."celestialObjectId")
 AND NOT EXISTS (SELECT FROM celestial_objects o WHERE o."systemId"=f."starSystemId" AND o."posX"=f.sx AND o."posY"=f.sy AND o."classId" IN (9001,9002))
 AND NOT EXISTS (SELECT FROM trade_posts p WHERE p."locationId"=l.id)
 AND NOT EXISTS (SELECT FROM spacecraft s WHERE s."locationId"=l.id AND s.kind='STATION')
 AND NOT EXISTS (SELECT FROM civil_war_mission m WHERE m.target_location_id=l.id AND m.account_id=$2 AND m.game_day=${TODAY})
 ORDER BY EXISTS (SELECT FROM civil_war_mission m WHERE m.target_location_id=l.id AND m.account_id=$2),random() LIMIT 1`;
const isDone = 'EXISTS (SELECT FROM civil_war_contribution WHERE execution_id=o.id)';
const isLost = `(o.target_location_id IS NULL OR (o.kind<>'SCAN' AND o.target_ship_id IS NULL))`;
const isOpen = `o.cancelled_at IS NULL AND o.game_day=${TODAY} AND NOT ${isDone}`;
const RESULT = `
 SELECT c.execution_id id,c.completed_at at,c.system_id "systemId",s.name "systemName",c.mission kind,
 c.target_name "targetName",c.faction,c.before_score before,c.after_score after,c.prestige,c.takeover_bonus "takeoverBonus"
 FROM civil_war_contribution c JOIN star_systems s ON s.id=c.system_id`;

/** Creates and removes the ships only the player on the mission can see. */
export abstract class FrontMissionShips {
  abstract spawn(
    m: EntityManager,
    target: { user: number; faction: 1 | 2; kind: 'IDENTIFY' | 'SUPPLY'; locationId: number },
  ): Promise<{ id: number; targetName: string }>;
  abstract remove(shipId: number, user: number): Promise<void>;
}

interface OpenMission {
  id: string;
  system: number;
  kind: FrontMissionKind;
  faction: number;
  day: string;
  shipId: number | null;
  targetName: string | null;
  progress: number;
}

@Injectable()
export class FrontMissionsService {
  constructor(
    private readonly db: DataSource,
    private readonly control: CivilWarControlService,
    private readonly ships: FrontMissionShips,
    private readonly prestige: Pick<PrestigeService, 'change'>,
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
    const rows: Array<Omit<FrontMissionTarget, 'supply'> & { goods: Record<string, string> | null }> = await m.query(
      `WITH d AS MATERIALIZED (SELECT ${TODAY} AS day)
 SELECT s.id "systemId",s.name,s.cx,s.cy,s."layerId",f.score,u."factionId" faction,
 to_char(d.day,'YYYY-MM-DD') AS day,
 (SELECT json_object_agg(id,name) FROM commodity_defs WHERE id=ANY($3)) goods,
 (SELECT COALESCE(sum(abs(after_score-before_score)),0)::int FROM civil_war_contribution
 WHERE account_id=u.id AND game_day=d.day) used,
 (SELECT COALESCE(sum(abs(after_score-before_score)),0)::int FROM civil_war_contribution
 WHERE faction=u."factionId" AND system_id=s.id AND game_day=d.day) "factionUsed",
 COALESCE((SELECT json_agg(json_build_object('id',o.id,'kind',o.kind,'before',c.before_score,'after',c.after_score,
  'prestige',c.prestige,'progress',o.progress,
  'supply',CASE WHEN o.kind='SUPPLY' THEN json_build_object('commodityId',o.supply_commodity_id,
   'name',(SELECT name FROM commodity_defs WHERE id=o.supply_commodity_id),'amount',o.supply_amount) END,
  'targetName',CASE WHEN o.kind<>'IDENTIFY' OR c.id IS NOT NULL THEN o.target_name END,
  'lost',c.id IS NULL AND ${isLost}) ORDER BY o.accepted_at)
 FROM civil_war_mission o LEFT JOIN civil_war_contribution c ON c.execution_id=o.id
 WHERE o.account_id=u.id AND o.system_id=s.id AND o.game_day=d.day AND o.cancelled_at IS NULL AND o.faction=u."factionId"),'[]') orders
 ${knownTargets} CROSS JOIN d
 WHERE ($2::integer IS NULL OR s.id=$2) ORDER BY s.name`,
      [user, system, SUPPLY_GOODS.map((good) => good.commodityId)],
    );
    return rows.map(({ goods, ...t }) => {
      const need = supplyOf(t.day, t.systemId);
      const name = goods?.[need.commodityId];
      return { ...t, supply: name ? { ...need, name } : null };
    });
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
    return targets.map((t) => ({ ...t, missions: MISSIONS }));
  }

  /** The player's completed missions, newest first. */
  history(user: number): Promise<FrontMissionResult[]> {
    return this.db.query(
      `${RESULT} WHERE c.account_id=$1 ORDER BY c.completed_at DESC,c.id DESC LIMIT 20`,
      [user],
    );
  }

  async accept(user: number, system: number, kind: FrontMissionKind) {
    const points = Object.hasOwn(FRONT_MISSION_POINTS, kind) && FRONT_MISSION_POINTS[kind];
    if (system < 1 || system > 2147483647 || !points)
      throw new BadRequestException('Unbekannter Einsatz');
    return this.db.transaction(async (m) => {
      await m.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [user]);
      const [t] = await this.targets(m, user, system);
      if (!t) throw new NotFoundException('Ziel nicht verfügbar');
      const existing = t.orders.find((o) => o.kind === kind);
      if (existing)
        throw new ConflictException(
          existing.lost
            ? 'Das Ziel ist verloren. Morgen gibt es einen neuen Auftrag.'
            : 'Einsatz bereits angenommen',
        );
      if (kind === 'SUPPLY' && !t.supply)
        throw new ConflictException('Versorgung derzeit nicht verfügbar');
      const reserved = await m.query(
        `SELECT o.kind FROM civil_war_mission o WHERE o.account_id=$1 AND ${isOpen} AND NOT ${isLost}`,
        [user],
      );
      const planned = reserved.reduce(
        (sum: number, o: { kind: FrontMissionKind }) => sum + FRONT_MISSION_POINTS[o.kind],
        t.used,
      );
      if (planned + points > PERSONAL_LIMIT)
        throw new ConflictException(
          `Mit deinen angenommenen Aufträgen wärst du über ${PERSONAL_LIMIT} Punkten am Tag`,
        );
      this.assertRoom(t, points);
      const [field] = await m.query(FREE_FIELD, [system, user]);
      if (!field) throw new ConflictException('Im System ist kein Platz für ein Ziel');
      const ship =
        kind === 'SCAN'
          ? null
          : await this.ships.spawn(m, { user, faction: t.faction, kind, locationId: field.id });
      const [order] = await m.query(
        `INSERT INTO civil_war_mission(account_id,system_id,faction,game_day,kind,target_location_id,target_ship_id,target_name,supply_commodity_id,supply_amount)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [
          user,
          system,
          t.faction,
          t.day,
          kind,
          field.id,
          ship?.id ?? null,
          ship?.targetName ?? null,
          kind === 'SUPPLY' ? t.supply?.commodityId : null,
          kind === 'SUPPLY' ? t.supply?.amount : null,
        ],
      );
      // No position: the player has to search for the target.
      return { id: order.id as string };
    });
  }

  /** Positions of the player's open targets in a system. Only for the sensors, which pass on what is in sight. */
  sightings(user: number, system: number): Promise<FrontMissionSighting[]> {
    return this.db.query(
      `SELECT o.id,o.kind,f.sx x,f.sy y,d.key "shipClassKey"
 FROM civil_war_mission o JOIN users u ON u.id=o.account_id AND u."factionId"=o.faction
 JOIN space_locations l ON l.id=o.target_location_id JOIN system_fields f ON f.id=l."systemFieldId"
 LEFT JOIN spacecraft s ON s.id=o.target_ship_id LEFT JOIN ship_class_defs d ON d.id=s."shipClassId"
 WHERE o.account_id=$1 AND o.system_id=$2 AND ${isOpen} AND NOT ${isLost}`,
      [user, system],
    );
  }

  async cancel(user: number, id: string) {
    const shipId = await this.db.transaction(async (m) => {
      const o = await this.lockOpen(m, user, 'o.id=$2', id);
      if (!o) throw new NotFoundException('Kein offener Einsatz');
      // A lost target stays on the board, otherwise its wreck could be farmed by accepting again.
      const [lost] = await m.query(`SELECT 1 FROM civil_war_mission o WHERE id=$1 AND ${isLost}`, [id]);
      if (lost) throw new ConflictException('Das Ziel ist verloren. Der Auftrag verfällt um 03:00 Uhr.');
      await m.query('UPDATE civil_war_mission SET cancelled_at=clock_timestamp() WHERE id=$1', [id]);
      return o.shipId;
    });
    if (shipId !== null) await this.ships.remove(shipId, user);
    return { cancelled: true };
  }

  /** The player scanned a field or a ship: completes the mission that asks for it, if there is one. */
  async scanned(user: number, target: { locationId: number } | { shipId: number }) {
    const [where, id] =
      'shipId' in target
        ? [`o.kind='IDENTIFY' AND o.target_ship_id=$2`, target.shipId]
        : [`o.kind='SCAN' AND o.target_location_id=$2`, target.locationId];
    const [hit] = await this.db.query(
      `SELECT 1 FROM civil_war_mission o WHERE o.account_id=$1 AND ${where} AND ${isOpen}`,
      [user, id],
    );
    if (!hit) return null;
    const done = await this.db.transaction(async (m) => {
      const o = await this.lockOpen(m, user, where, id);
      return o && { result: await this.complete(m, user, o), shipId: o.shipId };
    });
    if (done && done.shipId !== null) await this.ships.remove(done.shipId, user);
    return done?.result ?? null;
  }

  /**
   * Goods for a mission ship, within the transfer transaction. Throwing leaves the goods aboard.
   * `null`: the ship belongs to no front mission.
   */
  async deliver(m: EntityManager, user: number, shipId: number, commodityId: number, amount: number) {
    const [known] = await m.query(
      'SELECT kind FROM civil_war_mission WHERE account_id=$1 AND target_ship_id=$2',
      [user, shipId],
    );
    if (!known) return null;
    const o = await this.lockOpen(m, user, `o.kind='SUPPLY' AND o.target_ship_id=$2`, shipId);
    if (!o) throw new ConflictException('Dieses Schiff nimmt keine Lieferung an');
    const t = await this.targetOf(m, user, o);
    const supply = t.orders.find((order) => order.id === o.id)?.supply;
    if (!supply) throw new ConflictException('Versorgung derzeit nicht verfügbar');
    if (commodityId !== supply.commodityId)
      throw new BadRequestException(`Dieses Schiff nimmt nur ${supply.name} an`);
    if (o.progress + amount > supply.amount)
      throw new BadRequestException(`Es fehlen nur noch ${supply.amount - o.progress} ${supply.name}`);
    // Checked for part loads as well, so that no goods go into a mission that cannot count.
    this.assertRoom(t, FRONT_MISSION_POINTS.SUPPLY);
    await m.query('UPDATE civil_war_mission SET progress=progress+$2 WHERE id=$1', [o.id, amount]);
    return { result: o.progress + amount === supply.amount ? await this.complete(m, user, o) : null };
  }

  removeShip(shipId: number, user: number) {
    return this.ships.remove(shipId, user);
  }

  /** Ships of missions that are over (expired, cancelled or completed but not yet cleaned up). */
  async removeLeftovers() {
    const rows: Array<{ shipId: number; user: number }> = await this.db.query(
      `SELECT o.target_ship_id "shipId",o.account_id "user" FROM civil_war_mission o
 WHERE o.target_ship_id IS NOT NULL AND NOT (${isOpen})`,
    );
    for (const { shipId, user } of rows) await this.ships.remove(shipId, user);
    return rows.length;
  }

  private assertRoom(t: FrontMissionTarget, points: number) {
    if (t.factionUsed + points > FACTION_LIMIT)
      throw new ConflictException('Tageslimit deiner Fraktion in diesem System erreicht');
    if (Math.abs(t.score + (t.faction === 1 ? points : -points)) > 100)
      throw new ConflictException('Kontrollgrenze erreicht');
  }

  private async lockOpen(m: EntityManager, user: number, where: string, param: string | number) {
    await m.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [user]);
    const [o]: OpenMission[] = await m.query(
      `SELECT o.id,o.system_id system,o.kind,o.faction,to_char(o.game_day,'YYYY-MM-DD') "day",
 o.target_ship_id "shipId",o.target_name "targetName",o.progress
 FROM civil_war_mission o WHERE o.account_id=$1 AND ${where} AND ${isOpen} FOR UPDATE`,
      [user, param],
    );
    return o ?? null;
  }

  private async targetOf(m: EntityManager, user: number, o: OpenMission) {
    const [t] = await this.targets(m, user, o.system);
    if (!t || t.faction !== o.faction || t.day !== o.day)
      throw new ConflictException('Ziel nicht verfügbar');
    return t;
  }

  private async complete(m: EntityManager, user: number, o: OpenMission): Promise<FrontMissionResult> {
    const t = await this.targetOf(m, user, o);
    const receipt = await this.control.credit(m, {
      executionId: o.id,
      accountId: user,
      systemId: o.system,
      kind: o.kind,
      targetName: o.targetName,
    });
    const [valid] = await m.query(
      `SELECT 1 FROM civil_war_contribution WHERE execution_id=$1 AND game_day=$2 AND game_day=${TODAY}`,
      [o.id, o.day],
    );
    if (!valid) throw new ConflictException('Einsatz abgelaufen');
    await this.prestige.change(
      user,
      receipt.prestige,
      `${receipt.prestige} Ansehen erhalten für einen Einsatz im Galaktischen Bürgerkrieg (${t.name})`,
      m,
    );
    return {
      id: o.id,
      at: receipt.at,
      systemId: o.system,
      systemName: t.name,
      kind: o.kind,
      targetName: o.targetName,
      faction: receipt.faction,
      before: receipt.before,
      after: receipt.after,
      prestige: receipt.prestige,
      takeoverBonus: receipt.takeoverBonus,
    };
  }
}
