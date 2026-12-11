import { Column, Entity, JoinColumn, OneToOne, PrimaryColumn } from 'typeorm';
import { GameRound } from './game-round.entity';

/** Rundenstatistik (STU `GameTurnStats`), erhoben zu Beginn der Runde. */
@Entity('game_round_stats')
export class GameRoundStats {
  @PrimaryColumn({ type: 'int' })
  roundNumber: number;

  @OneToOne(() => GameRound, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'roundNumber' })
  round?: GameRound;

  @Column({ type: 'int' })
  userCount: number;

  @Column({ type: 'int' })
  logins24h: number;

  @Column({ type: 'int' })
  inactiveCount: number;

  @Column({ type: 'int' })
  vacationCount: number;

  @Column({ type: 'int' })
  shipCount: number;

  @Column({ type: 'int' })
  shipCountManned: number;

  @Column({ type: 'int' })
  shipCountNpc: number;

  @Column({ type: 'int' })
  holonetPostCount: number;

  @Column({ type: 'int' })
  flightSignatures24h: number;

  @Column({ type: 'int' })
  flightSignaturesSystem24h: number;

  @Column({ type: 'int' })
  newMessageCount: number;
}
