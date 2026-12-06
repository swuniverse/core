import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/**
 * Whether the prisoner offers are currently open for a player. The order 66 goes out when this flips
 * from closed to open, so it comes again whenever a prisoner shows up after the offers were gone.
 */
@Entity('prisoner_offer_states')
export class PrisonerOfferState {
  @PrimaryColumn({ type: 'int' })
  userId: number;

  @Column({ type: 'boolean', default: false })
  active: boolean;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt: Date;
}
