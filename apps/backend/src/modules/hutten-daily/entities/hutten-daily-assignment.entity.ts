import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type HuttenAssignmentStatus =
  | 'OFFERED'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'COMPLETED'
  | 'FAILED'
  | 'EXPIRED';

export interface HuttenAssignmentParams {
  /** Der dem Spieler genannte Sektor. */
  sector?: {
    layerId: number;
    sectorX: number;
    sectorY: number;
    /** Sektornummer wie in der Karte: zeilenweise von links oben, ab 1. */
    number: number;
  };
  /** Privates Trümmerfeld-Szenario: Trümmerfelder, gesuchte Ware und der Roost-Deal. */
  debris?: {
    wreckIds: number[];
    locationIds: number[];
    commodityId: number;
    /** Ware aus dem Trümmerfeld geborgen. */
    recovered: boolean;
    /** Privater Deal am Roost, sobald die Ware geborgen ist. */
    dealId: number | null;
  };
  /** Kurier-Szenario: das private Kurierschiff, die Ware und der Roost-Deal. */
  courier?: {
    shipId: number;
    locationId: number;
    commodityId: number;
    /** Ware übergeben (oder aus dem Wrack des Kuriers geborgen). */
    handedOver: boolean;
    dealId: number | null;
  };
  /** Jagd-Szenario: die privaten Piratenschiffe und der Fortschritt beim Bergen der Beute. */
  hunt?: {
    shipIds: number[];
    locationIds: number[];
    commodityId: number;
    /** Zahl der Schiffe, die erledigt werden müssen (= geforderte Ware am Roost). */
    targets: number;
    /** Bisher aus Wracks geborgene Ware. */
    recovered: number;
    dealId: number | null;
  };
  /** Notsignal: Hinweis-Trümmerfelder, der treibende Frachter und die beiden Roost-Deals. */
  distress?: {
    /** Hinweis-Trümmerfelder in Reihenfolge, je mit dem Sektor, in dem sie liegen. */
    hints: Array<{ wreckId: number; locationId: number; sectorNumber: number; found: boolean }>;
    freighter: { shipId: number; locationId: number; sectorNumber: number };
    /** Beide Waren (Cargo, Datenspeicher) vom Frachter übernommen. */
    handedOver: boolean;
    /** Die zwei privaten Deals am Roost (je eine Ware). */
    dealIds: number[];
    dealsTaken: number;
  };
  /** Schmuggel: die Verfolger-Jäger (Wellenplan, schon gespawnte Wellen, die Jäger). */
  chase?: {
    /** Größe jeder Welle (Summe = Gesamtzahl der Jäger, 3 bis 10). */
    plan: number[];
    spawned: number;
    shipIds: number[];
    /** Das Schiff des Spielers, das die Wellen ausgelöst hat: ihm folgen die Jäger. */
    targetShipId?: number | null;
  };
  /** Geleitschutz: der Hutten-Frachter, sein Weg zum Roost und die Piraten-Wellen. */
  escort?: {
    freighterId: number;
    /** Der Roost: Ziel des Frachters. */
    roostLocationId: number;
    roostPostId: number;
    commodityId: number;
    /** Ein Schiff des Spielers hat den Frachter am Handelsposten abgeholt (er folgt ihm). */
    joined: boolean;
    /** Das Schiff des Spielers, dem der Frachter folgt. */
    shipId: number | null;
    /** Letztes Feld dieses Schiffs: war der Frachter dort, folgt er auf das nächste Feld. */
    playerLocationId: number | null;
    /** Felder, die der Frachter bisher mitgeflogen ist. */
    fieldsMoved: number;
    pirates: { plan: number[]; spawned: number; nextWaveAt: number; shipIds: number[] };
    arrived: boolean;
    dealId: number | null;
  };
  /** Zweistufiger Schmuggel (Auftrag 06): die zweite Station, an der das Rohspice gegen Spice getauscht wird. */
  leg2?: {
    shipId: number;
    locationId: number;
    sectorNumber: number;
    /** Ware, die der Spieler dort abgibt (Rohspice). */
    takeCommodityId: number;
    /** Ware, die er dafür bekommt (Spice). */
    giveCommodityId: number;
    swapped: boolean;
  };
  /** Sabotage: Aufklärer, Schutzjäger, Verstärkung und die Beute. */
  sabotage?: {
    scoutId: number;
    locationId: number;
    commodityId: number;
    escortShipIds: number[];
    scoutDestroyed: boolean;
    /** Feld der Zerstörung (dort liegt das Wrack). */
    destroyedLocationId: number | null;
    reinforcements: { size: number; spawned: boolean; shipIds: number[]; followShipId: number | null };
    recovered: boolean;
    dealId: number | null;
  };
  /** Zahl der Etappen (nur Notsignal), bei Annahme gewürfelt. */
  stages?: number;
}

/**
 * Der Auftrag eines Spielers. Die Zeile entsteht erst, wenn der Spieler den Auftrag zum ersten Mal sieht
 * (Status OFFERED); wer nie online ist, hat keine Zeile und kann nicht scheitern.
 */
@Entity('hutten_daily_assignments')
@Index(['userId', 'drawId'], { unique: true })
@Index(['drawId', 'status'])
export class HuttenDailyAssignment {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  userId: number;

  @Column({ type: 'int' })
  drawId: number;

  @Column({ type: 'varchar', length: 64 })
  missionKey: string;

  @Column({ type: 'varchar', length: 16 })
  status: HuttenAssignmentStatus;

  @Column({ type: 'jsonb', default: () => "'{}'" })
  params: HuttenAssignmentParams;

  @Column({ type: 'timestamptz', nullable: true })
  acceptedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  finishedAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
