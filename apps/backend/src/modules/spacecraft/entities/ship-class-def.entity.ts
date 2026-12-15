import { Entity, PrimaryGeneratedColumn, Column, Index } from 'typeorm';

@Entity('ship_class_defs')
@Index(['key'], { unique: true })
export class ShipClassDef {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 64 })
  key: string;

  @Column({ length: 255 })
  name: string;

  @Column({ length: 64 })
  category: string;

  @Column({ length: 64 })
  role: string;

  /** HULL (fixed modules, fixed hull), MODULE (designed), DROID or WRECK; see ship-class-rules.ts. */
  @Column({ type: 'varchar', length: 16, default: 'MODULE' })
  buildMode: string;

  /** Size 0..6: yard, special slots and base stats; see ship-class-rules.ts. */
  @Column({ type: 'int', default: 1 })
  sizeClass: number;

  @Column({ type: 'int', nullable: true })
  factionId: number | null;

  @Column({ type: 'int', nullable: true })
  unlockTechId: number | null;

  /** Build duration in seconds (despite the name). */
  @Column({ default: 0 })
  buildTimeTicks: number;

  @Column({ type: 'int', nullable: true })
  anomalyMass: number | null;

  @Column({ default: 0 })
  cargoCapacity: number;

  @Column({ default: 0 })
  crewMin: number;

  @Column({ default: 0 })
  crewMax: number;

  @Column({ default: 100 })
  hullBase: number;

  @Column({ default: 50 })
  shieldBase: number;

  @Column({ default: 100 })
  epsBase: number;

  @Column({ default: 0 })
  batteryBase: number;

  @Column({ default: 0 })
  reactorBase: number;

  @Column({ default: 0 })
  warpdriveBase: number;

  @Column({ default: 0 })
  evadeBase: number;

  @Column({ default: 75 })
  hitChanceBase: number;

  @Column({ default: 2 })
  sensorRangeBase: number;

  @Column({ default: 0 })
  torpedoStorageBase: number;

  @Column({ default: 1 })
  flightEnergyCost: number;

  /** null: the class has no prestige entry in the game data. */
  @Column({ type: 'int', nullable: true, default: 0 })
  prestige: number | null;

  @Column({ default: false })
  starterAllowed: boolean;

  @Column({ default: false })
  isNpc: boolean;

  @Column({ default: false })
  isColonizer: boolean;

  @Column({ default: 0 })
  shuttleSlots: number;

  @Column({ type: 'int', nullable: true })
  colonizerTier: number | null;

  @Column({ type: 'int', nullable: true })
  colonizationBuildingId: number | null;
}
