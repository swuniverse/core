interface FightLogLine {
  text: string;
  sourceId?: number;
  targetId?: number;
}

interface FightLog {
  rounds: Array<{ lines: FightLogLine[] }>;
}

interface AttributedLine {
  text: string;
  /** Absent for lines without recipient; a shot always has one. */
  shot?: { senderId?: number; recipientId?: number };
}

/**
 * STU `MessageCollection`: a shot line and the damage lines of its target that
 * follow it form one message from the shooter's owner to the target's owner.
 * Everything else (preparation, field effects) has no recipient.
 */
function attribute(log: FightLog, owners: Map<number, number>): AttributedLine[] {
  return log.rounds.flatMap(({ lines }) => {
    let shot: { sourceId: number; targetId: number } | null = null;
    return lines.map(({ text, sourceId, targetId }) => {
      if (sourceId != null && targetId != null) shot = { sourceId, targetId };
      else if (shot?.targetId !== sourceId) shot = null;
      return shot
        ? { text, shot: { senderId: owners.get(shot.sourceId), recipientId: owners.get(shot.targetId) } }
        : { text };
    });
  });
}

/** STU `getRecipientIds`: every player whose ship was shot at. */
export function fightLogRecipients(log: FightLog, owners: Map<number, number>): number[] {
  return [...new Set(attribute(log, owners).flatMap(({ shot }) => (shot?.recipientId == null ? [] : [shot.recipientId])))];
}

/** STU `getInformationDump($userId)`: own shots fired or taken plus lines without recipient. */
export function fightLogFor(log: FightLog, owners: Map<number, number>, userId: number): string {
  return attribute(log, owners)
    .filter(({ shot }) => !shot || shot.recipientId === userId || shot.senderId === userId)
    .map(({ text }) => text)
    .join('\n');
}
