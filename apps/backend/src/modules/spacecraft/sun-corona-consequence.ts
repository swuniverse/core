import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { buildStarTileLayers, sunZoneAt, type StarTileLayer } from '@swuniverse/shared';
import { DataSource, In, type EntityManager } from 'typeorm';
import type { TransactionalNotifications } from '../messaging/messaging.service';
import { CelestialObject } from '../starmap/entities/celestial-object.entity';
import { StarSystem } from '../starmap/entities/star-system.entity';
import { SpacecraftStatus, type Spacecraft } from './entities/spacecraft.entity';
import type { FlightConsequence, FlightConsequenceField } from './flight-consequence-pipeline';
import { SpacecraftIonStormEffects } from './ion-storm-effects';
import { SpacecraftDestructionService } from './spacecraft-destruction.service';

export const STAR_CORE_KEY = 'STAR_CORE';
/** Per tick in the corona: hyperdrive and reactor gain. */
export const CORONA_CHARGE = 10;
/** Storm-like tick damage; ion storms roll 50–200. */
export const CORONA_INTENSITY = 200;

/** Sun tile areas exactly as the starmap draws them (shared `buildStarTileLayers`). */
export async function loadStarLayers(manager: EntityManager, systemId: number): Promise<StarTileLayer[]> {
  const [system, stars] = await Promise.all([
    manager.getRepository(StarSystem).findOne({ where: { id: systemId }, select: { id: true, systemTypeId: true, maxX: true, maxY: true } }),
    manager.getRepository(CelestialObject).find({ where: { systemId, classId: In([9001, 9002]) }, select: { id: true, classId: true, posX: true, posY: true }, order: { classId: 'ASC', id: 'ASC' } }),
  ]);
  return system ? buildStarTileLayers({ system, celestialObjects: stars }) : [];
}

/** Sun layers touching at least one visible field, so the sun shows as soon as its edge is in range. */
export function layersInView(layers: StarTileLayer[], visibleFields: ReadonlyArray<{ sx: number; sy: number }>): StarTileLayer[] {
  return layers.filter((layer) => visibleFields.some((field) => sunZoneAt([layer], field.sx, field.sy) != null));
}

/** Star core: inside of the sun tile area, or a field the map marks as core. */
export function isStarCore(field: FlightConsequenceField, layers: ReadonlyArray<StarTileLayer>): boolean {
  return 'sx' in field && (field.fieldType?.key === STAR_CORE_KEY || sunZoneAt(layers, field.sx, field.sy) === 'core');
}

/**
 * Sun: entering its core destroys the ship. The corona (outer ring of the sun tile area) is survivable:
 * ships left there charge hyperdrive and reactor, but lose shields and hull every tick.
 */
@Injectable()
export class SunCoronaConsequence implements FlightConsequence {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly storm: SpacecraftIonStormEffects,
    private readonly destruction: SpacecraftDestructionService,
  ) {}

  /** Only the core acts on entry; the corona acts on the tick, so a ship passing through is safe. */
  async onEnterField(
    ship: Spacecraft,
    field: FlightConsequenceField,
    messages: string[],
    transaction?: TransactionalNotifications,
  ): Promise<void> {
    if (!('sx' in field)) return;
    const layers = await loadStarLayers(transaction?.manager ?? this.dataSource.manager, field.starSystemId);
    if (!isStarCore(field, layers)) return;
    const detail = `Die ${ship.name} ist in Sektor ${'sx' in field ? `${field.sx}|${field.sy}` : '?'} in den Kern einer Sonne geflogen und verglüht`;
    if (transaction) {
      await this.destruction.destroyInManager(transaction.manager, ship.id, 'FIELD_DAMAGE', transaction, detail);
    } else {
      await this.dataSource.transaction((manager) => this.destruction.destroyInManager(manager, ship.id, 'FIELD_DAMAGE', undefined, detail));
    }
    ship.status = SpacecraftStatus.DESTROYED;
    messages.push(detail);
  }

  async onTick(ship: Spacecraft, field: FlightConsequenceField): Promise<void> {
    if (!('sx' in field) || ship.carriedById != null) return;
    const layers = await loadStarLayers(this.dataSource.manager, field.starSystemId);
    // Ships already inside the core (e.g. from before suns were deadly) only take corona damage.
    if (!isStarCore(field, layers) && sunZoneAt(layers, field.sx, field.sy) == null) return;

    const charged: string[] = [];
    if (ship.kind !== 'STATION') {
      const warp = Math.max(0, Math.min(CORONA_CHARGE, ship.warpdriveMax - ship.warpdrive));
      const reactor = Math.max(0, Math.min(CORONA_CHARGE, (ship.reactorFuelMax ?? 0) - (ship.reactorFuel ?? 0)));
      ship.warpdrive += warp;
      ship.reactorFuel = (ship.reactorFuel ?? 0) + reactor;
      if (warp || reactor) charged.push(`Sonnenenergie: Hyperantrieb +${warp}, Reaktor +${reactor}.`);
    }
    await this.dataSource.transaction(async (manager) => {
      await this.storm.affectInPlace(manager, ship, CORONA_INTENSITY, 'befindet sich in der Korona einer Sonne.', 'Sonnenkorona', charged);
    });
  }
}
