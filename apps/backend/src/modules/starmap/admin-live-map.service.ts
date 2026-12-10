import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type {
  AdminLiveMapAnomalyDto,
  AdminLiveMapDirection,
  AdminLiveMapDto,
  AdminLiveMapSignatureDto,
  AdminLiveMapSpacecraftDto,
  AdminWeatherLayerDto,
} from '@swuniverse/shared';
import { AnomalyRegistry } from '../anomaly/anomaly-registry';
import type { IonStormData } from '../anomaly/ion-storm-data';
import { isCloaked } from '../spacecraft/spacecraft-cloak';
import { FLIGHT_SIGNATURE_RETENTION_MS } from '../spacecraft/flight-signature.service';
import { Layer } from './entities/layer.entity';

export const LIVE_MAP_DEFAULT_SIGNATURE_LIMIT = 10_000;
export const LIVE_MAP_MAX_SIGNATURE_LIMIT = 250_000;
export const LIVE_MAP_MIN_SIGNATURE_AGE_S = 60;
export const LIVE_MAP_MAX_SIGNATURE_AGE_S = FLIGHT_SIGNATURE_RETENTION_MS / 1000;
const SELECTED_SHIP_SIGNATURE_LIMIT = 800;

export interface AdminLiveMapOptions {
  maxSignatureAge?: number;
  signatureLimit?: number;
  shipId?: number;
}

/** Galaxy position of a space location: system fields sit on their system's galaxy field (STU live map). */
const POSITION_JOINS = `
  JOIN space_locations location ON location.id = {source}."locationId"
  LEFT JOIN galaxy_fields field ON field.id = location."galaxyFieldId"
  LEFT JOIN system_fields system_field ON system_field.id = location."systemFieldId"
  LEFT JOIN star_systems system ON system.id = system_field."starSystemId"`;
const POSITION_COLUMNS = `
  COALESCE(field.cx, system.cx) AS cx,
  COALESCE(field.cy, system.cy) AS cy,
  system_field.id IS NOT NULL AS "inSystem",
  system.name AS "systemName"`;
const POSITION_LAYER = `COALESCE(field."layerId", system."layerId") = $1`;
const OWNER_JOINS = `
  JOIN users owner ON owner.id = {source}."userId"
  LEFT JOIN alliance_memberships membership ON membership."userId" = owner.id
  LEFT JOIN alliances alliance ON alliance.id = membership."allianceId"`;
const OWNER_COLUMNS = `
  owner.id AS "userId",
  owner.username AS "userName",
  alliance.id AS "allianceId",
  alliance.name AS "allianceName"`;

function joins(source: string): string {
  return (POSITION_JOINS + OWNER_JOINS).replaceAll('{source}', source);
}

/** Admin-only read model; it deliberately ignores cloak and RPG hiding. */
@Injectable()
export class AdminLiveMapService {
  constructor(
    private readonly source: DataSource,
    private readonly anomalies: AnomalyRegistry,
  ) {}

  async getLiveMap(
    layerId: number,
    options: AdminLiveMapOptions = {},
    now = new Date(),
  ): Promise<AdminLiveMapDto> {
    const layer = await this.source.getRepository(Layer).findOneBy({ id: layerId });
    if (!layer) throw new NotFoundException('Ebene nicht gefunden');
    const signatureLimit = clamp(
      options.signatureLimit ?? LIVE_MAP_DEFAULT_SIGNATURE_LIMIT,
      1,
      LIVE_MAP_MAX_SIGNATURE_LIMIT,
    );
    const maxSignatureAge = clamp(
      options.maxSignatureAge ?? LIVE_MAP_MAX_SIGNATURE_AGE_S,
      LIVE_MAP_MIN_SIGNATURE_AGE_S,
      LIVE_MAP_MAX_SIGNATURE_AGE_S,
    );
    const since = now.getTime() - maxSignatureAge * 1000;
    const [spacecraft, flightSignatures, selectedShipSignatures, anomalies] =
      await Promise.all([
        this.spacecraft(layerId),
        this.signatures(layerId, since, now, signatureLimit),
        options.shipId
          ? this.signatures(layerId, since, now, SELECTED_SHIP_SIGNATURE_LIMIT, options.shipId)
          : Promise.resolve([]),
        this.layerAnomalies(layerId),
      ]);
    return {
      generatedAt: now.getTime(),
      layer: { id: layer.id, name: layer.name, width: layer.width, height: layer.height },
      spacecraft,
      flightSignatures,
      selectedShipSignatures,
      signatureLimit,
      maxSignatureAge,
      anomalies,
    };
  }

