import { Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { GatedCron } from '../deployment/gated-schedule.decorator';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AlertReactionService, COMBAT_RELATIONS } from '../alert-reaction/alert-reaction.service';
import { Spacecraft } from '../spacecraft/entities/spacecraft.entity';
import type { MovementReactionContext } from '../spacecraft/movement-reaction.port';
import { HuttenDailyAssignment } from './entities/hutten-daily-assignment.entity';
import { HuttenDailyEscortService } from './hutten-daily-escort.service';
import { affordableFields, CHASE_MAX_FIELDS, lastPassableIndex, pathTowards, type GridPoint } from './hutten-daily-chase';

interface Position {
  locationId: number;
  scope: 'GALAXY' | 'SYSTEM';
  layerId: number | null;
  systemId: number | null;
  x: number;
  y: number;
  fieldId: number;
  /** Feld des Systems im Hyperraum (nur bei SYSTEM). */
  galaxyX: number | null;
  galaxyY: number | null;
}

/**
 * Periodischer Verfolgungslauf der Hutten-Aufträge (jede Minute): Jäger und Piraten, die einen Spieler (oder den
 * Frachter) jagen, bewegen sich **auf ihr Ziel zu**, soweit ihre Energie reicht, höchstens 9 Felder je Lauf. Haben sie das
 * Feld des Ziels erreicht, greifen sie an (Alarmreaktion bzw. Kampf gegen den Frachter).
 *
 * Die Bewegung bleibt im selben Raum: im Hyperraum auf derselben Ebene, im System im selben System. Jäger im Hyperraum
 * fliegen auf das Feld des Systems zu, in dem sich ihr Ziel befindet, fliegen aber nicht selbst hinein.
 */
@Injectable()
export class HuttenDailyChaseService {
  private readonly logger = new Logger(HuttenDailyChaseService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly alertReaction: AlertReactionService,
    private readonly escort: HuttenDailyEscortService,
  ) {}

  @GatedCron(CronExpression.EVERY_MINUTE, { waitForCompletion: true })
  async handleCron(): Promise<void> {
    try {
      await this.run();
    } catch (error) {
      this.logger.error(`Verfolgungslauf fehlgeschlagen: ${error instanceof Error ? error.message : error}`);
    }
  }

  /** Ein Lauf über alle angenommenen Aufträge mit Verfolgern. Liefert die Zahl der bewegten Verfolger. */
  async run(): Promise<number> {
    const rows: Array<{ id: number }> = await this.dataSource.query(
      `SELECT id FROM hutten_daily_assignments
       WHERE status = 'ACCEPTED' AND (params ? 'chase' OR params ? 'escort' OR params ? 'sabotage')`,
    );
    let moved = 0;
    for (const row of rows) {
      try {
        moved += await this.runAssignment(row.id);
      } catch (error) {
        this.logger.error(`Verfolgung von Auftrag ${row.id}: ${error instanceof Error ? error.message : error}`);
      }
    }
    return moved;
  }

  private async runAssignment(assignmentId: number): Promise<number> {
    const assignment = await this.dataSource.getRepository(HuttenDailyAssignment).findOneBy({ id: assignmentId });
    if (!assignment || assignment.status !== 'ACCEPTED') return 0;
    const { chase, courier, sabotage, escort } = assignment.params;
    let moved = 0;
    if (chase && courier?.handedOver && chase.targetShipId && chase.shipIds.length) {
      moved += await this.pursue(chase.shipIds, chase.targetShipId, 'PLAYER');
    }
    if (sabotage?.reinforcements.spawned && sabotage.reinforcements.followShipId && sabotage.reinforcements.shipIds.length) {
      moved += await this.pursue(sabotage.reinforcements.shipIds, sabotage.reinforcements.followShipId, 'PLAYER');
    }
    if (escort && escort.joined && !escort.arrived && escort.pirates.shipIds.length) {
      const arrivedAtFreighter = await this.pursue(escort.pirates.shipIds, escort.freighterId, 'FREIGHTER');
      moved += arrivedAtFreighter;
      await this.escort.fightFreighter(assignment.id);
    }
    return moved;
  }

  /** Bewegt die Verfolger auf das Ziel zu; Verfolger auf dem Feld des Ziels greifen an. */
  private async pursue(hunterIds: number[], targetShipId: number, mode: 'PLAYER' | 'FREIGHTER'): Promise<number> {
    const targetRows: Array<{ locationId: number }> = await this.dataSource.query(`SELECT "locationId" FROM spacecraft WHERE id = $1`, [targetShipId]);
    if (!targetRows[0]) return 0;
    const target = await this.positionOf(targetRows[0].locationId);
    if (!target) return 0;
    const hunters: Array<{ id: number; locationId: number; energy: number; cost: number }> = await this.dataSource.query(
      `SELECT s.id, s."locationId", s.energy, COALESCE(c."flightEnergyCost", 1) AS cost
       FROM spacecraft s JOIN ship_class_defs c ON c.id = s."shipClassId" WHERE s.id = ANY($1::int[])`,
      [hunterIds],
    );
    let moved = 0;
    let atTarget = false;
    for (const hunter of hunters) {
      const position = await this.positionOf(hunter.locationId);
      if (!position) continue;
      if (position.locationId !== target.locationId) {
        const destination = await this.destinationFor(position, target, affordableFields(hunter.energy, Number(hunter.cost), CHASE_MAX_FIELDS));
        if (destination && destination.locationId !== position.locationId) {
          await this.dataSource.query(`UPDATE spacecraft SET "locationId" = $2, energy = GREATEST(0, energy - $3) WHERE id = $1`, [
            hunter.id, destination.locationId, destination.fields * Number(hunter.cost),
          ]);
          moved += 1;
          if (destination.locationId === target.locationId) atTarget = true;
        }
      } else {
        atTarget = true;
      }
    }
    if (atTarget && mode === 'PLAYER') await this.attackPlayer(targetShipId, target);
    return moved;
  }

