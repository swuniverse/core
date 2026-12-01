import type { AllianceTransactionHandle } from './alliance-context-cleanup';
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  ILike,
  In,
  IsNull,
  Not,
  QueryFailedError,
} from 'typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import {
  AlliancePermission,
  AllianceRelationshipType,
  AllianceRole,
  DiplomacyPartyType,
  Faction,
} from '@swuniverse/shared';
import { User } from '../auth/user.entity';
import { FactionEntity } from '../faction/entities/faction.entity';
import { Alliance } from './entities/alliance.entity';
import { AllianceMembership } from './entities/alliance-membership.entity';
import { AllianceRoleEntity } from './entities/alliance-role.entity';
import { AllianceMemberRole } from './entities/alliance-member-role.entity';
import { STANDARD_ALLIANCE_ROLES } from './alliance.constants';
import { AllianceApplication } from './entities/alliance-application.entity';
import { AllianceRelationship } from './entities/alliance-relationship.entity';
import { AllianceRelationshipProposal } from './entities/alliance-relationship-proposal.entity';
import { AllianceRelationshipChangeProposal } from './entities/alliance-relationship-change-proposal.entity';
import { DiplomacyParty } from './entities/diplomacy-party.entity';
import { AllianceChronicleEntry } from './entities/alliance-chronicle-entry.entity';
import { AllianceDiplomacyChronicleEntry } from './entities/alliance-diplomacy-chronicle-entry.entity';
import { AllianceAssetDeletion } from './entities/alliance-asset-deletion.entity';
import { AllianceDiplomacyNotification } from './entities/alliance-diplomacy-notification.entity';
import {
  AllianceConstraint,
  AllianceConstraintViolation,
  AllianceChronicleEntryRecord,
  AllianceDiplomacyChronicleEntryRecord,
  AllianceAssetDeletionRecord,
  AllianceDiplomacyNotificationRecord,
  AlliancePatch,
  AllianceRecord,
  AllianceRoleRecord,
  AllianceRelationshipChangeProposalRecord,
  AllianceRelationshipProposalRecord,
  AllianceRelationshipRecord,
  AllianceStore,
  ApplicationRecord,
  FactionRecord,
  MembershipRecord,
  NewDiplomacyChronicleEntry,
  PlayerRecord,
  ProposalParties,
  chronicleEntryParties,
  proposalParties,
  relationshipRecordOf,
} from './alliance.store';
import {
  allianceParty,
  playerParty,
  toPartyRef,
  type PartyInput,
  type PartyRef,
} from './diplomacy-party';

const CONSTRAINTS: Record<string, AllianceConstraint> = {
  UQ_alliances_name_lower: 'alliance_name',
  UQ_alliance_memberships_user: 'membership_user',
  UQ_alliance_member_roles_founder: 'alliance_president',
  UQ_alliance_applications_alliance_user: 'application',
  UQ_alliance_relationship_proposals_pair: 'relationship_proposal',
  UQ_alliance_relationship_change_proposals_relationship:
    'relationship_change_proposal',
};

const UNIQUE_VIOLATION = '23505';
function constraintViolation(
  error: unknown,
): AllianceConstraintViolation | null {
  if (!(error instanceof QueryFailedError)) return null;
  const driverError = error.driverError as {
    code?: string;
    constraint?: string;
  };
  const constraint = driverError.constraint
    ? CONSTRAINTS[driverError.constraint]
    : undefined;
  if (driverError.code === UNIQUE_VIOLATION && constraint) {
    return new AllianceConstraintViolation(constraint);
  }
  return null;
}