  /** Ion storm fields of every layer for the admin overview. */
  async getWeather(): Promise<AdminWeatherLayerDto[]> {
    const layers = await this.source
      .getRepository(Layer)
      .find({ order: { id: 'ASC' } });
    const rows: Array<{ layerId: number; cx: number; cy: number }> =
      await this.source.query(
        `SELECT field."layerId" AS "layerId", field.cx, field.cy
         FROM anomalies anomaly
         JOIN anomaly_types type ON type.id = anomaly."typeId"
         JOIN space_locations location ON location.id = anomaly."locationId"
         JOIN galaxy_fields field ON field.id = location."galaxyFieldId"
         WHERE type.key = 'ION_STORM' AND anomaly."remainingTicks" > 0
         ORDER BY field.cy, field.cx`,
      );
    return layers.map((layer) => ({
      layerId: layer.id,
      name: layer.name,
      width: layer.width,
      height: layer.height,
      stormFields: rows
        .filter((row) => row.layerId === layer.id)
        .map(({ cx, cy }) => ({ cx, cy })),
    }));
  }

  private async spacecraft(layerId: number): Promise<AdminLiveMapSpacecraftDto[]> {
    const rows: Array<
      Omit<AdminLiveMapSpacecraftDto, 'cloaked'> & { cloak: unknown }
    > = await this.source.query(
      `SELECT craft.id, craft.name, craft.kind, class.name AS "className",
              craft."shipClassId" AS "shipClassId", class.key AS "shipClassKey",
              craft."runtimeSystems"->'CLOAK' AS cloak, craft."rpgHidden" AS "rpgHidden",
              ${POSITION_COLUMNS}, ${OWNER_COLUMNS}
       FROM spacecraft craft
       ${joins('craft')}
       LEFT JOIN ship_class_defs class ON class.id = craft."shipClassId"
       WHERE ${POSITION_LAYER} AND craft.status <> 'DESTROYED'
       ORDER BY craft.id`,
      [layerId],
    );
    return rows.map(({ cloak, ...row }) => ({
      ...row,
      cloaked: isCloaked({ runtimeSystems: { CLOAK: cloak } }),
    }));
  }

  private async signatures(
    layerId: number,
    since: number,
    now: Date,
    limit: number,
    spacecraftId?: number,
  ): Promise<AdminLiveMapSignatureDto[]> {
    // `createdAt` has no time zone and is written in the DB session zone; converting in SQL
    // keeps the age right whatever zone the Node process runs in.
    const rows: AdminLiveMapSignatureDto[] = await this.source.query(
      `SELECT signature.id, signature."spacecraftId", signature."spacecraftName",
              signature."shipClassName" AS "className", (EXTRACT(EPOCH FROM signature."createdAt"::timestamptz) * 1000)::float8 AS time,
              signature."shipClassId" AS "shipClassId", class.key AS "shipClassKey",
              signature."fromDirection", signature."toDirection", signature."isCloaked" AS cloaked,
              ${POSITION_COLUMNS}, ${OWNER_COLUMNS}
       FROM flight_signatures signature
       ${joins('signature')}
       LEFT JOIN ship_class_defs class ON class.id = signature."shipClassId"
       WHERE ${POSITION_LAYER}
         AND signature."createdAt" BETWEEN to_timestamp($2 / 1000.0)::timestamp AND to_timestamp($3 / 1000.0)::timestamp
         AND ($5::int IS NULL OR signature."spacecraftId" = $5)
       ORDER BY signature."createdAt" DESC, signature.id DESC
       LIMIT $4`,
      [layerId, since, now.getTime(), limit, spacecraftId ?? null],
    );
    return rows.map((row) => ({
      ...row,
      fromDirection: row.fromDirection as AdminLiveMapDirection | null,
      toDirection: row.toDirection as AdminLiveMapDirection | null,
      time: Number(row.time),
    }));
  }

  private async layerAnomalies(layerId: number): Promise<AdminLiveMapAnomalyDto[]> {
    const rows: Array<{
      id: number;
      type: string;
      cx: number;
      cy: number;
      remainingTicks: number;
      rootId: number;
      rootData: Partial<IonStormData> | null;
    }> = await this.source.query(
      `SELECT anomaly.id, type.key AS type, anomaly."remainingTicks" AS "remainingTicks",
              COALESCE(anomaly."parentId", anomaly.id) AS "rootId", root.data AS "rootData",
              COALESCE(field.cx, system.cx) AS cx, COALESCE(field.cy, system.cy) AS cy
       FROM anomalies anomaly
       JOIN anomaly_types type ON type.id = anomaly."typeId"
       LEFT JOIN anomalies root ON root.id = anomaly."parentId"
       ${POSITION_JOINS.replaceAll('{source}', 'anomaly')}
       WHERE ${POSITION_LAYER} AND anomaly."remainingTicks" > 0
       ORDER BY anomaly.id`,
      [layerId],
    );
    return rows.map(({ rootData, ...row }) => ({
      ...row,
      typeName: this.anomalies.find(row.type)?.name ?? row.type,
      ...(row.type === 'ION_STORM' && rootData
        ? {
            movement: {
              directionInDegrees: (((rootData.directionInDegrees ?? 0) % 360) + 360) % 360,
              velocity: Math.max(0, rootData.velocity ?? 0),
              movementType: rootData.movementType ?? 'STATIC',
            },
          }
        : {}),
    }));
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.trunc(value)));
}
