export type ShipGiftTrigger =
  | { type: 'FIRST_COLONY' }
  | { type: 'RESEARCH'; techIds: number[] };

export interface ShipGiftDef {
  key: string;
  shipClassKey: string;
  trigger: ShipGiftTrigger;
  /** Module outfit for hulls without a hangar definition; absent means the hangar default. */
  moduleCommodityIds?: readonly number[];
}

/** Standard scout outfit: basic modules, computer, a light laser and the Astrometrie-Labor. */
const scoutModules = (lightLaser: number) =>
  [
    800000010, 800000033, 800000062, 800000072, 800000086, 800000098, 800000200, 800000134, lightLaser, 800000264,
  ] as const;
const REBEL_SCOUT_MODULES = scoutModules(800000104);
const EMPIRE_SCOUT_MODULES = scoutModules(800000110);

/** Order 66 text sent to the receiving player only. */
export const SHIP_GIFT_MESSAGE =
  'Ihre Fortschritte sind beeindruckend! Zum weiteren Aufbau wurde Ihnen ein Schiff abkommandiert.';

/** Sent once to pilots whose scout was handed out without computer and weapons. */
export const SCOUT_SABOTAGE_MESSAGE =
  'Saboteure haben bei der Endmontage Ihres Aufklärers Computer und Waffen manipuliert, aber keine Sorge, ein Trupp Anzellaner wurde bereits geschickt und repariert die betroffenen Systeme.';

export const SHIP_GIFTS: ShipGiftDef[] = [
  {
    key: 'SHEATHIPEDE_FIRST_COLONY',
    shipClassKey: 'SALVAGE_SHUTTLE_SHEATHIPEDE',
    trigger: { type: 'FIRST_COLONY' },
  },
  {
    // Landeplattform (Rebellen 800900378, Imperium 800900137).
    key: 'MAXILLIPEDE_LANDING_PLATFORM',
    shipClassKey: 'SALVAGE_FREIGHTER_MAXILLIPEDE',
    trigger: { type: 'RESEARCH', techIds: [800900378, 800900137] },
  },
  {
    // Kyber-Kristallmine (Rebellen 800900340): the research text promises a ship with an
    // Astrometrie-Labor.
    key: 'BRAHATOK_KYBER_MINE',
    shipClassKey: 'REBEL_CORVETTE_BRAHATOK',
    trigger: { type: 'RESEARCH', techIds: [800900340] },
    moduleCommodityIds: REBEL_SCOUT_MODULES,
  },
  {
    // Kyber-Kristallmine (Imperium 800900099).
    key: 'LISTENER_KYBER_MINE',
    shipClassKey: 'EMPIRE_CORVETTE_LISTENER',
    trigger: { type: 'RESEARCH', techIds: [800900099] },
    moduleCommodityIds: EMPIRE_SCOUT_MODULES,
  },
];
