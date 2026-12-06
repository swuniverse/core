/** Result of an admin script (STU `admin/scripts.twig` actions). */
export interface AdminScriptResultDto {
  message: string;
  count: number;
}

export type AdminBbCodeTarget = 'SPACECRAFT' | 'FLEET' | 'PLAYER_NAME';

/** A stored text with invalid BB-Code and the text it is cleaned to. */
export interface AdminBbCodeFindingDto {
  target: AdminBbCodeTarget;
  id: number;
  before: string;
  after: string | null;
}

/** A spacecraft whose stored crew requirement differs from its hull and modules. */
export interface AdminCrewUsageFindingDto {
  spacecraftId: number;
  name: string;
  userId: number;
  before: number;
  after: number;
}

export interface AdminScriptPreviewDto<T> {
  findings: T[];
}

export type AdminScriptTarget = 'COLONY' | 'SPACECRAFT';

export interface AdminCreateCrewRequestDto {
  target: AdminScriptTarget;
  targetId: number;
  amount: number;
}

/** STU `ChargeSpacecraftResources` targets. */
export type AdminChargeTarget = 'EPS' | 'WARPDRIVE' | 'SHIELDS' | 'REACTOR' | 'BATTERY';

export interface AdminChargeRequestDto {
  target: AdminChargeTarget;
  /** `max` fills to the maximum; a number is capped at each spacecraft's maximum. */
  value: number | 'max';
  spacecraftIds: number[];
  userIds: number[];
  ships: boolean;
  stations: boolean;
}

export interface AdminCreditCommodityRequestDto {
  target: AdminScriptTarget;
  targetId: number;
  commodityId: number;
  amount: number;
}
