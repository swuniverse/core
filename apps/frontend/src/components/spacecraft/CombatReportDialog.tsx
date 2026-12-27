import { ShipName } from '../ShipName';
import { BbCodeText } from '../BbCodeText';
import { stripShipNameBbCode } from '@swuniverse/shared';
import { t } from '../../lib/i18n';
export type CombatReport = {
  attacker?: { name: string };
  defender?: { name: string };
  parties?: {
    attacker: Array<{ id: number; name: string; destroyed: boolean }>;
    defender: Array<{ id: number; name: string; destroyed: boolean }>;
  };
  rounds: Array<{
    number: number;
    lines: Array<{ kind: string; text: string; emphasis: string }>;
  }>;
  outcome: {
    winner: string;
    attackerDestroyed?: boolean;
    defenderDestroyed?: boolean;
    destroyedShipIds?: number[];
  };
  /** STU information lines above the log, e.g. the alert reaction header. */
  information?: string[];
};

const EMPHASIS_COLORS: Record<string, string> = { critical: '#fca5a5', warning: '#fcd34d' };

/** Combat log as Meldungsbox lines, like STU's fight infos: no summary, just the rounds (sh-AUD-09b). */
export function combatReportLines(report: CombatReport): string[] {
  const lines = report.rounds.flatMap((round) =>
    round.lines.map((line) => {
      const color = EMPHASIS_COLORS[line.emphasis];
      return color ? `[color=${color}]${line.text}[/color]` : line.text;
    }),
  );
  return lines.length > 0 ? lines : [t('Angriff durchgeführt')];
}

/** Alert fights an action ran into (flight, system entry, hyperdrive off), each under its header. */
export function combatReportsLines(reports: CombatReport[] = []): string[] {
  return reports.flatMap((report) => [...(report.information ?? []), ...combatReportLines(report)]);
}

/**
 * STU `AttackSpacecraft`: a fleet fight (more than two ships) shows only "Angriff durchgeführt", its log behind
 * "Kampflog einsehen"; a destroyed attacking ship gets the whole log in the Meldungsbox.
 */
export function combatActionResult(report: CombatReport, attackerId: number): [string[], CombatReport?] {
  const ships = (report.parties?.attacker.length ?? 0) + (report.parties?.defender.length ?? 0);
  const attackerDestroyed = report.outcome.attackerDestroyed || report.outcome.destroyedShipIds?.includes(attackerId);
  return ships > 2 && !attackerDestroyed ? [[t('Angriff durchgeführt')], report] : [combatReportLines(report)];
}

export function CombatReportDialog({
  report,
  onClose,
}: {
  report: CombatReport;
  onClose: () => void;
}) {
  const lines = report.rounds.flatMap((round) =>
    round.lines.map((line) => ({ ...line, round: round.number })),
  );
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('Kampfbericht')}
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"
    >
      <section className="w-full max-w-2xl border border-swu-border bg-swu-bg text-sm">
        <header className="flex items-center justify-between border-b border-swu-border px-3 py-2">
          <h3 className="font-bold text-swu-primary">
            {t('Kampfbericht ·')}{' '}<ShipName name={report.attacker?.name ?? t('Angreifer')} />{' '}{t('gegen')}{' '}
            <ShipName name={report.defender?.name ?? t('Verteidiger')} />
          </h3>
          <button type="button" onClick={onClose}>
            {t('Schließen')}
          </button>
        </header>
        <div className="max-h-[65vh] overflow-auto p-3">
          {report.parties && (
            <div className="mb-3 grid grid-cols-2 gap-3 border-b border-swu-border pb-3">
              {(['attacker', 'defender'] as const).map((side) => (
                <div key={side}>
                  <h4 className="font-bold text-swu-primary">
                    {side === 'attacker' ? t('Angreifer') : t('Verteidiger')} ({report.parties?.[side].length ?? 0})
                  </h4>
                  {report.parties?.[side].map((ship) => (
                    <p key={ship.id} className={ship.destroyed ? 'text-red-300' : ''}>
                      <ShipName name={ship.name} />{ship.destroyed ? ` ${t('· zerstört')}` : ''}
                    </p>
                  ))}
                </div>
              ))}
            </div>
          )}
          {lines.map((line, index) => (
            <p
              key={index}
              className={
                line.emphasis === 'critical'
                  ? 'text-red-300'
                  : line.emphasis === 'warning'
                    ? 'text-amber-300'
                    : 'text-swu-text'
              }
            >
              <BbCodeText text={line.text} as="span" inlineOnly />
            </p>
          ))}
          <p className="mt-3 border-t border-swu-border pt-2 font-bold text-swu-primary">
            {t('Ergebnis: {{value}}', { value: report.outcome.winner === 'draw'
              ? t('Unentschieden')
              : t('{{value}} gewinnt', { value: stripShipNameBbCode(report.outcome.winner === 'attacker' ? (report.attacker?.name ?? t('Angreifer')) : (report.defender?.name ?? t('Verteidiger'))) }) })}
          </p>
        </div>
      </section>
    </div>
  );
}
