import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  OneToMany,
  OneToOne,
  CreateDateColumn,
  Index,
  VirtualColumn,
} from 'typeorm';
import type { Faction } from '@swuniverse/shared';
import { User } from '../../auth/user.entity';
import { StarSystem } from '../../starmap/entities/star-system.entity';
import { CelestialObject } from '../../starmap/entities/celestial-object.entity';
import type { ColonyField } from './colony-field.entity';
import type { ColonyStorage } from './colony-storage.entity';
import type { ColonyStats } from './colony-stats.entity';
import type { ColonyChangeable } from './colony-changeable.entity';
import { SystemField } from '../../starmap/entities/system-field.entity';

/** Active ticks after which an own colony counts as cartography of its system. */
export const COLONY_EXPLORATION_TICKS = 35;

@Entity('colonies')
@Index(['userId'])
@Index(['starSystemId'])
@Index(['systemFieldId'])
export class Colony {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 255 })
  name: string;

  @Column({ type: 'int', nullable: true })
  userId: number | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'userId' })
  user: User | null;

  /** Faction of the owner, always selected (no relation load needed). */
  @VirtualColumn({
    query: (alias) =>
      `SELECT "faction" FROM "users" WHERE "id" = ${alias}."userId"`,
  })
  ownerFaction?: Faction | null;

  @Column({ type: 'int', nullable: true })
  starSystemId: number | null;

  @ManyToOne(() => StarSystem, { nullable: true })
  @JoinColumn({ name: 'starSystemId' })
  starSystem: StarSystem;

  @Column({ type: 'int', nullable: true })
  systemFieldId: number | null;

  @ManyToOne(() => SystemField, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'systemFieldId' })
  systemField: SystemField | null;

  @Column({ type: 'int', nullable: true })
  celestialObjectId: number | null;

  @ManyToOne(() => CelestialObject, { nullable: true })
  @JoinColumn({ name: 'celestialObjectId' })
  celestialObject: CelestialObject | null;

  @Column({ default: 0 })
  posX: number;

  @Column({ default: 0 })
  posY: number;

  @Column()
  colonyClassId: number;

  /**
   * Gewaehlte Zone (Cold/Mid/Hot) bei der Gruendung - nur gesetzt fuer SWU-
   * Archetyp-Kolonien (siehe ColonySeedService.createFollowUpSwuColony).
   * Archetyp/Rotation/bodyFeature bleiben weiterhin aus celestialObject
   * (classId/name) ableitbar - nur die Zonenwahl selbst ist sonst nirgends
   * gespeichert und wuerde nach der Gruendung verloren gehen.
   */
  @Column({ type: 'int', nullable: true })
  swuZoneSlot: number | null;

  /**
   * Starterkolonie (Onboarding). Sie bekommt keine Sondererze, damit Spieler nicht
   * onboarding-bedingt alle dasselbe waehlen; derselbe Planet liefert sie als
   * Folgekolonie schon (siehe ColonyStatsService.getSwuBaseProduction).
   */
  @Column({ type: 'boolean', default: false })
  isStarter: boolean;

  /**
   * Ticks, die die Kolonie aktiv bestanden hat. Nach COLONY_EXPLORATION_TICKS gilt ihr
   * Sternensystem als erkundet (Schutz gegen Kolonisieren und sofortiges Aufgeben).
   */
  @Column({ type: 'int', default: 0 })
  activeTicks: number;

  /**
   * Solarertrag in TJ (siehe starmap/generator/swu-solar.ts), einmalig bei
   * Gruendung berechnet - haengt nur von Zone/Rotation/Archetyp/Orbit-Distanz
   * ab, die sich danach nie mehr aendern. Treibt den Energie-Output der
   * Solar-Gebaeude (Ionensegel-Kollektor, Orbital-Solarkollektor, Solarfokus)
   * in colony-stats.service.ts. null = STU-Kolonie oder vor dieser Aenderung
   * gegruendete SWU-Kolonie (faellt auf die alte statische epsProc zurueck).
   */
  @Column({ type: 'real', nullable: true })
  solarOutputTJ: number | null;

  @Column({ type: 'text', nullable: true })
  surfaceMask: string | null;

  @Column({ type: 'int', nullable: true })
  surfaceWidth: number | null;

  @Column({ type: 'float', nullable: true })
  rotationFactor: number | null;

  @Column({ default: false })
  isAbandoned: boolean;

  @Column({ type: 'timestamp', nullable: true })
  abandonedAt: Date | null;

  @Column({ type: 'int', nullable: true })
  previousUserId: number | null;

  @Column({ default: 0 })
  energy: number;

  @Column({ default: 100 })
  energyMax: number;

  @Column({ default: 10 })
  population: number;

  @Column({ default: 100 })
  populationMax: number;

  /** Always summed from `colony_storage`: a stored copy drifted whenever goods moved without updating it. Read-only. */
  @VirtualColumn({
    type: 'int',
    query: (alias) =>
      `SELECT COALESCE(SUM("amount"), 0)::int FROM "colony_storage" WHERE "colonyId" = ${alias}."id"`,
  })
  storageUsed: number;

  @Column({ default: 3000 })
  storageMax: number;

  @OneToMany(
    () => require('./colony-field.entity').ColonyField,
    (field: ColonyField) => field.colony,
    { cascade: true },
  )
  fields: ColonyField[];

  @OneToMany(
    () => require('./colony-storage.entity').ColonyStorage,
    (storage: ColonyStorage) => storage.colony,
    { cascade: true },
  )
  storage: ColonyStorage[];

  @OneToOne(
    () => require('./colony-stats.entity').ColonyStats,
    (stats: ColonyStats) => stats.colony,
    { cascade: true },
  )
  stats: ColonyStats;

  @OneToOne(
    () => require('./colony-changeable.entity').ColonyChangeable,
    (changeable: ColonyChangeable) => changeable.colony,
    { cascade: true },
  )
  changeable: ColonyChangeable;

  @CreateDateColumn()
  createdAt: Date;
}
