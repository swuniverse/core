export interface ColonyBuildingLimitDto {
  current: number;
  max: number;
}

export interface ColonyBalanceChangeDto {
  current: number;
  preview: number;
}

/** STU building preview: limits and the colony balance after building and activating. */
export interface ColonyBuildingPreviewDto {
  limits: {
    colony: ColonyBuildingLimitDto | null;
    account: ColonyBuildingLimitDto | null;
  };
  energy: ColonyBalanceChangeDto;
  housing: ColonyBalanceChangeDto;
  storage?: ColonyBalanceChangeDto;
  workers: ColonyBalanceChangeDto;
  /** Only commodities whose balance changes. */
  commodities: Array<ColonyBalanceChangeDto & { commodityId: number; name: string }>;
}