function translateConstraintError(error: unknown): never {
  throw constraintViolation(error) ?? error;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function toPlayer(user: User): PlayerRecord {
  return {
    id: user.id,
    name: user.displayName || user.username,
    avatar: user.avatar,
    faction: user.faction,
    factionId: user.factionId,
    isNpc: user.isNpc,
    lastActiveAt: user.lastActiveAt,
  };
}

function toAlliance(alliance: Alliance): AllianceRecord {
  return {
    id: alliance.id,
    name: alliance.name,
    description: alliance.description,
    homepage: alliance.homepage,
    color: alliance.color,
    factionId: alliance.factionId,
    acceptsApplications: alliance.acceptsApplications,
    bannerKey: alliance.bannerKey,
    bannerUpdatedAt: alliance.bannerUpdatedAt,
    foundedAt: alliance.foundedAt,
  };
}

function toRole(role: AllianceRoleEntity): AllianceRoleRecord {
  return {
    id: role.id,
    allianceId: role.allianceId,
    title: role.title,
    sort: role.sort,
    permissions: [...role.permissions],
  };
}

const byRoleOrder = (a: AllianceRoleRecord, b: AllianceRoleRecord) =>
  a.sort - b.sort || a.id - b.id;

function toApplication(application: AllianceApplication): ApplicationRecord {
  return {
    id: application.id,
    allianceId: application.allianceId,
    userId: application.userId,
    createdAt: application.createdAt,
  };
}

function partyRefOf(party: DiplomacyParty): PartyRef {
  if (party.allianceId !== null) return allianceParty(party.allianceId);
  if (party.userId !== null) return playerParty(party.userId);
  throw new Error('Diplomacy party has neither alliance nor user');
}

function chronicleParty(type: DiplomacyPartyType, id: number): PartyRef {
  return { type, id };
}

function toChronicleEntry(
  entry: AllianceDiplomacyChronicleEntry,
): AllianceDiplomacyChronicleEntryRecord {
  return {
    id: entry.id,
    eventType: entry.eventType,
    actorUserId: entry.actorUserId,
    actorName: entry.actorName,
    firstParty: chronicleParty(entry.firstPartyType, entry.firstAllianceId),
    firstPartyName: entry.firstAllianceName,
    secondParty: chronicleParty(entry.secondPartyType, entry.secondAllianceId),
    secondPartyName: entry.secondAllianceName,
    relationshipType: entry.relationshipType,
    lordParty:
      entry.lordAllianceId === null
        ? null
        : chronicleParty(entry.lordPartyType, entry.lordAllianceId),
    vassalParty:
      entry.vassalAllianceId === null
        ? null
        : chronicleParty(entry.vassalPartyType, entry.vassalAllianceId),
    endReason: entry.endReason,
    occurredAt: entry.occurredAt,
  };
}

function toAllianceChronicleEntry(
  entry: AllianceChronicleEntry,
): AllianceChronicleEntryRecord {
  return {
    id: entry.id,
    allianceId: entry.allianceId,
    eventType: entry.eventType,
    actorUserId: entry.actorUserId,
    actorName: entry.actorName,
    subjectUserId: entry.subjectUserId,
    subjectName: entry.subjectName,
    metadata: entry.metadata,
    occurredAt: entry.occurredAt,
  };
}

function toNotification(
  notification: AllianceDiplomacyNotification,
): AllianceDiplomacyNotificationRecord {
  return {
    id: notification.id,
    recipientUserId: notification.recipientUserId,
    body: notification.body,
    deliveryKey: notification.deliveryKey,
    createdAt: notification.createdAt,
    deliveredAt: notification.deliveredAt,
    leaseToken: notification.leaseToken,
  };
}

function toAssetDeletion(
  task: AllianceAssetDeletion,
): AllianceAssetDeletionRecord {
  return {
    id: task.id,
    assetKey: task.assetKey,
    attempts: task.attempts,
    nextAttemptAt: task.nextAttemptAt,
  };
}

function toRelationship(
  relationship: AllianceRelationship,
): AllianceRelationshipRecord {
  return relationshipRecordOf({
    id: relationship.id,
    firstParty: partyRefOf(relationship.firstParty),
    secondParty: partyRefOf(relationship.secondParty),
    type: relationship.type,
    startedAt: relationship.startedAt,
    endedAt: relationship.endedAt,
    contract: relationship.contract,
    treatAsFriend: relationship.treatAsFriend,
    shareLivePositions: relationship.shareLivePositions,
    lordParty: relationship.lordParty
      ? partyRefOf(relationship.lordParty)
      : null,
    vassalParty: relationship.vassalParty
      ? partyRefOf(relationship.vassalParty)
      : null,
  });
}

function toProposal(
  proposal: AllianceRelationshipProposal,
): AllianceRelationshipProposalRecord {
  return {
    id: proposal.id,
    firstParty: partyRefOf(proposal.firstParty),
    secondParty: partyRefOf(proposal.secondParty),
    senderParty: partyRefOf(proposal.senderParty),
    recipientParty: partyRefOf(proposal.recipientParty),
    type: proposal.type,
    contract: proposal.contract,
    treatAsFriend: proposal.treatAsFriend,
    shareLivePositions: proposal.shareLivePositions,
    createdAt: proposal.createdAt,
  };
}

function toChangeProposal(
  proposal: AllianceRelationshipChangeProposal,
): AllianceRelationshipChangeProposalRecord {
  return {
    id: proposal.id,
    relationshipId: proposal.relationshipId,
    senderParty: partyRefOf(proposal.senderParty),
    recipientParty: partyRefOf(proposal.recipientParty),
    contract: proposal.contract,
    treatAsFriend: proposal.treatAsFriend,
    shareLivePositions: proposal.shareLivePositions,
    createdAt: proposal.createdAt,
  };
}

class TypeOrmAllianceStoreSession implements AllianceStore {
  constructor(
    protected readonly manager: EntityManager,
    private readonly inTransaction: boolean,
  ) {}

  async transaction<T>(work: (store: AllianceStore) => Promise<T>): Promise<T> {
    if (this.inTransaction) return work(this);
    return this.manager.transaction((manager) =>
      work(new TypeOrmAllianceStoreSession(manager, true)),
    );
  }

  transactionHandle(): AllianceTransactionHandle {
    return this.manager;
  }

  async lockAlliance(id: number) {
    const alliance = await this.manager.findOne(Alliance, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    return alliance ? toAlliance(alliance) : null;
  }

  async findPlayer(id: number) {
    const user = await this.manager.findOneBy(User, { id });
    return user ? toPlayer(user) : null;
  }

  async findPlayers(ids: number[]) {
    if (!ids.length) return [];
    const users = await this.manager.findBy(User, { id: In(ids) });
    return users.map(toPlayer);
  }

  async searchSettlers(criteria: {
    factionId: number;
    excludeUserId: number;
    query: string;
    afterId: number;
    limit: number;
  }) {
    const name = `COALESCE(NULLIF(u."displayName", ''), u.username)`;
    const query = this.manager
      .createQueryBuilder(User, 'u')
      .select(['u.id', 'u.username', 'u.displayName'])
      .where('u.factionId = :factionId', { factionId: criteria.factionId })
      .andWhere('u.id != :excludeUserId', {
        excludeUserId: criteria.excludeUserId,
      })
      .andWhere('u.id > :afterId', { afterId: criteria.afterId })
      .andWhere(
        'NOT EXISTS (SELECT 1 FROM alliance_memberships membership WHERE membership."userId" = u.id)',
      );
    if (criteria.query) {
      query.andWhere(`${name} ILIKE :pattern`, {
        pattern: `%${escapeLike(criteria.query)}%`,
      });
    }
    const users = await query
      .orderBy('u.id', 'ASC')
      .limit(criteria.limit)
      .getMany();
    return users.map((user) => ({ id: user.id, name: toPlayer(user).name }));
  }

  async listFactions(): Promise<FactionRecord[]> {
    const factions = await this.manager.find(FactionEntity, {
      order: { id: 'ASC' },
    });
    return factions.map((f) => ({
      id: f.id,
      key: f.key as Faction,
      name: f.name,
      color: f.colorPrimary,
    }));
  }

  async findAlliance(id: number) {
    const alliance = await this.manager.findOneBy(Alliance, { id });
    return alliance ? toAlliance(alliance) : null;
  }

  async listAlliances() {
    const alliances = await this.manager.find(Alliance, {
      order: { id: 'ASC' },
    });
    return alliances.map(toAlliance);
  }

  /**
   * Resolves parties to their persistence rows, ordered by row ID and (inside
   * a transaction) locked in that order so concurrent writers on the same
   * pair serialize without deadlocking. With `create`, missing player
   * parties are created first; concurrent creators converge on one row.
   */
  private async partyRows(
    refs: PartyRef[],
    { create }: { create: boolean },
  ): Promise<Map<string, DiplomacyParty>> {
    const unique = [
      ...new Map(refs.map((ref) => [`${ref.type}:${ref.id}`, ref])).values(),
    ];
    const players = unique.filter(
      (ref) => ref.type === DiplomacyPartyType.PLAYER,
    );
    const alliances = unique.filter(
      (ref) => ref.type === DiplomacyPartyType.ALLIANCE,
    );
    if (create) {
      for (const ref of players) {
        await this.manager.query(
          'INSERT INTO "diplomacy_parties" ("userId") VALUES ($1) ON CONFLICT ("userId") WHERE "userId" IS NOT NULL DO NOTHING',
          [ref.id],
        );
      }
    }
    const query = this.manager
      .createQueryBuilder(DiplomacyParty, 'party')
      .where('1 = 0');
    if (alliances.length) {
      query.orWhere('party.allianceId IN (:...allianceIds)', {
        allianceIds: alliances.map((ref) => ref.id),
      });
    }
    if (players.length) {
      query.orWhere('party.userId IN (:...userIds)', {
        userIds: players.map((ref) => ref.id),
      });
    }
    query.orderBy('party.id', 'ASC');
    if (this.inTransaction) query.setLock('pessimistic_write');
    const rows = await query.getMany();
    return new Map(
      rows.map((row) => {
        const ref = partyRefOf(row);
        return [`${ref.type}:${ref.id}`, row];
      }),
    );
  }

  private requiredParty(
    rows: Map<string, DiplomacyParty>,
    ref: PartyRef,
  ): DiplomacyParty {
    const row = rows.get(`${ref.type}:${ref.id}`);
    if (!row) throw new Error('Diplomacy parties are missing');
    return row;
  }

  /** SQL condition: the party row aliased `alias` is `ref`. */
  private partyCondition(alias: string, ref: PartyRef, parameter: string) {
    return {
      sql:
        ref.type === DiplomacyPartyType.ALLIANCE
          ? `${alias}.allianceId = :${parameter}`
          : `${alias}.userId = :${parameter}`,
      parameters: { [parameter]: ref.id },
    };
  }

  async listActiveRelationships(partyInput: PartyInput) {
    const ref = toPartyRef(partyInput);
    const first = this.partyCondition('firstParty', ref, 'id');
    const second = this.partyCondition('secondParty', ref, 'id');
    const relationships = await this.manager
      .createQueryBuilder(AllianceRelationship, 'relationship')
      .innerJoinAndSelect('relationship.firstParty', 'firstParty')
      .innerJoinAndSelect('relationship.secondParty', 'secondParty')
      .leftJoinAndSelect('relationship.lordParty', 'lordParty')
      .leftJoinAndSelect('relationship.vassalParty', 'vassalParty')
      .where('relationship.endedAt IS NULL')
      .andWhere(`(${first.sql} OR ${second.sql})`, first.parameters)
      .orderBy('relationship.startedAt', 'DESC')
      .addOrderBy('relationship.id', 'DESC')
      .getMany();
    return relationships.map(toRelationship);
  }

  async listActiveAllianceRelationships() {
    const relationships = await this.manager
      .createQueryBuilder(AllianceRelationship, 'relationship')
      .innerJoinAndSelect('relationship.firstParty', 'firstParty')
      .innerJoinAndSelect('relationship.secondParty', 'secondParty')
      .leftJoinAndSelect('relationship.lordParty', 'lordParty')
      .leftJoinAndSelect('relationship.vassalParty', 'vassalParty')
      .where('relationship.endedAt IS NULL')
      .andWhere('firstParty.allianceId IS NOT NULL')
      .andWhere('secondParty.allianceId IS NOT NULL')
      .orderBy('relationship.id', 'ASC')
      .getMany();
    return relationships.map(toRelationship);
  }

  async findActiveRelationship(id: number) {
    const relationship = await this.manager
      .createQueryBuilder(AllianceRelationship, 'relationship')
      .innerJoinAndSelect('relationship.firstParty', 'firstParty')
      .innerJoinAndSelect('relationship.secondParty', 'secondParty')
      .leftJoinAndSelect('relationship.lordParty', 'lordParty')
      .leftJoinAndSelect('relationship.vassalParty', 'vassalParty')
      .where('relationship.id = :id', { id })
      .andWhere('relationship.endedAt IS NULL')
      .getOne();
    return relationship ? toRelationship(relationship) : null;
  }

  async replaceRelationshipsWithWar(
    firstInput: PartyInput,
    secondInput: PartyInput,
  ) {
    const rows = await this.partyRows(
      [toPartyRef(firstInput), toPartyRef(secondInput)],
      { create: true },
    );
    const [firstParty, secondParty] = [
      this.requiredParty(rows, toPartyRef(firstInput)),
      this.requiredParty(rows, toPartyRef(secondInput)),
    ].sort((a, b) => a.id - b.id);
    await this.manager
      .createQueryBuilder()
      .update(AllianceRelationship)
      .set({ endedAt: () => 'CURRENT_TIMESTAMP' })
      .where('endedAt IS NULL')
      .andWhere('"firstPartyId" = :firstPartyId', {
        firstPartyId: firstParty.id,
      })
      .andWhere('"secondPartyId" = :secondPartyId', {
        secondPartyId: secondParty.id,
      })
      .execute();
    await this.manager.delete(AllianceRelationshipProposal, {
      firstPartyId: firstParty.id,
      secondPartyId: secondParty.id,
    });
    await this.manager
      .createQueryBuilder()
      .delete()
      .from(AllianceRelationshipChangeProposal)
      .where(
        '"relationshipId" IN (SELECT id FROM alliance_relationships WHERE "firstPartyId" = :firstPartyId AND "secondPartyId" = :secondPartyId)',
        { firstPartyId: firstParty.id, secondPartyId: secondParty.id },
      )
      .execute();
    await this.manager.insert(AllianceRelationship, {
      firstPartyId: firstParty.id,
      secondPartyId: secondParty.id,
      type: AllianceRelationshipType.WAR,
      contract: '',
      treatAsFriend: false,
      shareLivePositions: false,
      lordPartyId: null,
      vassalPartyId: null,
    });
  }

  async lockPlayerParty(userId: number) {
    await this.partyRows([playerParty(userId)], { create: true });
  }

  async endPlayerPartyDiplomacy(userId: number) {
    const ref = playerParty(userId);
    const rows = await this.partyRows([ref], { create: false });
    if (!rows.size) return { relationships: [], proposals: [] };
    const relationships = await this.listActiveRelationships(ref);
    const proposals = await this.listRelationshipProposals(ref);
    if (relationships.length) {
      const ids = relationships.map((relationship) => relationship.id);
      await this.manager.delete(AllianceRelationshipChangeProposal, {
        relationshipId: In(ids),
      });
      await this.manager
        .createQueryBuilder()
        .update(AllianceRelationship)
        .set({ endedAt: () => 'CURRENT_TIMESTAMP' })
        .where('id IN (:...ids)', { ids })
        .andWhere('endedAt IS NULL')
        .execute();
    }
    if (proposals.length) {
      await this.manager.delete(AllianceRelationshipProposal, {
        id: In(proposals.map((proposal) => proposal.id)),
      });
    }
    return { relationships, proposals };
  }

  async listRelationshipProposals(partyInput: PartyInput) {
    const ref = toPartyRef(partyInput);
    const sender = this.partyCondition('senderParty', ref, 'id');
    const recipient = this.partyCondition('recipientParty', ref, 'id');
    const proposals = await this.manager
      .createQueryBuilder(AllianceRelationshipProposal, 'proposal')
      .innerJoinAndSelect('proposal.firstParty', 'firstParty')
      .innerJoinAndSelect('proposal.secondParty', 'secondParty')
      .innerJoinAndSelect('proposal.senderParty', 'senderParty')
      .innerJoinAndSelect('proposal.recipientParty', 'recipientParty')
      .where(`(${sender.sql} OR ${recipient.sql})`, sender.parameters)
      .orderBy('proposal.createdAt', 'DESC')
      .addOrderBy('proposal.id', 'DESC')
      .getMany();
    return proposals.map(toProposal);
  }

  async findRelationshipProposal(id: number) {
    const proposal = await this.manager
      .createQueryBuilder(AllianceRelationshipProposal, 'proposal')
      .innerJoinAndSelect('proposal.firstParty', 'firstParty')
      .innerJoinAndSelect('proposal.secondParty', 'secondParty')
      .innerJoinAndSelect('proposal.senderParty', 'senderParty')
      .innerJoinAndSelect('proposal.recipientParty', 'recipientParty')
      .where('proposal.id = :id', { id })
      .getOne();
    return proposal ? toProposal(proposal) : null;
  }

  async insertRelationshipProposal(
    data: ProposalParties & {
      type: AllianceRelationshipType;
      contract: string;
      treatAsFriend: boolean;
      shareLivePositions: boolean;
    },
  ) {
    const { senderParty: sender, recipientParty: recipient } =
      proposalParties(data);
    const rows = await this.partyRows([sender, recipient], { create: true });
    const senderParty = this.requiredParty(rows, sender);
    const recipientParty = this.requiredParty(rows, recipient);
    const [firstParty, secondParty] = [senderParty, recipientParty].sort(
      (a, b) => a.id - b.id,
    );
    try {
      const result = await this.manager
        .createQueryBuilder()
        .insert()
        .into(AllianceRelationshipProposal)
        .values({
          firstPartyId: firstParty.id,
          secondPartyId: secondParty.id,
          senderPartyId: senderParty.id,
          recipientPartyId: recipientParty.id,
          type: data.type,
          contract: data.contract,
          treatAsFriend: data.treatAsFriend,
          shareLivePositions: data.shareLivePositions,
        })
        .returning('*')
        .execute();
      const proposal = await this.findRelationshipProposal(result.raw[0].id);
      if (!proposal)
        throw new Error('Alliance relationship proposal was not created');
      return proposal;
    } catch (error) {
      const violation = constraintViolation(error);
      if (violation) throw violation;
      throw error;
    }
  }

  async deleteRelationshipProposal(id: number) {
    const result = await this.manager.delete(AllianceRelationshipProposal, id);
    return (result.affected ?? 0) > 0;
  }

  async acceptRelationshipProposal(id: number) {
    const proposal = await this.manager
      .createQueryBuilder(AllianceRelationshipProposal, 'proposal')
      .innerJoinAndSelect('proposal.firstParty', 'firstParty')
      .innerJoinAndSelect('proposal.secondParty', 'secondParty')
      .innerJoinAndSelect('proposal.senderParty', 'senderParty')
      .innerJoinAndSelect('proposal.recipientParty', 'recipientParty')
      .where('proposal.id = :id', { id })
      .setLock('pessimistic_write')
      .getOne();
    if (!proposal) return null;
    await this.manager
      .createQueryBuilder(DiplomacyParty, 'party')
      .where('party.id IN (:...partyIds)', {
        partyIds: [proposal.firstPartyId, proposal.secondPartyId],
      })
      .orderBy('party.id', 'ASC')
      .setLock('pessimistic_write')
      .getMany();
    await this.manager
      .createQueryBuilder()
      .update(AllianceRelationship)
      .set({ endedAt: () => 'CURRENT_TIMESTAMP' })
      .where('endedAt IS NULL')
      .andWhere('"firstPartyId" = :firstPartyId', {
        firstPartyId: proposal.firstPartyId,
      })
      .andWhere('"secondPartyId" = :secondPartyId', {
        secondPartyId: proposal.secondPartyId,
      })
      .execute();
    const insert = await this.manager
      .createQueryBuilder()
      .insert()
      .into(AllianceRelationship)
      .values({
        firstPartyId: proposal.firstPartyId,
        secondPartyId: proposal.secondPartyId,
        type: proposal.type,
        contract: proposal.contract,
        treatAsFriend: proposal.treatAsFriend,
        shareLivePositions: proposal.shareLivePositions,
        lordPartyId:
          proposal.type === AllianceRelationshipType.VASSALAGE
            ? proposal.senderPartyId
            : null,
        vassalPartyId:
          proposal.type === AllianceRelationshipType.VASSALAGE
            ? proposal.recipientPartyId
            : null,
      })
      .returning('*')
      .execute();
    await this.manager.delete(AllianceRelationshipProposal, id);
    const relationship = await this.findActiveRelationship(insert.raw[0].id);
    if (!relationship)
      throw new Error('Alliance relationship proposal was not accepted');
    return relationship;
  }

  async listRelationshipChangeProposals(partyInput: PartyInput) {
    const ref = toPartyRef(partyInput);
    const sender = this.partyCondition('senderParty', ref, 'id');
    const recipient = this.partyCondition('recipientParty', ref, 'id');
    const proposals = await this.manager
      .createQueryBuilder(AllianceRelationshipChangeProposal, 'proposal')
      .innerJoinAndSelect('proposal.senderParty', 'senderParty')
      .innerJoinAndSelect('proposal.recipientParty', 'recipientParty')
      .where(`(${sender.sql} OR ${recipient.sql})`, sender.parameters)
      .orderBy('proposal.createdAt', 'DESC')
      .addOrderBy('proposal.id', 'DESC')
      .getMany();
    return proposals.map(toChangeProposal);
  }

  async findRelationshipChangeProposal(id: number) {
    const proposal = await this.manager
      .createQueryBuilder(AllianceRelationshipChangeProposal, 'proposal')
      .innerJoinAndSelect('proposal.senderParty', 'senderParty')
      .innerJoinAndSelect('proposal.recipientParty', 'recipientParty')
      .where('proposal.id = :id', { id })
      .getOne();
    return proposal ? toChangeProposal(proposal) : null;
  }

  async insertRelationshipChangeProposal(
    data: ProposalParties & {
      relationshipId: number;
      contract: string;
      treatAsFriend: boolean;
      shareLivePositions: boolean;
    },
  ) {
    const { senderParty: sender, recipientParty: recipient } =
      proposalParties(data);
    const rows = await this.partyRows([sender, recipient], { create: false });
    const senderParty = this.requiredParty(rows, sender);
    const recipientParty = this.requiredParty(rows, recipient);
    await this.manager.findOne(AllianceRelationship, {
      where: { id: data.relationshipId },
      lock: { mode: 'pessimistic_write' },
    });
    try {
      const result = await this.manager
        .createQueryBuilder()
        .insert()
        .into(AllianceRelationshipChangeProposal)
        .values({
          relationshipId: data.relationshipId,
          senderPartyId: senderParty.id,
          recipientPartyId: recipientParty.id,
          contract: data.contract,
          treatAsFriend: data.treatAsFriend,
          shareLivePositions: data.shareLivePositions,
        })
        .returning('*')
        .execute();
      const proposal = await this.findRelationshipChangeProposal(
        result.raw[0].id,
      );
      if (!proposal) {
        throw new Error(
          'Alliance relationship change proposal was not created',
        );
      }
      return proposal;
    } catch (error) {
      const violation = constraintViolation(error);
      if (violation) throw violation;
      throw error;
    }
  }

  async deleteRelationshipChangeProposal(id: number) {
    const result = await this.manager.delete(
      AllianceRelationshipChangeProposal,
      id,
    );
    return (result.affected ?? 0) > 0;
  }

  async acceptRelationshipChangeProposal(id: number) {
    const proposal = await this.manager.findOne(
      AllianceRelationshipChangeProposal,
      {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      },
    );
    if (!proposal) return null;

    const relationship = await this.manager.findOne(AllianceRelationship, {
      where: { id: proposal.relationshipId, endedAt: IsNull() },
      lock: { mode: 'pessimistic_write' },
    });
    if (!relationship) return null;

    const contractChanged = relationship.contract !== proposal.contract;
    const result = await this.manager
      .createQueryBuilder()
      .update(AllianceRelationship)
      .set({
        contract: proposal.contract,
        treatAsFriend: proposal.treatAsFriend,
        shareLivePositions: proposal.shareLivePositions,
      })
      .where('id = :id', { id: relationship.id })
      .andWhere('"endedAt" IS NULL')
      .execute();
    if ((result.affected ?? 0) !== 1) return null;
    await this.manager.delete(AllianceRelationshipChangeProposal, id);
    const updatedRelationship = await this.findActiveRelationship(
      relationship.id,
    );
    if (!updatedRelationship) {
      throw new Error('Alliance relationship change proposal was not accepted');
    }
    return { ...updatedRelationship, contractChanged };
  }

  async appendDiplomacyChronicleEntry(data: NewDiplomacyChronicleEntry) {
    const parties = chronicleEntryParties(data);
    await this.manager.insert(AllianceDiplomacyChronicleEntry, {
      eventType: data.eventType,
      actorUserId: data.actorUserId,
      actorName: data.actorName,
      firstPartyType: parties.firstParty.type,
      firstAllianceId: parties.firstParty.id,
      firstAllianceName: parties.firstPartyName,
      secondPartyType: parties.secondParty.type,
      secondAllianceId: parties.secondParty.id,
      secondAllianceName: parties.secondPartyName,
      relationshipType: data.relationshipType,
      lordPartyType: parties.lordParty?.type ?? DiplomacyPartyType.ALLIANCE,
      lordAllianceId: parties.lordParty?.id ?? null,
      vassalPartyType: parties.vassalParty?.type ?? DiplomacyPartyType.ALLIANCE,
      vassalAllianceId: parties.vassalParty?.id ?? null,
      endReason: data.endReason ?? null,
    });
  }

  async appendAllianceChronicleEntry(
    data: Omit<AllianceChronicleEntryRecord, 'id' | 'occurredAt'>,
  ) {
    await this.manager.insert(
      AllianceChronicleEntry,
      data as QueryDeepPartialEntity<AllianceChronicleEntry>,
    );
  }

  async listAllianceChronicleEntries(
    allianceId: number,
    cursor: { occurredAt: Date; id: number } | null,
    limit: number,
  ) {
    const query = this.manager
      .createQueryBuilder(AllianceChronicleEntry, 'entry')
      .where('entry.allianceId = :allianceId', { allianceId })
      .orderBy('entry.occurredAt', 'DESC')
      .addOrderBy('entry.id', 'DESC')
      .take(limit);
    if (cursor) {
      query.andWhere(
        '(entry.occurredAt < :occurredAt OR (entry.occurredAt = :occurredAt AND entry.id < :id))',
        cursor,
      );
    }
    return (await query.getMany()).map(toAllianceChronicleEntry);
  }

  async listDiplomacyChronicleEntries(
    partyInput: PartyInput,
    cursor: { occurredAt: Date; id: number } | null,
    limit: number,
  ) {
    const ref = toPartyRef(partyInput);
    const query = this.manager
      .createQueryBuilder(AllianceDiplomacyChronicleEntry, 'entry')
      .where(
        '((entry.firstPartyType = :partyType AND entry.firstAllianceId = :partyId) OR (entry.secondPartyType = :partyType AND entry.secondAllianceId = :partyId))',
        { partyType: ref.type, partyId: ref.id },
      )
      .orderBy('entry.occurredAt', 'DESC')
      .addOrderBy('entry.id', 'DESC')
      .take(limit);
    if (cursor) {
      query.andWhere(
        '(entry.occurredAt < :occurredAt OR (entry.occurredAt = :occurredAt AND entry.id < :id))',
        cursor,
      );
    }
    return (await query.getMany()).map(toChronicleEntry);
  }

  async enqueueDiplomacyNotifications(
    notifications: Array<{ recipientUserId: number; body: string }>,
  ) {
    if (!notifications.length) return;
    await this.manager.insert(
      AllianceDiplomacyNotification,
      notifications.map((notification) => ({
        ...notification,
        deliveryKey: `alliance-diplomacy-notification:${randomUUID()}`,
      })),
    );
  }

  async listPendingDiplomacyNotifications() {
    const notifications = await this.manager.find(
      AllianceDiplomacyNotification,
      {
        where: { deliveredAt: IsNull() },
        order: { id: 'ASC' },
      },
    );
    return notifications.map(toNotification);
  }

  async claimDiplomacyNotifications(limit: number) {
    const candidates = await this.manager.query(
      `SELECT "id"
      FROM "alliance_diplomacy_notifications"
      WHERE "deliveredAt" IS NULL
        AND ("leaseExpiresAt" IS NULL OR "leaseExpiresAt" <= CURRENT_TIMESTAMP)
      ORDER BY "id" ASC
      LIMIT $1
      FOR UPDATE SKIP LOCKED`,
      [limit],
    );
    const notifications: AllianceDiplomacyNotificationRecord[] = [];
    for (const candidate of candidates as Array<{ id: number }>) {
      const leaseToken = randomUUID();
      const result = await this.manager
        .createQueryBuilder()
        .update(AllianceDiplomacyNotification)
        .set({
          leaseToken,
          leaseExpiresAt: () => "CURRENT_TIMESTAMP + INTERVAL '30 seconds'",
        })
        .where('id = :id', { id: candidate.id })
        .andWhere('"deliveredAt" IS NULL')
        .andWhere(
          '("leaseExpiresAt" IS NULL OR "leaseExpiresAt" <= CURRENT_TIMESTAMP)',
        )
        .returning('*')
        .execute();
      const notification = result.raw[0] as
        | AllianceDiplomacyNotification
        | undefined;
      if (notification) notifications.push(toNotification(notification));
    }
    return notifications;
  }

  async markDiplomacyNotificationDelivered(id: number, leaseToken: string) {
    const result = await this.manager
      .createQueryBuilder()
      .update(AllianceDiplomacyNotification)
      .set({
        deliveredAt: () => 'CURRENT_TIMESTAMP',
        leaseToken: null,
        leaseExpiresAt: null,
      })
      .where('id = :id', { id })
      .andWhere('"deliveredAt" IS NULL')
      .andWhere('"leaseToken" = :leaseToken', { leaseToken })
      .execute();
    return (result.affected ?? 0) === 1;
  }

  async releaseDiplomacyNotificationClaim(id: number, leaseToken: string) {
    await this.manager
      .createQueryBuilder()
      .update(AllianceDiplomacyNotification)
      .set({ leaseToken: null, leaseExpiresAt: null })
      .where('id = :id', { id })
      .andWhere('"deliveredAt" IS NULL')
      .andWhere('"leaseToken" = :leaseToken', { leaseToken })
      .execute();
  }

  async enqueueAssetDeletion(assetKey: string) {
    await this.manager
      .createQueryBuilder()
      .insert()
      .into(AllianceAssetDeletion)
      .values({ assetKey, attempts: 0, nextAttemptAt: () => 'now()' })
      .orIgnore()
      .execute();
  }

  async listPendingAssetDeletions() {
    const tasks = await this.manager.find(AllianceAssetDeletion, {
      order: { id: 'ASC' },
    });
    return tasks.map(toAssetDeletion);
  }

  async claimDueAssetDeletions(
    limit: number,
    now: Date,
    backoffMs: (attempts: number) => number,
  ) {
    // One transaction so that the row locks hold until the claim is stored.
    return this.manager.transaction(async (manager) => {
      const candidates: Array<{ id: number }> = await manager.query(
        `SELECT "id" FROM "alliance_asset_deletions"
        WHERE "nextAttemptAt" <= $1
        ORDER BY "id" ASC
        LIMIT $2
        FOR UPDATE SKIP LOCKED`,
        [now, limit],
      );
      const claimed: AllianceAssetDeletionRecord[] = [];
      for (const { id } of candidates) {
        const task = await manager.findOneByOrFail(AllianceAssetDeletion, {
          id,
        });
        task.attempts += 1;
        task.nextAttemptAt = new Date(now.getTime() + backoffMs(task.attempts));
        await manager.save(task);
        claimed.push(toAssetDeletion(task));
      }
      return claimed;
    });
  }

  async completeAssetDeletion(id: number) {
    await this.manager.delete(AllianceAssetDeletion, { id });
  }

  async endNonWarRelationship(id: number) {
    const relationship = await this.manager.findOne(AllianceRelationship, {
      where: {
        id,
        endedAt: IsNull(),
        type: Not(AllianceRelationshipType.WAR),
      },
      lock: { mode: 'pessimistic_write' },
    });
    if (!relationship) return null;
    await this.manager
      .createQueryBuilder(DiplomacyParty, 'party')
      .where('party.id IN (:...partyIds)', {
        partyIds: [relationship.firstPartyId, relationship.secondPartyId],
      })
      .orderBy('party.id', 'ASC')
      .setLock('pessimistic_write')
      .getMany();
    await this.manager
      .createQueryBuilder()
      .update(AllianceRelationship)
      .set({ endedAt: () => 'CURRENT_TIMESTAMP' })
      .where('id = :id', { id })
      .andWhere('endedAt IS NULL')
      .execute();
    await this.manager.delete(AllianceRelationshipProposal, {
      firstPartyId: relationship.firstPartyId,
      secondPartyId: relationship.secondPartyId,
    });
    await this.manager.delete(AllianceRelationshipChangeProposal, {
      relationshipId: relationship.id,
    });
    const ended = await this.manager
      .createQueryBuilder(AllianceRelationship, 'relationship')
      .innerJoinAndSelect('relationship.firstParty', 'firstParty')
      .innerJoinAndSelect('relationship.secondParty', 'secondParty')
      .leftJoinAndSelect('relationship.lordParty', 'lordParty')
      .leftJoinAndSelect('relationship.vassalParty', 'vassalParty')
      .where('relationship.id = :id', { id })
      .getOneOrFail();
    return toRelationship(ended);
  }

  async countMembers() {
    const rows = await this.manager
      .createQueryBuilder(AllianceMembership, 'm')
      .select('m.allianceId', 'allianceId')
      .addSelect('COUNT(*)', 'count')
      .groupBy('m.allianceId')
      .getRawMany<{ allianceId: number; count: string }>();
    return new Map(rows.map((r) => [Number(r.allianceId), Number(r.count)]));
  }

  async isNameTaken(name: string, exceptAllianceId?: number) {
    return this.manager.exists(Alliance, {
      where: {
        name: ILike(escapeLike(name)),
        ...(exceptAllianceId ? { id: Not(exceptAllianceId) } : {}),
      },
    });
  }

  async insertAlliance(data: {
    name: string;
    description: string;
    factionId: number;
  }) {
    const alliance = await this.manager
      .save(Alliance, this.manager.create(Alliance, data))
      .catch(translateConstraintError);
    await this.manager.insert(DiplomacyParty, { allianceId: alliance.id });
    await this.manager.insert(
      AllianceRoleEntity,
      Object.values(STANDARD_ALLIANCE_ROLES).map((role) => ({
        allianceId: alliance.id,
        title: role.title,
        sort: role.sort,
        permissions: [...role.permissions],
        founder: (role.permissions as readonly AlliancePermission[]).includes(
          AlliancePermission.FOUNDER,
        ),
      })),
    );
    return toAlliance(
      await this.manager.findOneByOrFail(Alliance, { id: alliance.id }),
    );
  }

  async updateAlliance(id: number, patch: AlliancePatch) {
    if (!Object.keys(patch).length) return;
    await this.manager
      .update(Alliance, { id }, patch)
      .catch(translateConstraintError);
  }

  async deleteAlliance(id: number) {
    await this.manager.delete(Alliance, { id });
  }

  async deleteAllAllianceData() {
    // No RESTART IDENTITY: sequences keep counting so removed ids are never
    // reused. Alliances cascade to memberships, applications, forum and
    // internal chronicle. The public chronicle is immutable by row trigger
    // (DELETE is rejected); TRUNCATE does not fire row triggers, is
    // transactional and nothing references that table.
    await this.manager.query(
      'TRUNCATE TABLE "alliance_diplomacy_chronicle_entries"',
    );
    for (const entity of [
      AllianceRelationshipChangeProposal,
      AllianceRelationshipProposal,
      AllianceRelationship,
      DiplomacyParty,
      AllianceDiplomacyNotification,
      AllianceAssetDeletion,
      Alliance,
    ]) {
      await this.manager.createQueryBuilder().delete().from(entity).execute();
    }
  }

  async findMembership(userId: number) {
    const membership = await this.manager.findOneBy(AllianceMembership, {
      userId,
    });
    return membership ? (await this.withRoles([membership]))[0] : null;
  }

  async findMemberships(userIds: number[]) {
    if (!userIds.length) return [];
    const memberships = await this.manager.findBy(AllianceMembership, {
      userId: In(userIds),
    });
    return this.withRoles(memberships);
  }

  async listMemberships(allianceId: number) {
    const memberships = await this.manager.find(AllianceMembership, {
      where: { allianceId },
      order: { joinedAt: 'ASC', id: 'ASC' },
    });
    return this.withRoles(memberships);
  }

  async listMembershipsForAlliances(allianceIds: number[]) {
    if (!allianceIds.length) return [];
    const memberships = await this.manager.find(AllianceMembership, {
      where: { allianceId: In(allianceIds) },
      order: { allianceId: 'ASC', joinedAt: 'ASC', id: 'ASC' },
    });
    return this.withRoles(memberships);
  }

  async insertMembership({
    role,
    ...data
  }: {
    allianceId: number;
    userId: number;
    role?: AllianceRole;
  }) {
    const result = await this.manager
      .insert(AllianceMembership, data)
      .catch(translateConstraintError);
    if (!role || role === AllianceRole.NONE) return;
    const standard = STANDARD_ALLIANCE_ROLES[role];
    const preset = await this.manager.findOneByOrFail(AllianceRoleEntity, {
      allianceId: data.allianceId,
      sort: standard.sort,
    });
    await this.assignRole(Number(result.identifiers[0].id), preset.id);
  }

  async listRoles(allianceId: number) {
    const roles = await this.manager.find(AllianceRoleEntity, {
      where: { allianceId },
      order: { sort: 'ASC', id: 'ASC' },
    });
    return roles.map(toRole);
  }

  async findRole(id: number) {
    const role = await this.manager.findOneBy(AllianceRoleEntity, { id });
    return role ? toRole(role) : null;
  }

  async insertRole(data: Omit<AllianceRoleRecord, 'id'>) {
    const role = await this.manager.save(
      AllianceRoleEntity,
      this.manager.create(AllianceRoleEntity, {
        ...data,
        founder: data.permissions.includes(AlliancePermission.FOUNDER),
      }),
    );
    return toRole(role);
  }

  async updateRole(
    id: number,
    patch: Partial<Pick<AllianceRoleRecord, 'title' | 'sort' | 'permissions'>>,
  ) {
    if (!Object.keys(patch).length) return;
    await this.manager.update(AllianceRoleEntity, { id }, patch);
  }

  async deleteRole(id: number) {
    await this.manager.delete(AllianceRoleEntity, { id });
  }

  async assignRole(membershipId: number, roleId: number) {
    const role = await this.manager.findOneByOrFail(AllianceRoleEntity, {
      id: roleId,
    });
    // Conflict target is the primary key only: a second founder must still fail.
    await this.manager
      .query(
        `INSERT INTO "alliance_member_roles" ("membershipId", "roleId", "founder")
         VALUES ($1, $2, $3) ON CONFLICT ("membershipId", "roleId") DO NOTHING`,
        [membershipId, roleId, role.founder],
      )
      .catch(translateConstraintError);
  }

  async unassignRole(membershipId: number, roleId: number) {
    const result = await this.manager.delete(AllianceMemberRole, {
      membershipId,
      roleId,
    });
    return (result.affected ?? 0) > 0;
  }

  private async withRoles(
    memberships: AllianceMembership[],
  ): Promise<MembershipRecord[]> {
    const ids = memberships.map((m) => m.id);
    const rows = ids.length
      ? await this.manager
          .createQueryBuilder(AllianceRoleEntity, 'r')
          .innerJoin(AllianceMemberRole, 'mr', 'mr."roleId" = r.id')
          .addSelect('mr."membershipId"', 'membershipId')
          .where('mr."membershipId" IN (:...ids)', { ids })
          .getRawAndEntities()
      : { raw: [], entities: [] };
    const byId = new Map(rows.entities.map((r) => [r.id, toRole(r)]));
    const rolesOf = new Map<number, AllianceRoleRecord[]>();
    for (const raw of rows.raw as Array<{ r_id: number; membershipId: number }>) {
      const list = rolesOf.get(Number(raw.membershipId)) ?? [];
      list.push(byId.get(Number(raw.r_id))!);
      rolesOf.set(Number(raw.membershipId), list);
    }
    return memberships.map((m) => ({
      id: m.id,
      allianceId: m.allianceId,
      userId: m.userId,
      roles: (rolesOf.get(m.id) ?? []).sort(byRoleOrder),
      joinedAt: m.joinedAt,
    }));
  }

  async deleteMembership(allianceId: number, userId: number) {
    const result = await this.manager.delete(AllianceMembership, {
      allianceId,
      userId,
    });
    return (result.affected ?? 0) > 0;
  }

  async findApplication(id: number) {
    const application = await this.manager.findOneBy(AllianceApplication, {
      id,
    });
    return application ? toApplication(application) : null;
  }

  async findApplicationOf(allianceId: number, userId: number) {
    const application = await this.manager.findOneBy(AllianceApplication, {
      allianceId,
      userId,
    });
    return application ? toApplication(application) : null;
  }

  async listApplicationsForAlliance(allianceId: number) {
    const applications = await this.manager.find(AllianceApplication, {
      where: { allianceId },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
    return applications.map(toApplication);
  }

  async listApplicationsOfPlayer(userId: number) {
    const applications = await this.manager.find(AllianceApplication, {
      where: { userId },
      order: { id: 'ASC' },
    });
    return applications.map(toApplication);
  }

  async insertApplication(data: { allianceId: number; userId: number }) {
    const application = await this.manager
      .save(AllianceApplication, this.manager.create(AllianceApplication, data))
      .catch(translateConstraintError);
    return toApplication(application);
  }

  async deleteApplications(ids: number[]) {
    if (!ids.length) return 0;
    const result = await this.manager.delete(AllianceApplication, {
      id: In(ids),
    });
    return result.affected ?? 0;
  }
}

@Injectable()
export class TypeOrmAllianceStore extends TypeOrmAllianceStoreSession {
  /** Reuses central player/membership reads inside an existing game transaction. */
  static forManager(manager: EntityManager): AllianceStore {
    return new TypeOrmAllianceStoreSession(manager, true);
  }

  constructor(@InjectDataSource() dataSource: DataSource) {
    super(dataSource.manager, false);
  }
}
