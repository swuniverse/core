/** STU `SpacecraftDestructionCauseEnum`; decides the history text. */
export enum SpacecraftDestructionCause {
  FIELD_DAMAGE = 'FIELD_DAMAGE',
  SHIP_FIGHT = 'SHIP_FIGHT',
  ALERT_YELLOW = 'ALERT_YELLOW',
  ALERT_RED = 'ALERT_RED',
  ESCAPE_TRACTOR = 'ESCAPE_TRACTOR',
  SELF_DESTRUCTION = 'SELF_DESTRUCTION',
  ANOMALY_DAMAGE = 'ANOMALY_DAMAGE',
}

/** STU `SpacecraftDestroyerInterface`; `shipId` only for a ship that fired the kill. */
export interface SpacecraftDestroyer {
  userId: number;
  name: string;
  shipId?: number;
}
