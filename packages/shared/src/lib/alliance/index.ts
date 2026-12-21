import type { Faction } from '../auth/index.js';
import type { SpaceLocationDto } from '../starmap/index.js';

/** Freund, Feind or Neutral between two players (see GLOSSARY.md). */
export type Stance = 'FRIEND' | 'NEUTRAL' | 'ENEMY';

/**
 * The three standard roles every alliance starts with (ADR 0001). Members hold
 * any number of freely configured roles; this enum only names the presets,
 * NONE = no standard role.
 */
export enum AllianceRole {
  NONE = 'NONE',
  PRESIDENT = 'PRESIDENT',
  VICE = 'VICE',
  DIPLOMAT = 'DIPLOMAT',
}

/** STU `AllianceJobPermissionEnum`: the 14 rights a role can carry. */
export enum AlliancePermission {
  FOUNDER = 'FOUNDER',
  SUCCESSOR = 'SUCCESSOR',
  DIPLOMATIC = 'DIPLOMATIC',
  CREATE_AGREEMENTS = 'CREATE_AGREEMENTS',
  EDIT_DIPLOMATIC_DOCUMENTS = 'EDIT_DIPLOMATIC_DOCUMENTS',
  ALLIANCE_LEADERSHIP = 'ALLIANCE_LEADERSHIP',
  EDIT_ALLIANCE = 'EDIT_ALLIANCE',
  MANAGE_APPLICATIONS = 'MANAGE_APPLICATIONS',
  MANAGE_JOBS = 'MANAGE_JOBS',
  VIEW_COLONIES = 'VIEW_COLONIES',
  VIEW_MEMBER_DATA = 'VIEW_MEMBER_DATA',
  VIEW_SHIPS = 'VIEW_SHIPS',
  VIEW_ALLIANCE_STORAGE = 'VIEW_ALLIANCE_STORAGE',
  VIEW_ALLIANCE_HISTORY = 'VIEW_ALLIANCE_HISTORY',
}

/** STU `getParentPermission`: holding the parent grants the child. */
export const ALLIANCE_PERMISSION_PARENT: Partial<
  Record<AlliancePermission, AlliancePermission>
> = {
  [AlliancePermission.CREATE_AGREEMENTS]: AlliancePermission.DIPLOMATIC,
  [AlliancePermission.EDIT_DIPLOMATIC_DOCUMENTS]: AlliancePermission.DIPLOMATIC,
  [AlliancePermission.ALLIANCE_LEADERSHIP]: AlliancePermission.SUCCESSOR,
  [AlliancePermission.EDIT_ALLIANCE]: AlliancePermission.SUCCESSOR,
  [AlliancePermission.MANAGE_APPLICATIONS]: AlliancePermission.SUCCESSOR,
  [AlliancePermission.MANAGE_JOBS]: AlliancePermission.SUCCESSOR,
  [AlliancePermission.VIEW_COLONIES]: AlliancePermission.SUCCESSOR,
  [AlliancePermission.VIEW_MEMBER_DATA]: AlliancePermission.SUCCESSOR,
  [AlliancePermission.VIEW_SHIPS]: AlliancePermission.SUCCESSOR,
  [AlliancePermission.VIEW_ALLIANCE_STORAGE]: AlliancePermission.SUCCESSOR,
  [AlliancePermission.VIEW_ALLIANCE_HISTORY]: AlliancePermission.SUCCESSOR,
};

/**
 * STU `AllianceJobManager::hasUserPermission` over a set of held rights:
 * FOUNDER grants everything, a parent right grants its children.
 */
export function grantsAlliancePermission(
  held: readonly AlliancePermission[],
  permission: AlliancePermission,
): boolean {
  if (held.includes(AlliancePermission.FOUNDER)) return true;
  if (held.includes(permission)) return true;
  const parent = ALLIANCE_PERMISSION_PARENT[permission];
  return parent !== undefined && held.includes(parent);
}

/** A role of an alliance with its rights, ordered by `sort`. */
export interface AllianceRoleDto {
  id: number;
  title: string;
  sort: number;
  permissions: AlliancePermission[];
  /** The fixed president role: one holder, not editable or deletable. */
  founder: boolean;
  /** Server decisions for the viewer (protection rule of ADR 0001). */
  actions: { edit: boolean; delete: boolean; assign: boolean };
}

