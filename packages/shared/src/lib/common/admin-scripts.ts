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

export interface AdminCreateCrewRequestDto {
  colonyId: number;
  amount: number;
}

export type AdminCommodityTarget = 'COLONY' | 'SPACECRAFT';

export interface AdminCreditCommodityRequestDto {
  target: AdminCommodityTarget;
  targetId: number;
  commodityId: number;
  amount: number;
}
