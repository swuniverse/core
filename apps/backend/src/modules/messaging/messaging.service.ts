import { NpcKey } from '../auth/npc-account.service';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type MessageTarget, WsEventType } from '@swuniverse/shared';
import { EntityManager, IsNull, Repository } from 'typeorm';

import { User } from '../auth/user.entity';
import { withDeletedAuthor } from '../account-deletion/deleted-player';
import { PRIVATE_MESSAGES_EVENT } from '../statistics/statistic-events';
import { StatisticsService } from '../statistics/statistics.service';
import { GameGateway } from '../websocket/game.gateway';
import { UserSettingsReader } from '../settings/user-settings-reader';
import { PrivateMessageNotificationService } from './private-message-notification.service';
import { Message } from './entities/message.entity';
import {
  IncomingMessageFolder,
  MessageFolder,
  MESSAGE_FOLDERS,
} from './message-folder';
import {
  FOLDER_PAGE_SIZE,
  presentReceivedPage,
  publicMessage,
} from './folder-page';

export interface TransactionalNotifications {
  manager: EntityManager;
  afterCommit: Array<() => void>;
}

@Injectable()
export class MessagingService {
  private ignoreCheck: (
    recipientId: number,
    senderId: number,
  ) => Promise<boolean> = async () => false;

  constructor(
    @InjectRepository(Message)
    private readonly messageRepo: Repository<Message>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly statisticsService: StatisticsService,
    private readonly gateway: GameGateway,
    private readonly settingsReader: UserSettingsReader,
    @Optional()
    private readonly pmNotification?: PrivateMessageNotificationService,
  ) {}

  setIgnoreCheck(
    ignoreCheck: (recipientId: number, senderId: number) => Promise<boolean>,
  ): void {
    this.ignoreCheck = ignoreCheck;
  }