/** A role as shown on a member. */
export interface AllianceMemberRoleDto {
  id: number;
  title: string;
  sort: number;
}

export interface AllianceRefDto {
  id: number;
  name: string;
  color: string | null;
}

export interface AllianceSummaryMemberDto {
  userId: number;
  name: string;
  avatar: string | null;
  faction: Faction | null;
}

export interface AllianceSummaryDto {
  id: number;
  name: string;
  color: string | null;
  faction: Faction;
  factionName: string;
  memberCount: number;
  members: AllianceSummaryMemberDto[];
  acceptsApplications: boolean;
  /** Null while the alliance has no banner. */
  banner: AllianceBannerDto | null;
  foundedAt: string;
}

/** Actions the viewer may perform on one member; computed by the server. */
export interface AllianceMemberActionsDto {
  kick: boolean;
  /** The viewer may assign or remove this member's roles. */
  editRoles: boolean;
  transferPresidency: boolean;
}

export interface AllianceMemberDto {
  userId: number;
  name: string;
  avatar: string | null;
  faction: Faction | null;
  /** Ordered by role sort; empty without role. */
  roles: AllianceMemberRoleDto[];
  joinedAt: string;
  actions: AllianceMemberActionsDto;
  /** Only present when the viewer is a member of the same alliance. */
  online?: boolean;
}

/** Actions the viewer may perform on the alliance; computed by the server. */
export interface AllianceViewerActionsDto {
  apply: boolean;
  withdrawApplication: boolean;
  leave: boolean;
  editDetails: boolean;
  manageApplications: boolean;
  dissolve: boolean;
  manageDiplomacy: boolean;
  /** Current members may open the internal forum. */
  readForum: boolean;
  /** Mitgliederübersicht öffnen (VIEW_MEMBER_DATA). */
  viewMemberOperations: boolean;
  /** Read the internal alliance chronicle (VIEW_ALLIANCE_HISTORY). */
  viewChronicle: boolean;
  /** Create, edit, delete and assign roles (MANAGE_JOBS). */
  manageRoles: boolean;
  /** Upload, replace and remove the banner (president and vice). */
  manageBanner: boolean;
}

export enum AllianceRelationshipType {
  WAR = 'WAR',
  PEACE = 'PEACE',
  FRIENDSHIP = 'FRIENDSHIP',
  ALLIANCE = 'ALLIANCE',
  TRADE_AGREEMENT = 'TRADE_AGREEMENT',
  VASSALAGE = 'VASSALAGE',
}

/** STU „Diplomatische Beziehungen“: every active alliance-to-alliance relationship. */
export interface AllianceDiplomacyGraphDto {
  /** Only alliances that take part in at least one relationship. */
  alliances: Array<{
    id: number;
    name: string;
    color: string | null;
    faction: Faction;
    factionColor: string | null;
  }>;
  relationships: Array<{
    id: number;
    type: AllianceRelationshipType;
    firstAllianceId: number;
    secondAllianceId: number;
  }>;
}

/**
 * What kind of party stands on one side of a diplomatic relationship: an
 * alliance, or an alliance-less player representing themselves. The `*PartyType`
 * DTO fields are optional for backward compatibility: the backend always fills
 * them, consumers treat absent as `ALLIANCE`.
 */
export enum DiplomacyPartyType {
  ALLIANCE = 'ALLIANCE',
  PLAYER = 'PLAYER',
}

/** Negotiated diplomatic state; it has no gameplay effect yet. */
export interface AllianceRelationshipPermissionsDto {
  treatAsFriend: boolean;
  shareLivePositions: boolean;
}

/** Present only for the directional Vassalage relationship type. */
export interface AllianceVassalageDto {
  /** ID of the lord party; an alliance or user ID, see `lordPartyType`. */
  lordAllianceId: number;
  /** ID of the vassal party; an alliance or user ID, see `vassalPartyType`. */
  vassalAllianceId: number;
  lordPartyType?: DiplomacyPartyType;
  vassalPartyType?: DiplomacyPartyType;
}

/** Public projection of an active relationship. Contract text is fetched separately. */
export interface AllianceRelationshipSummaryDto {
  id: number;
  /** For a player counterparty `id` is the user ID, see `counterpartyType`. */
  counterparty: AllianceRefDto;
  counterpartyType?: DiplomacyPartyType;
  type: AllianceRelationshipType;
  startedAt: string;
  permissions: AllianceRelationshipPermissionsDto;
  vassalage: AllianceVassalageDto | null;
  hasContract: boolean;
}

