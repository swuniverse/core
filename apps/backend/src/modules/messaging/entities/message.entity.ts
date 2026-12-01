import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  Index,
} from 'typeorm';
import { MessageTargetKind } from '@swuniverse/shared';
import { User } from '../../auth/user.entity';
import { UserMessageFolder } from './user-message-folder.entity';
import { MessageFolder } from '../message-folder';

@Entity('messages')
@Index(['recipientId', 'isRead'])
@Index(['senderId'])
@Index('UQ_messages_delivery_key', ['deliveryKey'], {
  unique: true,
  where: '"deliveryKey" IS NOT NULL',
})
export class Message {
  @PrimaryGeneratedColumn()
  id: number;

  /** `null` once the sender's account was deleted (sh-AP-05b). */
  @Column({ type: 'int', nullable: true })
  senderId: number | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'senderId' })
  sender: User | null;

  @Column()
  recipientId: number;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'recipientId' })
  recipient: User;

  @Column({ type: 'text' })
  body: string;

  @Column({ default: false })
  isRead: boolean;

  @Column({ default: false })
  isSystem: boolean;

  /** Durable classification for received messages; sent messages are OUTBOX. */
  @Column({ type: 'varchar', length: 16, default: MessageFolder.PERSONAL })
  folder: MessageFolder;

  @Column({ type: 'int', nullable: true })
  userFolderId: number | null;

  @ManyToOne(() => UserMessageFolder, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'userFolderId' })
  userFolder: UserMessageFolder | null;

  /** Optional idempotency token for durable system-message delivery. */
  @Column({ type: 'varchar', length: 100, nullable: true })
  deliveryKey: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  originKind: string | null;

  /** Stable identifier of the durable event that originated this message. */
  @Column({ type: 'integer', nullable: true })
  originEventId: number | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  originEventType: string | null;

  @Column({ type: 'varchar', length: 16, nullable: true })
  originSeverity: string | null;

  @Column({ type: 'integer', nullable: true })
  originColonyId: number | null;

  @Column({ type: 'jsonb', nullable: true })
  originPayload: Record<string, unknown> | null;

  @Column({ type: 'bigint', nullable: true })
  originTickId: number | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  targetKind: MessageTargetKind | null;

  @Column({ type: 'integer', nullable: true })
  targetId: number | null;

  /** See `MessageTarget.parentId`. */
  @Column({ type: 'integer', nullable: true })
  targetParentId: number | null;

  @Column({ default: false })
  deletedBySender: boolean;

  @Column({ default: false })
  deletedByRecipient: boolean;

  @CreateDateColumn()
  createdAt: Date;
}