  async getInbox(userId: number, page = 1, limit = 20) {
    const [data, total] = await this.messageRepo.findAndCount({
      where: { recipientId: userId, deletedByRecipient: false },
      relations: ['sender'],
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return {
      data: withDeletedAuthor(data, 'sender', 'senderId').map(publicMessage),
      total,
      page,
      limit,
    };
  }

  async getFolder(
    userId: number,
    folder: MessageFolder,
    page = 1,
    limit = FOLDER_PAGE_SIZE,
  ) {
    const normalizedPage = Math.max(1, page);
    if (folder === MessageFolder.OUTBOX) {
      return this.getSent(userId, normalizedPage, limit);
    }

    const [data, total] = await this.messageRepo.findAndCount({
      where: {
        recipientId: userId,
        folder: folder as IncomingMessageFolder,
        ...(folder === MessageFolder.PERSONAL ? { userFolderId: IsNull() } : {}),
        deletedByRecipient: false,
      },
      relations: ['sender'],
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: (normalizedPage - 1) * limit,
      take: limit,
    });

    return {
      data: await presentReceivedPage(this.messageRepo.manager, userId, data),
      total,
      page: normalizedPage,
      limit,
    };
  }

  async getFolderSummary(userId: number) {
    const received = await this.messageRepo
      .createQueryBuilder('message')
      .select('message.folder', 'folder')
      .addSelect('COUNT(*)', 'total')
      .addSelect('COUNT(*) FILTER (WHERE message."isRead" = false)', 'unread')
      .where('message."recipientId" = :userId', { userId })
      .andWhere('message."deletedByRecipient" = false')
      .groupBy('message.folder')
      .getRawMany<{ folder: MessageFolder; total: string; unread: string }>();
    const sent = await this.messageRepo
      .createQueryBuilder('message')
      .select('COUNT(*)', 'total')
      .where('message."senderId" = :userId', { userId })
      .andWhere('message."deletedBySender" = false')
      .getRawOne<{ total: string }>();
    const counts = new Map(
      received.map((row) => [
        row.folder,
        { total: Number(row.total), unread: Number(row.unread) },
      ]),
    );
    counts.set(MessageFolder.OUTBOX, {
      total: Number(sent?.total ?? 0),
      unread: 0,
    });

    return MESSAGE_FOLDERS.map((folder) => ({
      folder,
      ...(counts.get(folder) ?? { unread: 0, total: 0 }),
    }));
  }

  async getSent(userId: number, page = 1, limit = FOLDER_PAGE_SIZE) {
    const normalizedPage = Math.max(1, page);
    const [data, total] = await this.messageRepo.findAndCount({
      where: { senderId: userId, deletedBySender: false },
      relations: ['recipient'],
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: (normalizedPage - 1) * limit,
      take: limit,
    });

    const receiptSettings = await this.settingsReader.getManyBoolean(
      [userId, ...data.map((message) => message.recipientId)],
      'show_pm_read_receipt',
    );
    const senderEnabled = receiptSettings.get(userId) ?? true;
    const receipts = data.map(({ isRead, ...message }) => ({
      ...publicMessage(message),
      readReceipt:
        isRead &&
        senderEnabled &&
        (receiptSettings.get(message.recipientId) ?? true),
    }));

    return { data: receipts, total, page: normalizedPage, limit };
  }

  async getOne(messageId: number, userId: number) {
    const message = await this.messageRepo.findOne({
      where: [
        { id: messageId, recipientId: userId, deletedByRecipient: false },
        { id: messageId, senderId: userId, deletedBySender: false },
      ],
      relations: ['sender', 'recipient'],
    });
    if (!message) throw new NotFoundException('Message not found');

    if (message.recipientId === userId && !message.isRead) {
      message.isRead = true;
      await this.messageRepo.save(message);
    }

    return publicMessage(withDeletedAuthor([message], 'sender', 'senderId')[0]);
  }

  async getCorrespondence(userId: number, partnerId: number, limit = 10) {
    const messages = await this.messageRepo.find({
      where: [
        {
          senderId: partnerId,
          recipientId: userId,
          folder: MessageFolder.PERSONAL,
          isSystem: false,
          deletedByRecipient: false,
        },
        {
          senderId: userId,
          recipientId: partnerId,
          folder: MessageFolder.PERSONAL,
          isSystem: false,
          deletedBySender: false,
        },
      ],
      relations: ['sender'],
      order: { createdAt: 'DESC', id: 'DESC' },
      take: Math.min(Math.max(1, limit), 10),
    });
    return messages.map(publicMessage);
  }

  async getConversations(userId: number, page = 1, limit = 20) {
    const normalizedPage = Math.max(1, page);
    const normalizedLimit = Math.min(Math.max(1, limit), 20);
    const visibleMessages = this.messageRepo
      .createQueryBuilder('message')
      .where(
        '(message."senderId" = :userId AND message."deletedBySender" = false) OR (message."recipientId" = :userId AND message."deletedByRecipient" = false)',
        { userId },
      )
      .andWhere('message.folder = :folder AND message."isSystem" = false', {
        folder: MessageFolder.PERSONAL,
      });
    const partnerId =
      'CASE WHEN message."senderId" = :userId THEN message."recipientId" ELSE message."senderId" END';
    const total = await visibleMessages
      .clone()
      .select(`COUNT(DISTINCT ${partnerId})`, 'total')
      .getRawOne<{ total: string }>();
    const rows = await visibleMessages
      .select(partnerId, 'partnerId')
      .addSelect('MAX(message."createdAt")', 'createdAt')
      .addSelect(
        'COUNT(*) FILTER (WHERE message."recipientId" = :userId AND message."isRead" = false)',
        'unread',
      )
      .groupBy(partnerId)
      .orderBy('MAX(message."createdAt")', 'DESC')
      .offset((normalizedPage - 1) * normalizedLimit)
      .limit(normalizedLimit)
      .getRawMany<{ partnerId: string; createdAt: Date; unread: string }>();
    const partnerIds = rows.map((row) => Number(row.partnerId));
    const lastMessages = await Promise.all(
      partnerIds.map((partnerId) =>
        this.messageRepo
          .createQueryBuilder('message')
          .where(
            '(message."senderId" = :userId AND message."recipientId" = :partnerId AND message."deletedBySender" = false) OR (message."recipientId" = :userId AND message."senderId" = :partnerId AND message."deletedByRecipient" = false)',
            { userId, partnerId },
          )
          .andWhere('message.folder = :folder AND message."isSystem" = false', {
            folder: MessageFolder.PERSONAL,
          })
          .orderBy('message."createdAt"', 'DESC')
          .getOne(),
      ),
    );
    const partners = await this.userRepo.findByIds(partnerIds);
    const partnerById = new Map(
      partners.map((partner) => [partner.id, partner]),
    );
    return {
      data: rows.flatMap((row, index) => {
        const partner = partnerById.get(Number(row.partnerId));
        const message = lastMessages[index];
        if (!partner || !message) return [];
        return [
          {
            partnerId: partner.id,
            partner: {
              username: partner.username,
              avatar: partner.avatar,
              faction: partner.faction,
            },
            body: message.body.slice(0, 255),
            createdAt: message.createdAt,
            unread: Number(row.unread),
          },
        ];
      }),
      total: Number(total?.total ?? 0),
      page: normalizedPage,
      limit: normalizedLimit,
    };
  }

  async send(
    senderId: number,
    recipientId: number,
    body: string,
  ): Promise<Message> {
    if (senderId === recipientId) {
      throw new BadRequestException('Du kannst Dir keine Nachricht schicken');
    }
    const recipient = await this.userRepo.findOneBy({ id: recipientId });
    if (!recipient || recipient.npcKey === NpcKey.NOONE) {
      throw new NotFoundException('Dieser Siedler existiert nicht');
    }
    if (await this.ignoreCheck(recipientId, senderId)) {
      throw new ForbiddenException('Der Siedler ignoriert Dich');
    }

    const message = this.messageRepo.create({
      senderId,
      recipientId,
      body: body.trim(),
      folder: MessageFolder.PERSONAL,
    });
    const saved = await this.messageRepo.save(message);
    this.notifyRecipient(recipientId, MessageFolder.PERSONAL);
    void this.pmNotification?.notify(senderId, recipientId, saved.body);
    await this.statisticsService.countEvent(PRIVATE_MESSAGES_EVENT);
    return saved;
  }

  async sendNpcTrade(
    senderId: number,
    recipientId: number,
    body: string,
  ): Promise<Message> {
    const [sender, recipient] = await Promise.all([
      this.userRepo.findOneBy({ id: senderId }),
      this.userRepo.findOneBy({ id: recipientId }),
    ]);
    if (!sender?.isNpc) throw new BadRequestException('Invalid NPC sender');
    if (!recipient)
      throw new NotFoundException('Dieser Siedler existiert nicht');
    return this.messageRepo.save(
      this.messageRepo.create({
        senderId,
        recipientId,
          body: body.trim(),
        folder: MessageFolder.TRADE,
      }),
    );
  }

  /**
   * STU `PrivateMessageSender::send` for game events in a player's name (e.g.
   * combat): no ignore check, nothing to oneself. The sender's outbox lists the
   * row through `senderId`, which is SWU's form of STU's PMOUT copy.
   */
  async sendFromPlayer(
    senderId: number,
    recipientId: number,
    body: string,
    folder: IncomingMessageFolder,
    target?: MessageTarget,
  ): Promise<void> {
    if (senderId === recipientId) return;
    // STU sends such PMs to USER_NOONE into the void: "Niemand" owns the escape pods.
    if (await this.userRepo.existsBy({ id: recipientId, npcKey: NpcKey.NOONE })) return;
    await this.messageRepo.save(
      this.messageRepo.create({
        senderId,
        recipientId,
        body,
        isSystem: false,
        folder,
        targetKind: target?.kind ?? null,
        targetId: target?.id ?? null,
        targetParentId: target?.parentId ?? null,
      }),
    );
    this.notifyRecipient(recipientId, folder);
  }

  async sendSystem(
    recipientId: number,
    body: string,
    deliveryKey?: string,
    folder: MessageFolder = MessageFolder.SYSTEM,
    target?: MessageTarget,
    markRead = false,
    transaction?: TransactionalNotifications,
  ): Promise<Message> {
    const repository =
      transaction?.manager.getRepository(Message) ?? this.messageRepo;
    const notify = () => this.notifyRecipient(recipientId, folder);
    const scheduleNotification = () => {
      if (transaction) transaction.afterCommit.push(notify);
      else notify();
    };
    if (!deliveryKey) {
      const message = repository.create({
        senderId: recipientId,
        recipientId,
        body,
        isRead: markRead,
        isSystem: true,
        folder,
        targetKind: target?.kind ?? null,
        targetId: target?.id ?? null,
        targetParentId: target?.parentId ?? null,
      });
      const saved = await repository.save(message);
      scheduleNotification();
      return saved;
    }

    const inserted = await repository
      .createQueryBuilder()
      .insert()
      .into(Message)
      .values({
        senderId: recipientId,
        recipientId,
        body,
        isRead: markRead,
        isSystem: true,
        folder,
        deliveryKey,
        targetKind: target?.kind ?? null,
        targetId: target?.id ?? null,
        targetParentId: target?.parentId ?? null,
      })
      .orIgnore()
      .returning('*')
      .execute();
    const insertedId = inserted.identifiers[0]?.id as number | undefined;
    if (insertedId !== undefined) {
      const message = await repository.findOneBy({ id: insertedId });
      if (message) {
        scheduleNotification();
        return message;
      }
    }
    const existing = await repository.findOneBy({ deliveryKey });
    if (!existing)
      throw new Error('System message delivery key was not persisted');
    return existing;
  }

  /**
   * Idempotent system message to many players: each recipient's delivery key
   * is inserted at most once. Returns the recipients that were new.
   */
  async sendSystemToMany(
    recipientIds: number[],
    body: string,
    deliveryKey: (recipientId: number) => string,
  ): Promise<number[]> {
    const delivered: number[] = [];
    for (let start = 0; start < recipientIds.length; start += 500) {
      const chunk = recipientIds.slice(start, start + 500);
      if (chunk.length === 0) continue;
      const result = await this.messageRepo
        .createQueryBuilder()
        .insert()
        .into(Message)
        .values(
          chunk.map((recipientId) => ({
            senderId: recipientId,
            recipientId,
            body,
            isSystem: true,
            folder: MessageFolder.SYSTEM,
            deliveryKey: deliveryKey(recipientId),
          })),
        )
        .orIgnore()
        .returning(['recipientId'])
        .execute();
      for (const row of result.raw as Array<{ recipientId: number }>) {
        delivered.push(row.recipientId);
        this.notifyRecipient(row.recipientId, MessageFolder.SYSTEM);
      }
    }
    return delivered;
  }

  private notifyRecipient(recipientId: number, folder: MessageFolder): void {
    this.gateway.emitToUser(recipientId, WsEventType.MESSAGE_RECEIVED, {
      folder,
    });
  }

  async getUnreadCount(userId: number): Promise<number> {
    return this.messageRepo.count({
      where: { recipientId: userId, isRead: false, deletedByRecipient: false },
    });
  }

  async bulkDelete(userId: number, ids: number[]) {
    const messageIds = [...new Set(ids)];
    const result = await this.messageRepo
      .createQueryBuilder()
      .update(Message)
      .set({ deletedByRecipient: true })
      .where('id IN (:...messageIds)', { messageIds })
      .andWhere('"recipientId" = :userId', { userId })
      .andWhere('"deletedByRecipient" = false')
      .execute();

    return { affected: result.affected ?? 0 };
  }

  async markFolderRead(userId: number, folder: IncomingMessageFolder) {
    const result = await this.messageRepo
      .createQueryBuilder()
      .update(Message)
      .set({ isRead: true })
      .where('"recipientId" = :userId', { userId })
      .andWhere('folder = :folder', { folder })
      .andWhere('"deletedByRecipient" = false')
      .andWhere('"isRead" = false')
      .execute();

    return { affected: result.affected ?? 0 };
  }

  async emptyFolder(userId: number, folder: IncomingMessageFolder) {
    const result = await this.messageRepo
      .createQueryBuilder()
      .update(Message)
      .set({ deletedByRecipient: true })
      .where('"recipientId" = :userId', { userId })
      .andWhere('folder = :folder', { folder })
      .andWhere('"deletedByRecipient" = false')
      .execute();

    return { affected: result.affected ?? 0 };
  }

  async delete(messageId: number, userId: number): Promise<void> {
    const message = await this.messageRepo.findOne({
      where: [
        { id: messageId, recipientId: userId },
        { id: messageId, senderId: userId },
      ],
    });
    if (!message) throw new NotFoundException('Message not found');

    if (message.recipientId === userId) {
      message.deletedByRecipient = true;
    }
    if (message.senderId === userId) {
      message.deletedBySender = true;
    }

    await this.messageRepo.save(message);
  }
}
