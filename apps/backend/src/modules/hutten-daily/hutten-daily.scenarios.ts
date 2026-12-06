import type {
  HuttenAssignmentParams,
  HuttenDailyAssignment,
} from './entities/hutten-daily-assignment.entity';
import type { HuttenMissionDef } from './hutten-daily.pool';

export const HUTTEN_SCENARIOS = Symbol('HUTTEN_SCENARIOS');

/** Schnittstelle zwischen dem Rahmen (Annehmen, Ablauf) und dem Ablauf eines Auftrags im Spiel. */
export interface HuttenScenarioPort {
  /** Optional: der Sektor, den der Auftrag dem Spieler nennt (z. B. im Gegnerraum). Sonst wählt der Rahmen frei. */
  pickSector?(userId: number, mission: HuttenMissionDef): Promise<HuttenAssignmentParams['sector'] | null>;
  /** Beim Annehmen: Trümmerfelder, Schiffe usw. anlegen. Liefert Ergänzungen für `params`. */
  start(
    assignment: HuttenDailyAssignment,
    mission: HuttenMissionDef,
    now: Date,
    expiresAt: Date,
  ): Promise<Partial<HuttenAssignmentParams>>;
  /** Am Ende (erfüllt, gescheitert, abgelaufen): alles Angelegte samt Ware wieder entfernen. */
  cleanup(
    assignment: HuttenDailyAssignment,
    mission: HuttenMissionDef,
  ): Promise<void>;
}
