import { useState } from 'react';
import { WsEventType, type FrontMissionUpdate } from '@swuniverse/shared';
import { useSocket } from '../../hooks/use-socket';
import { MISSION_TEXT } from '../../lib/front-missions';
import { ControlBar, signed } from '../starmap/CivilWarOverlay';
import { Dialog } from './FieldContextPanel';
import { t } from '../../lib/i18n';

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
        label={t('Galaktischer Bürgerkrieg')}
        title={update.result ? t('✓ Auftrag erfüllt') : t('Auftrag nicht gewertet')}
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
        {t('{{points}} Punkte für {{faction}} · +{{prestige}} Ansehen', { points: Math.abs(r.after - r.before), faction: r.faction === 1 ? t('die Rebellenallianz') : t('das Imperium'), prestige: r.prestige })}
      </p>
      {r.takeoverBonus > 0 && (
        <p className="text-swu-warning">
          {t('{{systemName}} ist jetzt unter eurer Kontrolle! Davon {{takeoverBonus}} Ansehen als Bonus.', { systemName: r.systemName, takeoverBonus: r.takeoverBonus })}
        </p>
      )}
      <div>
        <p className="flex justify-between">
          <span className="text-swu-muted">{t('Kontrolle')}</span>
          <span className="tabular-nums">
            {signed(r.before)} → {signed(r.after)}
          </span>
        </p>
        <ControlBar score={r.after} />
      </div>
    </div>
  );
}
