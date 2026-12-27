import { useEffect, useState } from 'react';
import type { StationExpansionOptionDto } from '@swuniverse/shared';
import { api } from '../../services/api';
import { useToastSetter } from '../Toast';
import { t } from '../../lib/i18n';

type StationExpansionPanelProps = {
  stationId: number;
  onExpanded: () => Promise<void> | void;
};

export function StationExpansionPanel({
  stationId,
  onExpanded,
}: StationExpansionPanelProps) {
  const [options, setOptions] = useState<StationExpansionOptionDto[]>([]);
  const setError = useToastSetter('error');
  const [building, setBuilding] = useState<string | null>(null);
  const [specials, setSpecials] = useState<Record<string, number[]>>({});

  function toggleSpecial(classKey: string, commodityId: number) {
    setSpecials((current) => {
      const chosen = current[classKey] ?? [];
      return {
        ...current,
        [classKey]: chosen.includes(commodityId)
          ? chosen.filter((id) => id !== commodityId)
          : [...chosen, commodityId],
      };
    });
  }

  useEffect(() => {
    let current = true;
    api
      .get<StationExpansionOptionDto[]>(
        `/spacecraft/${stationId}/construction/expansion-options`,
      )
      .then((data) => {
        if (current) setOptions(data);
      })
      .catch((reason: unknown) => {
        if (current)
          setError(
            reason instanceof Error
              ? reason.message
              : t('Stationskosten konnten nicht geladen werden'),
          );
      });
    return () => {
      current = false;
    };
  }, [stationId, setError]);

  async function expand(classKey: string) {
    setBuilding(classKey);
    setError(null);
    try {
      await api.post(`/spacecraft/${stationId}/construction/expand`, {
        classKey,
        specialModuleCommodityIds: specials[classKey] ?? [],
      });
      await onExpanded();
    } catch (reason: unknown) {
      setError(
        reason instanceof Error
          ? reason.message
          : t('Station konnte nicht ausgebaut werden'),
      );
    } finally {
      setBuilding(null);
    }
  }

  return (
    <section className="border border-swu-border bg-swu-surface p-2">
      <h2 className="mb-2 text-sm font-bold text-swu-primary">
        {t('Station ausbauen')}
      </h2>
      <div className="space-y-2">
        {options.map((option) => (
          <article
            key={option.classKey}
            className="border border-swu-border/70 bg-black/20 p-2 text-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-bold text-swu-accent">{option.name}</h3>
                <p className="text-swu-muted">{t('Bauzeit: {{buildTimeTicks}} Ticks', { buildTimeTicks: option.buildTimeTicks })}</p>
              </div>
              <button
                type="button"
                disabled={!option.canStart || building !== null}
                onClick={() => void expand(option.classKey)}
                className="border border-swu-border px-2 py-1 text-swu-primary disabled:opacity-40"
              >
                {t('Station ausbauen')}
              </button>
            </div>
            <p className={option.workbees.sufficient ? 'text-emerald-300' : 'text-red-300'}>
              {t('{{docked}} / {{required}} Arbeitsdroiden', { docked: option.workbees.docked, required: option.workbees.required })}
            </p>
            {!option.location.allowed && (
              <p className="text-red-300">{t('Standort nicht geeignet')}</p>
            )}
            {option.limit.reached && (
              <p className="text-red-300">{t('Stationslimit erreicht')}</p>
            )}
            <ul className="mt-1">
              {option.modules.map((module) => (
                <li
                  key={module.commodityId}
                  className={module.sufficient ? 'text-emerald-300' : 'text-red-300'}
                >
                  <span>{module.name}</span>: {module.stored} / {module.required}
                </li>
              ))}
            </ul>
            {option.specialModules.length > 0 && (
              <fieldset className="mt-1">
                <legend className="font-bold text-swu-primary">{t('Auswahl der Spezialmodule')}</legend>
                {option.specialModules.map((module) => (
                  <label
                    key={module.commodityId}
                    className={`flex items-center gap-1 ${module.stored > 0 ? '' : 'text-swu-muted'}`}
                  >
                    <input
                      type="checkbox"
                      disabled={module.stored < 1}
                      checked={(specials[option.classKey] ?? []).includes(module.commodityId)}
                      onChange={() => toggleSpecial(option.classKey, module.commodityId)}
                    />
                    {t('{{name}} ({{stored}} geladen)', { name: module.name, stored: module.stored })}
                  </label>
                ))}
              </fieldset>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
