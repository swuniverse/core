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

/** Standard scout outfit: basic modules, computer, a light laser and the Astrometrie-Labor (19006). */
const scoutModules = (lightLaser: number) =>
  [
    10101, 10201, 10301, 10401, 10501, 10601, 11901, 10901, lightLaser, 19006,
  ] as const;
const REBEL_SCOUT_MODULES = scoutModules(10701);
const EMPIRE_SCOUT_MODULES = scoutModules(10731);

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
    // Landeplattform (Rebellen 270101, Imperium 270103).
    key: 'MAXILLIPEDE_LANDING_PLATFORM',
    shipClassKey: 'SALVAGE_FREIGHTER_MAXILLIPEDE',
    trigger: { type: 'RESEARCH', techIds: [270101, 270103] },
  },
  {
    // Kyber-Kristallmine (Rebellen 251101): the research text promises a ship with an
    // Astrometrie-Labor.
    key: 'BRAHATOK_KYBER_MINE',
    shipClassKey: 'REBEL_CORVETTE_BRAHATOK',
    trigger: { type: 'RESEARCH', techIds: [251101] },
    moduleCommodityIds: REBEL_SCOUT_MODULES,
  },
  {
    // Kyber-Kristallmine (Imperium 251103).
    key: 'LISTENER_KYBER_MINE',
    shipClassKey: 'EMPIRE_CORVETTE_LISTENER',
    trigger: { type: 'RESEARCH', techIds: [251103] },
    moduleCommodityIds: EMPIRE_SCOUT_MODULES,
  },
];
