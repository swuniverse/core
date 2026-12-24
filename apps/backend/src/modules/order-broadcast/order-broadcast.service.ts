import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { WsEventType, type Faction } from '@swuniverse/shared';
import { User } from '../auth/user.entity';
import { MessageFolder } from '../messaging/message-folder';
import { MessagingService } from '../messaging/messaging.service';
import { GameGateway } from '../websocket/game.gateway';
import { OrderBroadcast } from './entities/order-broadcast.entity';
import { OrderBroadcastAck } from './entities/order-broadcast-ack.entity';

export interface OrderBroadcastDto {
  id: number;
  message: string;
  createdAt: string;
  senderNpcKey: string | null;
}

@Injectable()
export class OrderBroadcastService {
  constructor(
    @InjectRepository(OrderBroadcast)
    private readonly broadcasts: Repository<OrderBroadcast>,
    @InjectRepository(OrderBroadcastAck)
    private readonly acks: Repository<OrderBroadcastAck>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly gateway: GameGateway,
    private readonly messaging: MessagingService,
  ) {}

  /**
   * Without `targetUserId` the order goes to every player, otherwise to that player only.
   * Callers inside a transaction must pass its `manager`: the insert needs a key lock on the target user.
   */
  async send(
    message: string,
    targetUserId: number | null = null,
    targetFaction: Faction | null = null,
    senderNpcKey: string | null = null,
    manager?: EntityManager,
  ): Promise<OrderBroadcastDto> {
    const broadcasts = manager?.getRepository(OrderBroadcast) ?? this.broadcasts;
    const saved = await broadcasts.save(
      broadcasts.create({
        message: message.trim(),
        targetUserId,
        targetFaction,
        senderNpcKey,
      }),
    );
    const dto = this.toDto(saved);
    // Online-Spieler sofort benachrichtigen; alle anderen holen sie beim Login ab.
    if (targetUserId == null && targetFaction) {
      const members = await this.users.find({
        where: { faction: targetFaction },
        select: { id: true },
      });
      for (const member of members)
        this.gateway.emitToUser(member.id, WsEventType.ORDER_BROADCAST, dto);
    } else if (targetUserId == null) {
      this.gateway.emitToAll(WsEventType.ORDER_BROADCAST, dto);
    } else {
      this.gateway.emitToUser(targetUserId, WsEventType.ORDER_BROADCAST, dto);
    }
    return dto;
  }

  /** Unbestätigte Nachrichten, die nach der Registrierung des Spielers gesendet wurden. Neueste zuerst. */
  async listPending(userId: number): Promise<OrderBroadcastDto[]> {
    const rows = await this.broadcasts
      .createQueryBuilder('b')
      .innerJoin('users', 'u', 'u.id = :userId', { userId })
      .where('b."createdAt" >= u."createdAt"')
      .andWhere('(b."targetUserId" IS NULL OR b."targetUserId" = :userId)', {
        userId,
      })
      .andWhere('(b."targetFaction" IS NULL OR b."targetFaction" = u.faction)')
      .andWhere(
        `NOT EXISTS (SELECT 1 FROM order_broadcast_acks a WHERE a."broadcastId" = b.id AND a."userId" = :userId)`,
        { userId },
      )
      .orderBy('b.id', 'DESC')
      .getMany();
    return rows.map((row) => this.toDto(row));
  }

  async acknowledge(userId: number, ids: number[]): Promise<void> {
    if (!ids.length) return;
    await this.acks
      .createQueryBuilder()
      .insert()
      .values(ids.map((broadcastId) => ({ broadcastId, userId })))
      .orIgnore()
      .execute();
    await this.archive(userId, ids);
  }

  /**
   * Keeps every order the player has seen readable in the system messages. Only orders that were
   * addressed to this player are archived; the delivery key makes repeated acknowledgements harmless.
   */
  private async archive(userId: number, ids: number[]): Promise<void> {
    const rows = await this.broadcasts
      .createQueryBuilder('b')
      .innerJoin('users', 'u', 'u.id = :userId', { userId })
      .where('b.id IN (:...ids)', { ids })
      .andWhere('(b."targetUserId" IS NULL OR b."targetUserId" = :userId)', {
        userId,
      })
      .andWhere('(b."targetFaction" IS NULL OR b."targetFaction" = u.faction)')
      .orderBy('b.id', 'ASC')
      .getMany();
    for (const row of rows)
      await this.messaging.sendSystem(
        userId,
        `Order 66:\n${row.message}`,
        `order-broadcast:${row.id}:${userId}`,
        MessageFolder.SYSTEM,
        undefined,
        true,
      );
  }

  private toDto(row: OrderBroadcast): OrderBroadcastDto {
    return {
      id: row.id,
      message: row.message,
      createdAt: row.createdAt.toISOString(),
      senderNpcKey: row.senderNpcKey ?? null,
    };
  }
}
