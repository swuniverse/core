import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { TransactionalNotifications } from '../messaging/messaging.service';
import { SystemField } from '../starmap/entities/system-field.entity';
import { SpacecraftStatus, type Spacecraft } from './entities/spacecraft.entity';
import type { FlightConsequence, FlightConsequenceField } from './flight-consequence-pipeline';
import { SpacecraftIonStormEffects } from './ion-storm-effects';
import { SpacecraftDestructionService } from './spacecraft-destruction.service';

export const STAR_CORE_KEY = 'STAR_CORE';
/** Per tick in the corona: hyperdrive and reactor gain. */
export const CORONA_CHARGE = 10;
/** Storm-like tick damage; ion storms roll 50–200. */
export const CORONA_INTENSITY = 200;

/** Largest star tile grid is 10×10 (apps/frontend/src/lib/star-tiles.ts): its core fields lie within 5 of the centre. */
const STAR_DISC_RADIUS = 5;

/** Stars whose disc reaches a visible core field, so the sun shows before its centre is in sensor range. */
export function starsInView<T extends { posX: number; posY: number }>(
  stars: T[],
  visibleFields: ReadonlyArray<{ sx: number; sy: number; fieldType?: { key: string } | null }>,
): T[] {
  return stars.filter((star) =>
    visibleFields.some(
      (field) =>
        field.fieldType?.key === STAR_CORE_KEY &&
        Math.max(Math.abs(field.sx - star.posX), Math.abs(field.sy - star.posY)) <= STAR_DISC_RADIUS,
    ),
  );
}

/** Star core of a system: flyable, but entering it destroys the ship. */
export function isStarCore(field: FlightConsequenceField): boolean {
  return 'sx' in field && field.fieldType?.key === STAR_CORE_KEY;
}

/** Corona = passable system field next to a star core (8-neighbourhood). */
export function isCoronaField(
  field: { sx: number; sy: number; fieldType?: { key: string } | null },
  cores: ReadonlyArray<{ sx: number; sy: number }>,
): boolean {
  if (field.fieldType?.key === STAR_CORE_KEY) return false;
  return cores.some((core) => Math.abs(core.sx - field.sx) <= 1 && Math.abs(core.sy - field.sy) <= 1);
}

/**
 * Sun: entering a star core destroys the ship. The corona around it is survivable:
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
    if (!isStarCore(field)) return;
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
    const cores = await this.dataSource.getRepository(SystemField).createQueryBuilder('core')
      .innerJoin('core.fieldType', 'type')
      .select(['core.sx', 'core.sy'])
      .where('core.starSystemId = :system', { system: field.starSystemId })
      .andWhere('type.key = :key', { key: STAR_CORE_KEY })
      .andWhere('core.sx BETWEEN :minX AND :maxX', { minX: field.sx - 1, maxX: field.sx + 1 })
      .andWhere('core.sy BETWEEN :minY AND :maxY', { minY: field.sy - 1, maxY: field.sy + 1 })
      .getMany();
    if (!isCoronaField(field, cores)) return;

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
