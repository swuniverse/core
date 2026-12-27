import { useState } from 'react';
import { stripShipNameBbCode } from '@swuniverse/shared';
import { ShipName } from '../../../components/ShipName';
import type { ColonyDetailV2 } from '../types';
import { CrewSocialSection } from './CrewSocialSection';
import { LostCrewSection } from './LostCrewSection';
import { NumberInput } from '../../../components/NumberInput';
import { CrewTransferDialog } from '../../../components/spacecraft/CrewTransferDialog';
import { t } from '../../../lib/i18n';

// ─── Panel: Crew ─────────────────────────────────────────────

export function PanelCrew({
  crew,
  social,
  orbitShips,
  onQueueCrewTraining,
  colonyId,
  onCrewTransferred,
  onDisassembleShip: _onDisassembleShip,
}: {
  crew: NonNullable<ColonyDetailV2['crew']>;
  social?: ColonyDetailV2['social'];
  orbitShips: ColonyDetailV2['orbitShips'];
  onQueueCrewTraining: (amount: number) => Promise<void> | void;
  colonyId: number;
  onCrewTransferred: () => void;
  onDisassembleShip: (shipId: number) => Promise<void> | void;
}) {
  const [amount, setAmount] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [beaming, setBeaming] = useState<{ shipId: number; isUnload: boolean } | null>(null);

  const train = async () => {
    setBusy(true);
    setError(null);
    try {
      await onQueueCrewTraining(amount);
      setAmount(1);
    } catch (e: unknown) {
      setError(
        e instanceof Error ? e.message : t('Crew-Ausbildung fehlgeschlagen'),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-2" data-tutorial="colony-social">
      <div className="border border-swu-border bg-swu-surface px-2 py-1.5 text-xs space-y-1">
        <div className="text-[10px] font-bold text-swu-muted uppercase">
          {t('Crew-Übersicht')}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2 text-[10px]">
          <div>
            {t('Kolonie:')}{' '}
            <span className="text-swu-primary font-mono">
              {crew.assignedToColony}/{crew.localLimit}
            </span>
          </div>
          <div>
            {t('In Ausbildung:')}{' '}
            <span className="text-swu-primary font-mono">
              {crew.inTraining}
            </span>
          </div>
          <div>
            {t('Global:')}{' '}
            <span className="text-swu-primary font-mono">
              {crew.globalLimit}
            </span>
          </div>
          <div>
            {t('Verbleibend:')}{' '}
            <span className="text-swu-primary font-mono">
              {crew.remainingGlobal}
            </span>
          </div>
          <div>
            {t('Jetzt trainierbar:')}{' '}
            <span className="text-swu-primary font-mono">
              {crew.trainableNow}
            </span>
          </div>
        </div>
      </div>

      <div className="border border-swu-border bg-swu-surface px-2 py-1.5 text-xs space-y-2">
        <div className="text-[10px] font-bold text-swu-muted uppercase">
          {crew.trainingFacility?.mode === 'ACADEMY'
            ? t('Akademie')
            : t('Kommandozentrale')}
        </div>
        {crew.trainingFacility?.mode === 'CENTRAL' && (
          <div className="text-[10px] text-swu-muted">
            {t('Begrenzte Grundausbildung über die Kommandozentrale: maximal 2 Crew gleichzeitig.')}
          </div>
        )}
        {crew.trainingFacility && !crew.trainingFacility.active && (
          <div className="text-[10px] text-yellow-400">
            {t('Ausbildungsgebäude vorhanden, aber nicht aktiv.')}
          </div>
        )}
        <div className="flex gap-2">
          <NumberInput
            min={1}
            max={Math.max(1, crew.trainableNow)}
            value={amount || ''}
            onChange={(e) =>
              setAmount(Math.max(1, Number(e.target.value) || 1))
            }
            className="w-24 px-2 py-1 bg-swu-bg border border-swu-border rounded text-xs text-swu-primary"
          />
          <button
            onClick={train}
            disabled={
              busy ||
              crew.trainableNow <= 0 ||
              crew.trainingFacility?.active === false
            }
            className="px-3 py-1 bg-swu-accent/20 border border-swu-accent text-swu-accent text-xs font-bold rounded hover:bg-swu-accent/30 disabled:opacity-40"
          >
            {busy ? '...' : t('Ausbilden')}
          </button>
        </div>
        {error && <p className="text-[10px] text-red-400">{error}</p>}
      </div>

      {social ? (
        <CrewSocialSection social={social} />
      ) : (
        <div className="border border-swu-border bg-swu-surface px-2 py-1.5 text-xs text-swu-muted">
          {t('Keine Sozialdaten verfügbar. Bitte Backend/Seite neu laden.')}
        </div>
      )}

      <LostCrewSection />

      <div className="border border-swu-border bg-swu-surface px-2 py-1.5 text-xs">
        <div className="text-[10px] font-bold text-swu-muted uppercase mb-1">
          {t('Orbit-Crew')}
        </div>
        <div className="space-y-1 mb-2">
          {orbitShips.length === 0 ? (
            <div className="text-swu-muted">{t('Keine Schiffe im Orbit.')}</div>
          ) : (
            orbitShips.map((ship) => (
              <div
                key={ship.id}
                className="flex items-center justify-between gap-2 border-b border-swu-border/20 pb-1 last:border-0 last:pb-0"
              >
                <div>
                  <div className="text-swu-primary"><ShipName name={ship.name} /></div>
                  <div className="text-[10px] text-swu-muted">
                    {t('Crew {{crew}} ({{crewRequired}},{{crewMax}})', { crew: ship.crew, crewRequired: ship.crewRequired, crewMax: ship.crewMax || t('kA') })}
                  </div>
                </div>
                <div className="flex gap-1">
                  {/* STU colony menu "Zu Schiff beamen" / "Von Schiff beamen": the colony is the acting source. */}
                  <button
                    type="button"
                    onClick={() => setBeaming({ shipId: ship.id, isUnload: true })}
                    aria-label={t('Crew zur {{name}} transferieren', { name: stripShipNameBbCode(ship.name) })}
                    className="px-2 py-1 rounded bg-swu-accent/15 text-swu-accent"
                  >
                    {t('Zu Schiff transferieren')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setBeaming({ shipId: ship.id, isUnload: false })}
                    aria-label={t('Crew von der {{name}} transferieren', { name: stripShipNameBbCode(ship.name) })}
                    className="px-2 py-1 rounded bg-red-500/10 text-red-300"
                  >
                    {t('Von Schiff transferieren')}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
        <div className="text-[10px] font-bold text-swu-muted uppercase mb-1">
          {t('Warteschlange')}
        </div>
        {crew.trainingQueue.length === 0 ? (
          <div className="text-swu-muted">{t('Keine aktive Ausbildung.')}</div>
        ) : (
          <div className="space-y-1">
            {crew.trainingQueue.map((job) => (
              <div
                key={job.id}
                className="flex justify-between border-b border-swu-border/20 pb-1 last:border-0 last:pb-0"
              >
                <span className="text-swu-primary">{t('{{amount}} Crew', { amount: job.amount })}</span>
                <span className="text-swu-muted">{t('nächster Tick')}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      {beaming && (
        <CrewTransferDialog
          source={{ type: 'COLONY', id: colonyId }}
          target={{ type: 'SHIP', id: beaming.shipId }}
          isUnload={beaming.isUnload}
          onTransfer={onCrewTransferred}
          onClose={() => setBeaming(null)}
        />
      )}
    </section>
  );
}
