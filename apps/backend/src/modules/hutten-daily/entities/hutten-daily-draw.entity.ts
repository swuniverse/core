import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** Die Tagesziehung: ein Auftrag aus dem `Hutten_daily_Pool`, gilt für alle Spieler. */
@Entity('hutten_daily_draws')
@Index(['drawDay'], { unique: true })
export class HuttenDailyDraw {
  @PrimaryGeneratedColumn()
  id: number;

  /** Berlin-Tag der Ziehung, `YYYY-MM-DD`. */
  @Column({ type: 'varchar', length: 10 })
  drawDay: string;

  @Column({ type: 'varchar', length: 64 })
  missionKey: string;

  /** Zeitpunkt der nächsten Ziehung (03:00 Berlin): Frist des Auftrags. */
  @Column({ type: 'timestamptz' })
  expiresAt: Date;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
