import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Spielrunde (STU `GameTurn`): läuft von Haupttick zu Haupttick; genau eine ist offen. */
@Entity('game_rounds')
export class GameRound {
  @PrimaryColumn({ type: 'int' })
  number: number;

  @Column({ type: 'timestamptz' })
  startedAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  endedAt: Date | null;
}