export interface AllianceRelationshipContractDto {
  relationshipId: number;
  contract: string;
}

/** Confidential proposal, available only to diplomatic officers of a party. */
export interface AllianceRelationshipProposalDto {
  id: number;
  /** Alliance or user ID of the sender party, see `senderPartyType`. */
  senderAllianceId: number;
  /** Alliance or user ID of the recipient party, see `recipientPartyType`. */
  recipientAllianceId: number;
  senderPartyType?: DiplomacyPartyType;
  recipientPartyType?: DiplomacyPartyType;
  type: AllianceRelationshipType;
  contract: string;
  permissions: AllianceRelationshipPermissionsDto;
  createdAt: string;
}

/** Confidential replacement state for an active relationship. */
export interface AllianceRelationshipChangeProposalDto {
  id: number;
  relationshipId: number;
  /** Alliance or user ID of the sender party, see `senderPartyType`. */
  senderAllianceId: number;
  /** Alliance or user ID of the recipient party, see `recipientPartyType`. */
  recipientAllianceId: number;
  senderPartyType?: DiplomacyPartyType;
  recipientPartyType?: DiplomacyPartyType;
  contract: string;
  permissions: AllianceRelationshipPermissionsDto;
  createdAt: string;
}

export interface AllianceDiplomacyDto {
  proposals: AllianceRelationshipProposalDto[];
  changes: AllianceRelationshipChangeProposalDto[];
}

/** Direction of a confidential diplomatic proposal from the viewer's alliance. */
export type AllianceDiplomacyDirection = 'SENT' | 'RECEIVED';

/** Actions are authoritative server decisions, not frontend role inference. */
export interface AllianceDiplomacyCapabilitiesDto {
  create: boolean;
  declareWar: boolean;
  offerPeace: boolean;
  accept: boolean;
  decline: boolean;
  withdraw: boolean;
  change: boolean;
  end: boolean;
}

/** Active relationship with its independent pending replacement, if any. */
export interface AllianceDiplomacyRelationshipDto {
  relationship: AllianceRelationshipSummaryDto & { contract: string };
  change:
    | (AllianceRelationshipChangeProposalDto & {
        direction: AllianceDiplomacyDirection;
      })
    | null;
  capabilities: AllianceDiplomacyCapabilitiesDto;
}

/** A proposal is kept separate from active relationships until it is accepted. */
export interface AllianceDiplomacyProposalDto {
  proposal: AllianceRelationshipProposalDto;
  /** The other party from the viewer's side; for a player `id` is the user ID. */
  counterparty: AllianceRefDto;
  counterpartyType: DiplomacyPartyType;
  direction: AllianceDiplomacyDirection;
  capabilities: AllianceDiplomacyCapabilitiesDto;
}

/** Complete confidential view for president and diplomat diplomacy administration. */
export interface AllianceDiplomacyManagementDto {
  capabilities: Pick<AllianceDiplomacyCapabilitiesDto, 'create'>;
  targets: AllianceRefDto[];
  relationships: AllianceDiplomacyRelationshipDto[];
  proposals: AllianceDiplomacyProposalDto[];
  permissions: Record<
    AllianceRelationshipType,
    AllianceRelationshipPermissionsDto
  >;
}

/** Complete confidential diplomacy view of an alliance-less player (Siedler). */
export interface SettlerDiplomacyManagementDto {
  capabilities: { create: boolean; declareWar: boolean };
  /** Alliances of the viewer's faction that can be picked as counterparty. */
  targets: AllianceRefDto[];
  relationships: AllianceDiplomacyRelationshipDto[];
  proposals: AllianceDiplomacyProposalDto[];
  permissions: AllianceDiplomacyManagementDto['permissions'];
}

/** Public view of an alliance-less player: active relationships only. */
export interface SettlerPublicDiplomacyDto {
  playerId: number;
  name: string;
  relationships: AllianceRelationshipSummaryDto[];
}

/** A selectable counterparty: identity and display name only. */
export interface SettlerCounterpartyDto {
  id: number;
  name: string;
}

