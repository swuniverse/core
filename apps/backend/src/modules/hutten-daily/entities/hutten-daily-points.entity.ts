import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Hutten-Punkte eines Spielers: einer pro erfülltem Auftrag, je 10 Punkte ein Freispiel Sabacc. */
@Entity('hutten_daily_points')
export class HuttenDailyPoints {
  @PrimaryColumn({ type: 'int' })
  userId: number;

  /** Alle bisher erhaltenen Punkte (nie verbraucht). */
  @Column({ type: 'int', default: 0 })
  points: number;

  /** Bisher gutgeschriebene Freispiele (`floor(points / 10)`). */
  @Column({ type: 'int', default: 0 })
  freePlays: number;
}
