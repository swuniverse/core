import { useMemo, useState } from 'react';
import {
  crewNegativeEffect,
  generatedCrew,
  lifeStandardPercent,
} from '@swuniverse/shared';
import type { ColonyDetailV2 } from '../types';
import { NumberInput as NumberField } from '../../../components/NumberInput';
import { t } from '../../../lib/i18n';

export function CrewSocialSection({
  social,
}: {
  social: NonNullable<ColonyDetailV2['social']>;
}) {
  const [primary, setPrimary] = useState(
    social.calculatorDefaults.primaryEffect,
  );
  const [secondary, setSecondary] = useState(
    social.calculatorDefaults.secondaryEffect,
  );
  const [workers, setWorkers] = useState(social.calculatorDefaults.workers);
  const [misery, setMisery] = useState(social.calculatorDefaults.misery);
  const [lifeStandardAbsolute, setLifeStandardAbsolute] = useState(
    social.calculatorDefaults.lifeStandardAbsolute,
  );
  const [population, setPopulation] = useState(
    social.calculatorDefaults.population,
  );
  const [accountPopulation, setAccountPopulation] = useState(
    social.calculatorDefaults.accountPopulation,
  );
  const calculatedCrew = useMemo(() => {
    // Der Lebensstandard zählt accountweit: alle Kolonien teilen einen Pool.
    return generatedCrew({
      primaryEffect: primary,
      secondaryEffect: secondary,
      workers,
      negativeEffect: crewNegativeEffect(population, misery),
      lifeStandardPercent: lifeStandardPercent(accountPopulation, lifeStandardAbsolute),
    });
  }, [
    primary,
    secondary,
    workers,
    lifeStandardAbsolute,
    population,
    accountPopulation,
    misery,
  ]);

  return (
    <div className="space-y-2 text-xs">
      <section className="overflow-hidden border border-swu-border bg-swu-surface">
        <div className="px-3 py-1.5 text-center text-[10px] font-bold text-swu-muted uppercase border-b border-swu-border">
          {t('Crewberechnung dieser Kolonie')}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-swu-border/30">
          <SocialRow
            label={social.local.primaryEffect.name}
            value={social.local.primaryEffect.value}
          />
          <SocialRow
            label={social.local.secondaryEffect.name}
            value={social.local.secondaryEffect.value}
          />
          <SocialRow
            label={t('{{name}} (Account)', { name: social.local.lifeStandard.name })}
            value={`${social.local.accountLifeStandard.percent}%`}
          />
          <SocialRow
            label={t('{{name}} dieser Kolonie', { name: social.local.lifeStandard.name })}
            value={social.local.lifeStandard.absolute}
          />
          <SocialRow
            label={t('Negativeffekt (Bevölkerung)')}
            value={social.local.populationEffect}
          />
          <SocialRow
            label={
              social.local.miseryActive
                ? t('Elend')
                : t('Elend (wirkt noch nicht auf die Crew)')
            }
            value={social.local.misery}
            title={t('Arbeit: {{fromWorkers}} ({{workers}} Arbeiter / 10), Upgrades: {{fromUpgrades}}, Kuppeln: {{fromHousing}}', { fromWorkers: social.local.miseryBreakdown.fromWorkers, workers: social.local.miseryBreakdown.workers, fromUpgrades: social.local.miseryBreakdown.fromUpgrades, fromHousing: social.local.miseryBreakdown.fromHousing })}
          />
          <SocialRow label={t('Erzeugte Crew')} value={social.local.generatedCrew} />
        </div>
      </section>

      <section className="overflow-hidden border border-swu-border bg-swu-surface">
        <div className="px-3 py-1.5 text-center text-[10px] font-bold text-swu-muted uppercase border-b border-swu-border">
          {t('Globale Crewübersicht')}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-swu-border/30">
          <SocialRow
            label={t('Globales Crewlimit')}
            value={social.global.globalCrewLimit}
          />
          <SocialRow
            label={t('Grundversorgung / Bevölkerung (Account)')}
            value={`${social.local.accountLifeStandard.absolute} / ${social.local.accountLifeStandard.population}`}
          />
          <SocialRow
            label={t('Crew auf Schiffen')}
            value={social.global.crewOnShips}
          />
          <SocialRow
            label={t('Verfügbare Crew auf Kolonie')}
            value={social.global.availableCrewOnColony}
          />
          <SocialRow
            label={t('Crew in Ausbildung')}
            value={social.global.inTraining}
          />
          <SocialRow
            label={t('Noch ausbildbar')}
            value={social.global.trainableRemaining}
          />
        </div>
      </section>

      <section className="overflow-hidden border border-swu-border bg-swu-surface">
        <div className="px-3 py-1.5 text-center text-[10px] font-bold text-swu-muted uppercase border-b border-swu-border">
          {t('Lokaler Crewrechner')}
        </div>
        <div className="grid grid-cols-1 gap-2 p-2 md:grid-cols-3">
          <NumberInput
            label={social.local.primaryEffect.name}
            value={primary}
            onChange={setPrimary}
          />
          <NumberInput
            label={social.local.secondaryEffect.name}
            value={secondary}
            onChange={setSecondary}
          />
          <NumberInput
            label={t('Bevölkerung (Kolonie)')}
            value={population}
            onChange={setPopulation}
          />
          <NumberInput label={t('Arbeiter')} value={workers} onChange={setWorkers} />
          <NumberInput label={t('Elend')} value={misery} onChange={setMisery} />
          <NumberInput
            label={t('Grundversorgung (Account, absolut)')}
            value={lifeStandardAbsolute}
            onChange={setLifeStandardAbsolute}
          />
          <NumberInput
            label={t('Bevölkerung (Account)')}
            value={accountPopulation}
            onChange={setAccountPopulation}
          />
          <div className="md:col-span-3 rounded border border-swu-border bg-swu-bg px-3 py-2">
            {t('Errechnete Crew:')}{' '}
            <span className="text-swu-primary font-mono font-bold">
              {calculatedCrew}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}

function SocialRow({
  label,
  value,
  title,
}: {
  label: string;
  value: number | string;
  title?: string;
}) {
  return (
    <div className="px-3 py-2 flex justify-between gap-2" title={title}>
      <span className="font-bold text-swu-primary">{label}</span>
      <span className="font-mono text-swu-muted">{value}</span>
    </div>
  );
}

function NumberInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="space-y-1">
      <span className="block text-[10px] font-bold text-swu-muted uppercase">
        {label}
      </span>
      <NumberField
        value={value}
        onChange={(event) => onChange(Number(event.target.value) || 0)}
        className="w-full px-2 py-1 bg-swu-bg border border-swu-border rounded text-xs text-swu-primary"
      />
    </label>
  );
}