export interface SettlerCounterpartyPageDto {
  players: SettlerCounterpartyDto[];
  /** Opaque cursor for the next page, or null at the end. */
  nextCursor: string | null;
}

export enum AllianceDiplomacyChronicleEventType {
  WAR_DECLARED = 'WAR_DECLARED',
  RELATIONSHIP_STARTED = 'RELATIONSHIP_STARTED',
  RELATIONSHIP_CHANGED = 'RELATIONSHIP_CHANGED',
  RELATIONSHIP_ENDED = 'RELATIONSHIP_ENDED',
}

/** Why a relationship ended without either party ending it. */
export enum AllianceDiplomacyChronicleEndReason {
  /** The player party founded or joined an alliance. */
  PARTY_JOINED_ALLIANCE = 'PARTY_JOINED_ALLIANCE',
}

/** Immutable, public historical snapshot; it never exposes contracts or proposals. */
export interface AllianceDiplomacyChronicleEntryDto {
  id: number;
  type: AllianceDiplomacyChronicleEventType;
  actor: { userId: number; name: string } | null;
  /** Alliance or user ID and the name at event time, see `firstPartyType`. */
  firstAlliance: { id: number; name: string };
  secondAlliance: { id: number; name: string };
  firstPartyType: DiplomacyPartyType;
  secondPartyType: DiplomacyPartyType;
  /** Set only on RELATIONSHIP_ENDED entries not caused by a party's own action. */
  endReason: AllianceDiplomacyChronicleEndReason | null;
  relationship: {
    type: AllianceRelationshipType;
    vassalage: AllianceVassalageDto | null;
  };
  occurredAt: string;
}

export interface AllianceDiplomacyChronicleDto {
  entries: AllianceDiplomacyChronicleEntryDto[];
  /** Opaque cursor for the next page, or null when there are no older entries. */
  nextCursor: string | null;
}

/** Event types of the internal alliance chronicle; extended by later stages. */
export enum AllianceChronicleEventType {
  FOUNDED = 'FOUNDED',
  MEMBER_JOINED = 'MEMBER_JOINED',
  MEMBER_LEFT = 'MEMBER_LEFT',
  MEMBER_KICKED = 'MEMBER_KICKED',
  ROLE_CHANGED = 'ROLE_CHANGED',
  PRESIDENCY_TRANSFERRED = 'PRESIDENCY_TRANSFERRED',
  DETAILS_CHANGED = 'DETAILS_CHANGED',
  AUTOMATIC_SUCCESSION = 'AUTOMATIC_SUCCESSION',
  /** Banner uploaded or replaced; metadata: width, height, replaced. */
  BANNER_SET = 'BANNER_SET',
  BANNER_REMOVED = 'BANNER_REMOVED',
}

/** Immutable internal history entry with names as of the event time. */
export interface AllianceChronicleEntryDto {
  id: number;
  type: AllianceChronicleEventType;
  actor: { userId: number | null; name: string } | null;
  subject: { userId: number | null; name: string } | null;
  metadata: Record<string, unknown> | null;
  occurredAt: string;
}

export interface AllianceChronicleDto {
  entries: AllianceChronicleEntryDto[];
  /** Opaque cursor for the next page, or null when there are no older entries. */
  nextCursor: string | null;
}

/** Banner of an alliance; the image is delivered from `url`, never inlined. */
export interface AllianceBannerDto {
  url: string;
  updatedAt: string;
}

/** Shape of the banner delivery URL: `/api/alliances/<id>/banner?v=<updatedAt ms>`. */
export const ALLIANCE_BANNER_URL_PATTERN =
  /^\/api\/alliances\/\d+\/banner(\?v=\d+)?$/;

export function allianceBannerUrl(
  allianceId: number,
  updatedAtMs: number,
): string {
  return `/api/alliances/${allianceId}/banner?v=${updatedAtMs}`;
}

export interface AllianceDetailDto extends AllianceSummaryDto {
  homepage: string;
  /** Raw BBCode description as stored, for the edit form. */
  description: string;
  /** Description with `$ALLIANCE_*` placeholders replaced; still BBCode. */
  renderedDescription: string;
  roles: AllianceRoleDto[];
  members: AllianceMemberDto[];
  /** Active public relationships only, newest first. */
  relationships: AllianceRelationshipSummaryDto[];
  viewer: {
    /** Rights the viewer holds in this alliance; null for non-members. */
    permissions: AlliancePermission[] | null;
    actions: AllianceViewerActionsDto;
  };
}