  /** Das Ziel stellt sich dem Angriff so, als wäre es gerade auf dem Feld angekommen (Alarmreaktion der Jäger). */
  private async attackPlayer(targetShipId: number, target: Position): Promise<void> {
    const ship = await this.dataSource.getRepository(Spacecraft).findOne({ where: { id: targetShipId }, relations: COMBAT_RELATIONS });
    if (!ship) return;
    const context: MovementReactionContext = {
      scope: target.scope === 'SYSTEM' ? 'SYSTEM' : 'GALAXY',
      fieldId: target.fieldId,
      coordinate: { x: target.x, y: target.y },
      leader: ship,
      participants: [ship],
    };
    await this.alertReaction.afterTransition(context);
  }

  /** Das Feld, das der Jäger in diesem Lauf erreicht (weiteste begehbare Stelle des Wegs), samt Zahl der Felder. */
  private async destinationFor(
    from: Position,
    target: Position,
    maxFields: number,
  ): Promise<{ locationId: number; fields: number } | null> {
    if (maxFields <= 0) return null;
    let goal: GridPoint;
    if (from.scope === 'GALAXY') {
      if (target.scope === 'GALAXY' && target.layerId === from.layerId) goal = { x: target.x, y: target.y };
      else if (target.scope === 'SYSTEM' && target.layerId === from.layerId && target.galaxyX != null && target.galaxyY != null) goal = { x: target.galaxyX, y: target.galaxyY };
      else return null;
    } else {
      if (target.scope !== 'SYSTEM' || target.systemId !== from.systemId) return null;
      goal = { x: target.x, y: target.y };
    }
    const path = pathTowards({ x: from.x, y: from.y }, goal, maxFields);
    if (path.length === 0) return null;
    const passable: boolean[] = [];
    const locations: Array<number | null> = [];
    for (const point of path) {
      const found = await this.locationAt(from, point);
      locations.push(found?.locationId ?? null);
      passable.push(found?.passable ?? false);
    }
    const index = lastPassableIndex(passable);
    if (index < 0 || locations[index] == null) return null;
    return { locationId: locations[index] as number, fields: index + 1 };
  }

  private async locationAt(scope: Position, point: GridPoint): Promise<{ locationId: number; passable: boolean } | null> {
    if (scope.scope === 'GALAXY') {
      const rows: Array<{ id: number; passable: boolean }> = await this.dataSource.query(
        `SELECT l.id, t.passable FROM space_locations l
         JOIN galaxy_fields g ON g.id = l."galaxyFieldId" JOIN galaxy_field_types t ON t.id = g."fieldTypeId"
         WHERE g."layerId" = $1 AND g.cx = $2 AND g.cy = $3`,
        [scope.layerId, point.x, point.y],
      );
      return rows[0] ? { locationId: rows[0].id, passable: rows[0].passable } : null;
    }
    const rows: Array<{ id: number; passable: boolean }> = await this.dataSource.query(
      `SELECT l.id, sf."isPassable" AS passable FROM space_locations l
       JOIN system_fields sf ON sf.id = l."systemFieldId" WHERE sf."starSystemId" = $1 AND sf.sx = $2 AND sf.sy = $3`,
      [scope.systemId, point.x, point.y],
    );
    return rows[0] ? { locationId: rows[0].id, passable: rows[0].passable } : null;
  }

  private async positionOf(locationId: number): Promise<Position | null> {
    const rows: Array<{
      gfid: number | null; glayer: number | null; gx: number | null; gy: number | null;
      sfid: number | null; sid: number | null; sx: number | null; sy: number | null; slayer: number | null; sgx: number | null; sgy: number | null;
    }> = await this.dataSource.query(
      `SELECT g.id AS gfid, g."layerId" AS glayer, g.cx AS gx, g.cy AS gy,
              sf.id AS sfid, sf."starSystemId" AS sid, sf.sx, sf.sy, gs."layerId" AS slayer, gs.cx AS sgx, gs.cy AS sgy
       FROM space_locations l
       LEFT JOIN galaxy_fields g ON g.id = l."galaxyFieldId"
       LEFT JOIN system_fields sf ON sf.id = l."systemFieldId"
       LEFT JOIN galaxy_fields gs ON gs."starSystemId" = sf."starSystemId"
       WHERE l.id = $1`,
      [locationId],
    );
    const r = rows[0];
    if (!r) return null;
    if (r.gfid != null) {
      return { locationId, scope: 'GALAXY', layerId: r.glayer, systemId: null, x: r.gx as number, y: r.gy as number, fieldId: r.gfid, galaxyX: null, galaxyY: null };
    }
    if (r.sfid != null) {
      return { locationId, scope: 'SYSTEM', layerId: r.slayer, systemId: r.sid, x: r.sx as number, y: r.sy as number, fieldId: r.sfid, galaxyX: r.sgx, galaxyY: r.sgy };
    }
    return null;
  }
}
