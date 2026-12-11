import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import type { Faction } from '@swuniverse/shared';
import { FactionEntity } from '../faction/entities/faction.entity';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn()
  id: number;

  @Index({ unique: true })
  @Column({ length: 32 })
  username: string;

  @Index({ unique: true })
  @Column({ length: 255 })
  email: string;

  @Column()
  passwordHash: string;

  @Column({ type: 'timestamp', nullable: true })
  emailVerifiedAt: Date | null;

  @Index()
  @Column({ type: 'varchar', length: 128, nullable: true })
  emailVerificationTokenHash: string | null;

  @Column({ type: 'timestamp', nullable: true })
  emailVerificationExpiresAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  emailVerificationSentAt: Date | null;

  @Column({
    type: 'enum',
    enum: ['REBEL_ALLIANCE', 'GALACTIC_EMPIRE'],
    nullable: true,
  })
  faction: Faction | null;

  @Column({ type: 'int', nullable: true })
  factionId: number | null;

  @ManyToOne(() => FactionEntity, { nullable: true })
  @JoinColumn({ name: 'factionId' })
  factionRef: FactionEntity | null;

  @Column({ default: false })
  onboardingCompleted: boolean;

  @Column({ default: false })
  isAdmin: boolean;

  @Column({ default: false })
  isNpc: boolean;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 32, nullable: true })
  npcKey: string | null;

  @Column({ type: 'simple-json', default: '[]' })
  permissions: string[];

  @Column({ type: 'int', nullable: true })
  starterColonyId: number | null;

  @Column({ type: 'int', nullable: true })
  lastActiveTick: number | null;

  @Column({ type: 'timestamp', nullable: true })
  lastActiveAt: Date | null;

  @Column({ default: 0 })
  prestige: number;

  /** Machtpunkte: jeder aktive Jedi- bzw. Sith-Tempel bringt einen pro Tick. */
  @Column({ type: 'int', default: 0 })
  forcePoints: number;

  @Column({ type: 'varchar', length: 60, nullable: true })
  displayName: string | null;

  @Column({ type: 'text', nullable: true })
  displayNameMarkup: string | null;

  @Column({ type: 'text', nullable: true })
  avatar: string | null;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'boolean', default: false })
  vacationMode: boolean;

  @Column({ type: 'timestamp', nullable: true })
  vacationStartedAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  vacationRequestedAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  vacationEndedAt: Date | null;

  @Column({ type: 'int', default: 0 })
  deletionMark: number;

  @Column({ type: 'text', nullable: true })
  refreshToken: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