export interface AllianceApplicationDto {
  id: number;
  userId: number;
  name: string;
  createdAt: string;
}

export interface MyAllianceDto {
  alliance: AllianceRefDto | null;
  /** Server-computed capabilities of the player; absent on older servers. */
  actions?: MyAllianceActionsDto;
}

export interface MyAllianceActionsDto {
  /** Alliance-less players of a faction may open the Siedler diplomacy area. */
  settlerDiplomacy: boolean;
}

export interface FoundAllianceRequest {
  name: string;
  description: string;
}

export interface UpdateAllianceRequest {
  name?: string;
  description?: string;
  homepage?: string;
  color?: string;
  acceptsApplications?: boolean;
}

export interface CreateAllianceRoleRequest {
  title: string;
  permissions: AlliancePermission[];
}

export interface UpdateAllianceRoleRequest {
  title?: string;
  sort?: number;
  permissions?: AlliancePermission[];
}

/** Exactly one of `recipientAllianceId` and `recipientPlayerId` is set. */
export interface ProposeAllianceRelationshipRequest {
  recipientAllianceId?: number;
  recipientPlayerId?: number;
  type: AllianceRelationshipType;
  contract?: string;
  permissions?: Partial<AllianceRelationshipPermissionsDto>;
}

/** The proposing party is always derived from the requester, never sent. */
export interface ProposeSettlerRelationshipRequest {
  /** Exactly one of `recipientPlayerId` and `recipientAllianceId` is set. */
  recipientPlayerId?: number;
  recipientAllianceId?: number;
  type: AllianceRelationshipType;
  contract?: string;
  permissions?: Partial<AllianceRelationshipPermissionsDto>;
}

export interface ProposeAllianceRelationshipChangeRequest {
  contract?: string;
  permissions?: Partial<AllianceRelationshipPermissionsDto>;
}

export interface LeaveAllianceResponse {
  dissolved: boolean;
}

// --- Forum ---

/** Shown instead of the author when the account no longer exists. */
export const FORUM_DELETED_AUTHOR_NAME = 'Gelöschter Siedler';
export const FORUM_PAGE_SIZE = 20;
export const FORUM_BOARD_NAME_MIN = 5;
export const FORUM_BOARD_NAME_MAX = 80;
export const FORUM_TOPIC_TITLE_MIN = 1;
export const FORUM_TOPIC_TITLE_MAX = 120;
export const FORUM_POST_MIN = 1;
export const FORUM_POST_MAX = 20000;
export const FORUM_MAX_BOARDS = 50;

