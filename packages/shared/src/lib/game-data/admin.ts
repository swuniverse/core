export interface AdminGameDataIdReference {
  id: number;
  name: string;
}

export interface AdminGameDataKeyReference {
  key: string;
  name: string;
}

/** Named choices for the admin editors, without gameplay or secret module values. */
export interface AdminGameDataReferences {
  commodities: AdminGameDataIdReference[];
  shipClasses: AdminGameDataKeyReference[];
  modules: Array<{ name: string }>;
  moduleOutputs: Array<{
    commodityId: number;
    name: string;
    shipyardType: string;
    moduleLevel: number;
  }>;
  technologies: Array<AdminGameDataIdReference & { faction: string }>;
  buildingFunctions: AdminGameDataIdReference[];
  buildings: AdminGameDataIdReference[];
  factions: Array<AdminGameDataKeyReference & { id: number }>;
  torpedoCommodities: Array<{ commodityId: number; name: string }>;
}
