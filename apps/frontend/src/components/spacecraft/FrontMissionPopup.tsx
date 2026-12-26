import { useState } from 'react';
import { WsEventType, type FrontMissionUpdate } from '@swuniverse/shared';
import { useSocket } from '../../hooks/use-socket';
import { MISSION_TEXT } from '../../lib/front-missions';
import { ControlBar, signed } from '../starmap/CivilWarOverlay';
import { Dialog } from './FieldContextPanel';

/** Reports aboard that an ordinary ship action fulfilled a front mission, or why it did not count. */
export function FrontMissionPopup() {
  const [update, setUpdate] = useState<FrontMissionUpdate | null>(null);
  useSocket(WsEventType.FRONT_MISSION_UPDATED, (payload) => {
    const next = payload as FrontMissionUpdate;
    if (next.result || next.error) setUpdate(next);
  });
  if (!update) return null;
  return (
    // Above the scan and transfer windows, which open at the same moment.
    <div className="relative z-[60]">
      <Dialog
        label="Galaktischer Bürgerkrieg"
        title={update.result ? '✓ Auftrag erfüllt' : 'Auftrag nicht gewertet'}
        onClose={() => setUpdate(null)}
      >
        {update.result ? (
          <MissionResult result={update.result} />
        ) : (
          <p>{update.error}</p>
        )}
      </Dialog>
    </div>
  );
}

function MissionResult({
  result: r,
}: {
  result: NonNullable<FrontMissionUpdate['result']>;
}) {
  return (
    <div className="space-y-2">
      <p>
        <strong>{MISSION_TEXT[r.kind].name}</strong> · {r.systemName}
        {r.targetName && ` · ${r.targetName}`}
      </p>
      <p className="font-bold text-swu-positive">
        {Math.abs(r.after - r.before)} Punkte für{' '}
        {r.faction === 1 ? 'die Rebellenallianz' : 'das Imperium'} · +
        {r.prestige} Ansehen
      </p>
      {r.takeoverBonus > 0 && (
        <p className="text-swu-warning">
          {r.systemName} ist jetzt unter eurer Kontrolle! Davon{' '}
          {r.takeoverBonus} Ansehen als Bonus.
        </p>
      )}
      <div>
        <p className="flex justify-between">
          <span className="text-swu-muted">Kontrolle</span>
          <span className="tabular-nums">
            {signed(r.before)} → {signed(r.after)}
          </span>
        </p>
        <ControlBar score={r.after} />
      </div>
    </div>
  );
}