export interface ForumPaginationDto {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

/** Server-computed forum-level capabilities of the viewer. */
export interface ForumCapabilitiesDto {
  manageBoards: boolean;
}

export interface ForumBoardCapabilitiesDto {
  rename: boolean;
  delete: boolean;
}

export interface ForumTopicCapabilitiesDto {
  rename: boolean;
  setImportant: boolean;
  delete: boolean;
}

export interface ForumPostCapabilitiesDto {
  edit: boolean;
  delete: boolean;
}

/** Author as displayed; `userId` is null once the account is gone. */
export interface ForumAuthorDto {
  userId: number | null;
  name: string;
  factionName: string | null;
  roleTitle: string | null;
  avatar: string | null;
  faction: Faction | null;
  /** Null when the author hides their online status or the account is gone. */
  online: boolean | null;
}

export interface ForumLastPostDto {
  topicId: number;
  topicTitle: string;
  author: ForumAuthorDto;
  createdAt: string;
}

export interface ForumBoardDto {
  id: number;
  name: string;
  topicCount: number;
  postCount: number;
  lastPost: ForumLastPostDto | null;
  lastActivityAt: string;
  capabilities: ForumBoardCapabilitiesDto;
}

export interface ForumOverviewDto {
  allianceId: number;
  boards: ForumBoardDto[];
  capabilities: ForumCapabilitiesDto;
}

export interface ForumTopicSummaryDto {
  id: number;
  title: string;
  important: boolean;
  author: ForumAuthorDto;
  createdAt: string;
  lastActivityAt: string;
  postCount: number;
  capabilities: ForumTopicCapabilitiesDto;
}

export interface ForumBoardPageDto {
  allianceId: number;
  board: { id: number; name: string; capabilities: ForumBoardCapabilitiesDto };
  topics: ForumTopicSummaryDto[];
  pagination: ForumPaginationDto;
  capabilities: ForumCapabilitiesDto;
}

/** Present for a moderated post; its text is never delivered. */
export interface ForumPostDeletionDto {
  deletedAt: string;
  moderatorName: string | null;
}

export interface ForumPostDto {
  id: number;
  author: ForumAuthorDto;
  /** BBCode; null for a deleted post. */
  text: string | null;
  createdAt: string;
  editedAt: string | null;
  deleted: ForumPostDeletionDto | null;
  capabilities: ForumPostCapabilitiesDto;
}

export interface ForumTopicPageDto {
  allianceId: number;
  board: { id: number; name: string };
  topic: {
    id: number;
    title: string;
    important: boolean;
    capabilities: ForumTopicCapabilitiesDto;
  };
  posts: ForumPostDto[];
  pagination: ForumPaginationDto;
}

export interface CreateForumBoardRequest {
  name: string;
}

export interface RenameForumBoardRequest {
  name: string;
}

export interface RenameForumTopicRequest {
  title: string;
}

export interface SetForumTopicImportantRequest {
  important: boolean;
}

export interface CreateForumTopicRequest {
  title: string;
  text: string;
}

export interface CreateForumPostRequest {
  text: string;
}

export interface UpdateForumPostRequest {
  text: string;
}

export interface UpdateForumPostResponse {
  postId: number;
  text: string;
  editedAt: string;
}

export interface CreateForumTopicResponse {
  topicId: number;
  /** Page of the topic that contains the new post. */
  page: number;
}

export interface CreateForumPostResponse {
  postId: number;
  /** Page of the topic that contains the new post. */
  page: number;
}

/** Colony of a member as shown in the member overview (operational data only). */
export interface AllianceMemberColonyDto {
  id: number;
  name: string;
  location: SpaceLocationDto | null;
  /** STU `getSectorString`: `x|y (Name-System)`. */
  sector: string;
  energy: number;
  energyMax: number;
  storageUsed: number;
  storageMax: number;
  population: number;
  populationMax: number;
}

export interface AllianceMemberShipDto {
  id: number;
  name: string;
  location: SpaceLocationDto | null;
  /** STU `getSectorString`: `x|y (Name-System)`, in open space `x|y`. */
  sector: string;
}

export interface AllianceMemberShipGroupDto {
  shipClassId: number;
  shipClassName: string;
  ships: AllianceMemberShipDto[];
}

export interface AllianceMemberOperationsDto {
  userId: number;
  name: string;
  avatar: string | null;
  faction: Faction | null;
  factionName: string | null;
  roles: AllianceMemberRoleDto[];
  /** ISO timestamp; null when the player has no recorded activity. */
  lastActiveAt: string | null;
  crew: { assigned: number; limit: number };
  colonies: AllianceMemberColonyDto[];
  shipGroups: AllianceMemberShipGroupDto[];
}

export interface AllianceMemberOverviewDto {
  allianceId: number;
  members: AllianceMemberOperationsDto[];
}

/** Dashboard entry for a recently active forum topic of the player's alliance. */
export interface DashboardForumTopicDto {
  topicId: number;
  title: string;
  boardId: number;
  boardName: string;
  allianceId: number;
  lastActivityAt: string;
  /** Frontend route of the topic. */
  linkTo: string;
}

export const DASHBOARD_FORUM_TOPIC_LIMIT = 3;

export interface AllianceColonyStockItemDto {
  commodityId: number;
  name: string;
  amount: number;
}

/** Stock of one member colony, shown on expanding it in the member overview. */
export interface AllianceColonyStockDto {
  allianceId: number;
  colonyId: number;
  items: AllianceColonyStockItemDto[];
}

export interface StationAllianceDepotDto {
  alliance: { id: number; name: string } | null;
  ownAlliance: { id: number; name: string } | null;
  blockReason: string | null;
}

export interface AllianceDepotDto {
  stationId: number;
  name: string;
  owner: { id: number; name: string };
  locationLabel: string;
  cargoUsed: number;
  cargoMax: number;
  cargo: Array<{ commodityId: number; name: string; amount: number }>;
}
