import { useEffect, useState } from 'react';
import type { ColonyDetailV2 } from '../types';
import { COLONY_MESSAGE_BB_TAGS } from '../../../components/BbCodeText';
import { NumberInput } from '../../../components/NumberInput';
import { t } from '../../../lib/i18n';

type PanelSettingsProps = {
  colonyName: string;
  population: ColonyDetailV2['population'];
  options?: ColonyDetailV2['options'];
  onRenameColony: (name: string) => Promise<void> | void;
  onSetPopulationLimit: (limit: number) => Promise<void> | void;
  onSetImmigration: (enabled: boolean) => Promise<void> | void;
  onSetColonyMessage: (message: string | null) => Promise<void> | void;
  onGiveUpColony?: (confirmation: string) => Promise<void> | void;
};

export function PanelSettings({
  colonyName,
  population,
  options,
  onRenameColony,
  onSetPopulationLimit,
  onSetImmigration,
  onSetColonyMessage,
  onGiveUpColony,
}: PanelSettingsProps) {
  const [name, setName] = useState(options?.name ?? colonyName);
  const [populationLimit, setPopulationLimit] = useState(
    options?.populationLimit ?? population.populationLimit ?? 0,
  );
  const [immigrationEnabled, setImmigrationEnabled] = useState(
    options?.immigrationEnabled ?? population.immigrationEnabled ?? true,
  );
  const [message, setMessage] = useState(options?.colonyMessage ?? '');
  const [status, setStatus] = useState<string | null>(null);
  const [giveUpConfirmation, setGiveUpConfirmation] = useState('');

  useEffect(() => {
    setName(options?.name ?? colonyName);
    setPopulationLimit(
      options?.populationLimit ?? population.populationLimit ?? 0,
    );
    setImmigrationEnabled(
      options?.immigrationEnabled ?? population.immigrationEnabled ?? true,
    );
    setMessage(options?.colonyMessage ?? '');
    // Only a changed setting resets the form, not every reload of the colony.
  }, [
    colonyName,
    options?.name,
    options?.populationLimit,
    options?.immigrationEnabled,
    options?.colonyMessage,
    population.populationLimit,
    population.immigrationEnabled,
  ]);

  const runOptionAction = async (
    label: string,
    action: () => Promise<void> | void,
  ) => {
    setStatus(null);
    try {
      await action();
      setStatus(t('{{label}} gespeichert', { label }));
    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : t('{{label}} fehlgeschlagen', { label }),
      );
    }
  };

  return (
    <div className="space-y-2 text-xs" data-tutorial="colony-settings">
      <section className="overflow-hidden border border-swu-border bg-swu-surface">
        <div className="px-3 py-1.5 text-center text-[10px] font-bold text-swu-muted uppercase border-b border-swu-border">
          {t('Kolonieoptionen')}
        </div>
        <div className="grid grid-cols-1 gap-2 p-2 lg:grid-cols-2">
          <label className="space-y-1">
            <span className="block text-[10px] font-bold text-swu-muted uppercase">
              {t('Koloniename')}
            </span>
            <div className="flex gap-2">
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="min-w-0 flex-1 px-2 py-1 bg-swu-bg border border-swu-border rounded text-xs text-swu-primary"
              />
              <button
                onClick={() =>
                  runOptionAction(t('Name'), () => onRenameColony(name))
                }
                className="px-2 py-1 rounded border border-swu-border text-swu-primary hover:border-swu-accent"
              >
                {t('Speichern')}
              </button>
            </div>
          </label>

          <label className="space-y-1">
            <span className="block text-[10px] font-bold text-swu-muted uppercase">
              {t('Bevölkerungslimit')}
            </span>
            <div className="flex gap-2">
              <NumberInput
                min={0}
                value={populationLimit}
                onChange={(event) =>
                  setPopulationLimit(
                    Math.max(0, Number(event.target.value) || 0),
                  )
                }
                className="min-w-0 flex-1 px-2 py-1 bg-swu-bg border border-swu-border rounded text-xs text-swu-primary"
              />
              <button
                onClick={() =>
                  runOptionAction(t('Bevölkerungslimit'), () =>
                    onSetPopulationLimit(populationLimit),
                  )
                }
                className="px-2 py-1 rounded border border-swu-border text-swu-primary hover:border-swu-accent"
              >
                {t('Setzen')}
              </button>
              <button
                onClick={() =>
                  runOptionAction(t('Bevölkerungslimit'), () =>
                    onSetPopulationLimit(0),
                  )
                }
                className="px-2 py-1 rounded border border-swu-border text-swu-muted hover:border-swu-accent"
              >
                {t('Aufheben')}
              </button>
            </div>
            <div className="text-[10px] text-swu-muted">
              {t('0 = kein Limit · aktuell {{current}}/{{max}}', { current: population.current, max: population.max })}
            </div>
            {populationLimit > 0 && populationLimit < population.current && (
              <div className="text-[10px] text-amber-300">
                {t('Arbeitslose oberhalb des Limits wandern beim nächsten Haupttick aus.')}
              </div>
            )}
          </label>

          <div className="lg:col-span-2 rounded border border-swu-border/60 bg-swu-bg px-3 py-2 flex items-center justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold text-swu-muted uppercase">
                {t('Einwanderung')}
              </div>
              <div className="text-swu-muted">
                {t('Neue Einwohner entstehen nur bei aktivierter Einwanderung, freiem Wohnraum und Grundversorgung.')}
              </div>
            </div>
            <button
              onClick={() =>
                runOptionAction(t('Einwanderung'), async () => {
                  const next = !immigrationEnabled;
                  setImmigrationEnabled(next);
                  await onSetImmigration(next);
                })
              }
              className={`px-3 py-1 rounded border ${
                immigrationEnabled
                  ? 'border-green-500/50 text-green-400'
                  : 'border-red-500/50 text-red-400'
              }`}
            >
              {immigrationEnabled ? t('Erlaubt') : t('Gesperrt')}
            </button>
          </div>

          <label className="lg:col-span-2 space-y-1">
            <span className="block text-[10px] font-bold text-swu-muted uppercase">
              {t('Koloniebotschaft')}
            </span>
            <textarea
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              rows={4}
              maxLength={2000}
              placeholder={t('BBCode-Botschaft für diese Kolonie')}
              className="w-full px-2 py-1 bg-swu-bg border border-swu-border rounded text-xs text-swu-primary resize-y"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] text-swu-muted">
                {t('{{total}}/2000 Zeichen · BBCode: {{value}}', { total: message.length, value: COLONY_MESSAGE_BB_TAGS.map((tag) =>
                  tag === 'color' ? '[color=#hex]' : `[${tag}]`,
                ).join(' ') })}
              </span>
              <div className="flex gap-2">
                <button
                  onClick={() =>
                    runOptionAction(t('Koloniebotschaft'), () =>
                      onSetColonyMessage(message.trim() || null),
                    )
                  }
                  className="px-2 py-1 rounded border border-swu-border text-swu-primary hover:border-swu-accent"
                >
                  {t('Speichern')}
                </button>
                <button
                  onClick={() =>
                    runOptionAction(t('Koloniebotschaft'), () =>
                      onSetColonyMessage(null),
                    )
                  }
                  className="px-2 py-1 rounded border border-swu-border text-swu-muted hover:border-swu-accent"
                >
                  {t('Leeren')}
                </button>
              </div>
            </div>
          </label>
        </div>
        {status && (
          <div className="px-3 py-1.5 border-t border-swu-border/40 text-[10px] text-swu-muted">
            {status}
          </div>
        )}
      </section>

      {onGiveUpColony && (
        <section className="overflow-hidden border border-red-500/40 bg-swu-surface">
          <div className="px-3 py-1.5 text-center text-[10px] font-bold text-red-300 uppercase border-b border-red-500/30">
            {t('Danger Zone · Kolonie aufgeben')}
          </div>
          <div className="space-y-2 p-2">
            <p className="text-red-200">
              {t('Diese Kolonie wird herrenlos. Gebäude und Storage bleiben zurück, alle Gebäude werden deaktiviert, laufende Aufträge abgebrochen und Crew flüchtet. Andere Spieler können die Kolonie später übernehmen.')}
            </p>
            <p className="text-swu-muted">
              {t('Starterkolonien können nicht aufgegeben werden. Gib zur Bestätigung exakt den Kolonienamen ein:')}
              <span className="ml-1 font-mono text-swu-primary">
                {colonyName}
              </span>
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                value={giveUpConfirmation}
                onChange={(event) => setGiveUpConfirmation(event.target.value)}
                placeholder={colonyName}
                className="min-w-0 flex-1 px-2 py-1 bg-swu-bg border border-red-500/40 rounded text-xs text-red-100"
              />
              <button
                disabled={giveUpConfirmation !== colonyName}
                onClick={() =>
                  runOptionAction(t('Kolonie aufgeben'), () =>
                    onGiveUpColony(giveUpConfirmation),
                  )
                }
                className="px-3 py-1 rounded border border-red-500/60 text-red-300 hover:bg-red-500/10 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {t('Kolonie aufgeben')}
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
