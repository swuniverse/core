import { useState } from 'react';
import { api } from '../../services/api';
import { CommunicationDrawer } from './CommunicationDrawer';
import { RepairDialog } from './RepairDialog';
import { combatReportsLines, type CombatReport } from './CombatReportDialog';
import { t } from '../../lib/i18n';

interface ShipQuickActionsProps {
  shipId: number;
  onRefresh: () => void;
  onInfo: () => void;
  standby: boolean;
  onNavigation: () => void;
  onSensors: () => void;
  /** STU `hasLss`: the LSS filter needs long range sensors. */
  sensorsAvailable?: boolean;
  /** STU `canBeRepaired`. */
  repairAvailable?: boolean;
  /** STU `IS_MAP_BUTTON_VISIBLE`: the ship's layer is known. */
  mapAvailable?: boolean;
  /** Alert fight after standby drops hyperdrive or cloak. */
  onActionResult?: (lines: string[]) => void;
}

type QuickAction = {
  label: string;
  icon: string;
  action?:
    | 'refresh'
    | 'info'
    | 'communication'
    | 'repair'
    | 'standby'
    | 'navigation'
    | 'sensors';
  target?: string;
  disabled?: boolean;
};

const ACTIONS: QuickAction[] = [
  { get label() { return t('Aktualisieren'); }, icon: 'update0.png', action: 'refresh' },
  { get label() { return t('Schiffsinformationen anzeigen'); }, icon: 'info1.png', action: 'info' },
  { get label() { return t('Kommunikation'); }, icon: 'msg1.png', action: 'communication' },
  { get label() { return t('LSS-Filtermenü öffnen'); }, icon: 'lss_button1.png', action: 'sensors' },
  { get label() { return t('Karte anzeigen'); }, icon: 'map1.png', action: 'navigation' },
  {
    get label() { return t('Energieverbrauch minimieren'); },
    icon: 'shutdown1.png',
    action: 'standby',
  },
  { get label() { return t('Reparaturoptionen anzeigen'); }, icon: 'rep1.png', action: 'repair' },
];

export function ShipQuickActions({
  shipId,
  onRefresh,
  onInfo,
  standby,
  onNavigation,
  onSensors,
  sensorsAvailable = true,
  repairAvailable = true,
  mapAvailable = true,
  onActionResult,
}: ShipQuickActionsProps) {
  const [dialog, setDialog] = useState<'communication' | 'repair' | null>(null);

  function activate(action: QuickAction) {
    if (action.disabled) return;
    if (action.action === 'refresh') return onRefresh();
    if (action.action === 'info') return onInfo();
    if (action.action === 'navigation') return onNavigation();
    if (action.action === 'sensors') return onSensors();
    if (action.action === 'standby') {
      void api
        .patch<{ combatReports?: CombatReport[] }>(`/spacecraft/${shipId}/operating-mode`, {
          operatingMode: standby ? 'NORMAL' : 'STANDBY',
        })
        .then((result) => {
          const lines = combatReportsLines(result?.combatReports);
          if (lines.length) onActionResult?.(lines);
          onRefresh();
        });
      return;
    }
    if (action.action === 'communication' || action.action === 'repair') {
      setDialog(action.action);
      return;
    }
    document
      .getElementById(action.target!)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <>
      <div
        className="flex flex-wrap gap-1"
        role="toolbar"
        data-tutorial="ship-actions"
        aria-label={t('Schiffsaktionen')}
      >
        {ACTIONS.filter(
          (action) =>
            (action.action !== 'sensors' || sensorsAvailable) &&
            (action.action !== 'repair' || repairAvailable) &&
            (action.action !== 'navigation' || mapAvailable),
        ).map((action, index) => (
          <button
            key={`${action.action ?? action.target ?? action.label}-${index}`}
            type="button"
            onClick={() => activate(action)}
            disabled={action.disabled}
            aria-pressed={action.action === 'standby' ? standby : undefined}
            className="rounded border border-swu-border bg-black/30 p-1 hover:border-swu-accent focus:outline-none focus:ring-1 focus:ring-swu-accent aria-pressed:border-amber-400 aria-pressed:bg-amber-950/30 disabled:cursor-not-allowed disabled:opacity-40"
            aria-label={
              action.disabled
                ? t('{{label}} (nicht verfügbar)', { label: action.label })
                : action.label
            }
            title={
              action.disabled
                ? t('{{label}}: in SWU noch nicht verfügbar', { label: action.label })
                : action.label
            }
          >
            <img
              src={`/assets/buttons/${action.icon}`}
              alt=""
              className="size-5 object-contain"
            />
          </button>
        ))}
      </div>

      {dialog === 'repair' && (
        <RepairDialog
          shipId={shipId}
          onClose={() => setDialog(null)}
          onComplete={onRefresh}
        />
      )}

      {dialog === 'communication' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('Kommunikation')}
          className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setDialog(null);
          }}
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-swu-border bg-swu-bg p-3 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-swu-primary">
                {t('Kommunikation')}
              </h2>
              <button
                type="button"
                autoFocus
                onClick={() => setDialog(null)}
                className="text-xs text-swu-muted hover:text-swu-primary"
              >
                {t('Schließen')}
              </button>
            </div>
            <CommunicationDrawer
              shipId={shipId}
              onClose={() => setDialog(null)}
            />
          </div>
        </div>
      )}
    </>
  );
}
