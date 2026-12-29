import { useState } from 'react';
import type { AdminGameDataReferences } from '@swuniverse/shared';
import { MODULE_SPECIAL_ABILITY_SYSTEMS } from '@swuniverse/shared';
import { NumberInput } from '../../components/NumberInput';
import {
  type Entry,
  type GameDataKind,
  referenceChoices,
  technologyChoices,
  technologyNameChoices,
} from './model';

const inputClass =
  'mt-1 block w-full rounded border border-swu-border bg-swu-surface p-2 text-swu-text';
const buttonClass =
  'rounded border border-swu-border px-3 py-2 text-sm hover:border-swu-accent disabled:opacity-50';

type Choice = { value: string | number; label: string };
type PathPart = string | number;
type Props = {
  kind: GameDataKind;
  form: Entry;
  references?: AdminGameDataReferences;
  selected: boolean;
  jsonDrafts: Record<string, string>;
  setJsonDrafts: (next: Record<string, string>) => void;
  setField: (path: PathPart[], value: unknown) => void;
  setClassCategory: (category: string) => void;
  setNumberError: (path: PathPart[], label: string, invalid: boolean) => void;
  clearNumberErrors: (prefix: string) => void;
};

type Field = {
  key: string;
  label: string;
  type: 'text' | 'number' | 'boolean' | 'select';
  choices?: Choice[];
  required?: boolean;
  clearMode?: 'null' | 'omit';
  disabled?: boolean;
};

const categories = [
  'FIGHTER',
  'FREIGHTER',
  'CORVETTE',
  'FRIGATE',
  'DESTROYER',
  'CRUISER',
  'STATION',
  'ESCAPE_POD',
];
const buildModes = ['HULL', 'MODULE', 'WRECK', 'DROID'];
const moduleCategories = [
  'HULL',
  'COMPUTER',
  'SUBLIGHT_ENGINE',
  'HYPERDRIVE',
  'LIFE_SUPPORT',
  'SENSORS',
  'SPECIAL',
  'TRACTOR_BEAM',
  'WEAPONS',
  'CARGO',
];
const fabricationCategories = [
  'WEAPONS',
  'SHIELDS',
  'DRIVE',
  'HULL',
  'SPECIAL',
];
const shipyardTypes = [
  'HULL',
  'SHIELDS',
  'COMPUTER',
  'SUBLIGHT_DRIVE',
  'SENSORS',
  'HYPERDRIVE',
  'REACTOR',
  'EPS',
  'ENERGY_WEAPON',
  'TORPEDO_BANK',
  'SPECIAL',
];
const shipyardGroups = ['CORE_SYSTEMS', 'DEFENSE_SYSTEMS', 'OFFENSE_SYSTEMS'];
const stationLocations = [
  'EVERYWHERE',
  'OVER_SYSTEM',
  'INSIDE_SYSTEM',
  'OUTSIDE_SYSTEM',
];
const moduleCostFields = [
  'credits',
  'durastahl',
  'kyberKristalle',
  'tibannaGas',
  'beskar',
  'kristallinesSilizium',
  'energiemodule',
  'buildTime',
];
const modulePublicFields = [
  'baseHullPoints',
  'baseSensorRange',
  'baseCargoCapacity',
  'baseCrewCapacity',
  'baseSpeed',
  'canSurfaceScan',
  'hyperdriveRating',
  'baseEvadeChance',
  'baseWarpdriveCapacity',
  'baseEpsCapacity',
  'baseBatteryCapacity',
  'baseReactorOutput',
  'reactorLoad',
];
const moduleSecretFields = [
  'baseDamage',
  'baseShieldStrength',
  'tibannaConsumption',
  'projectileResistances',
  'shieldFamily',
  'torpedoStorageBonus',
  'shuttleLaunchCapacity',
  'weaponFamily',
  'projectileDamageMultiplier',
  'fighterHitFactor',
  'shieldDamageFactor',
  'hullDamageFactor',
];
const crewPositions = [
  'CAPTAIN',
  'COMMAND',
  'SECURITY',
  'SCIENCE',
  'TECHNICAL',
  'NAVIGATION',
];

function staticChoices(values: string[], empty = false): Choice[] {
  return [
    ...(empty ? [{ value: '', label: 'Keine Angabe' }] : []),
    ...values.map((value) => ({ value, label: value })),
  ];
}

function currentChoice(choices: Choice[], value: unknown): Choice[] {
  if (
    value == null ||
    value === '' ||
    choices.some((choice) => String(choice.value) === String(value))
  )
    return choices;
  return [
    { value: value as string | number, label: String(value) },
    ...choices,
  ];
}

function pathKey(path: PathPart[]) {
  return path.map(String).join('.');
}

function labelFor(field: string): string {
  return (
    (
      {
        shipClassKey: 'SWU-Klassenschlüssel',
        moduleLevel: 'Modulstufe',
        epsCost: 'Energiekosten',
        resourceOnly: 'Nur Ressourcen',
        fullyLoadedStart: 'Start voll geladen',
        key: 'Schlüssel',
        name: 'Name',
        category: 'Kategorie',
        role: 'Rolle',
        buildMode: 'Bauart',
        sizeClass: 'Größenklasse',
        hiddenInYard: 'In Werft ausblenden',
        factionKey: 'Fraktion',
        fighterYardDesign: 'Jägerentwurf',
        massProduced: 'Serienbau',
        unlockTechId: 'Forschung',
        buildTimeTicks: 'Bauzeit',
        cargoCapacity: 'Laderaum',
        crewMin: 'Mindestcrew',
        crewMax: 'Maximalcrew',
        hullBase: 'Basishülle',
        shieldBase: 'Basisschild',
        epsBase: 'Basis-EPS',
        batteryBase: 'Batterie',
        reactorBase: 'Reaktor',
        warpdriveBase: 'Antrieb',
        evadeBase: 'Ausweichchance',
        hitChanceBase: 'Trefferchance',
        sensorRangeBase: 'Sensorreichweite',
        torpedoStorageBase: 'Torpedolager',
        flightEnergyCost: 'Flugenergie',
        shuttleSlots: 'Shuttleplätze',
        starterAllowed: 'Als Startschiff zulässig',
        canTransportPopulation: 'Bevölkerung transportieren',
        isNpc: 'NPC',
        isColonizer: 'Kolonieschiff',
        colonizerTier: 'Koloniestufe',
        colonizationBuildingId: 'Koloniegebäude',
        prestige: 'Prestige',
        layoutKey: 'Layoutschlüssel',
        imageKey: 'Grafikschlüssel',
        crewRequired: 'Benötigte Crew',
        hangarCommodityId: 'Hangarware',
        salvageOnly: 'Nur Bergung',
        displayName: 'Anzeigename',
        airfieldFunctionId: 'Flugfeldfunktion',
        startEnergyCost: 'Start-Energiekosten',
        buildEnergyCost: 'Bau-Energiekosten',
        defaultTorpedoCommodityId: 'Standardtorpedo',
        defaultTorpedoAmount: 'Standardtorpedos',
        description: 'Beschreibung',
        maxLevel: 'Maximalstufe',
        queueType: 'Warteschlangentyp',
        itemKey: 'Schlüssel',
        outputCommodityId: 'Ausgabeware',
        outputAmount: 'Ausgabemenge',
        moduleType: 'Modul',
        moduleCategory: 'Modulkategorie',
        fabricationCategory: 'Fertigungskategorie',
        shipyardType: 'Slottyp',
        shipyardGroup: 'Slotgruppe',
        allowedShipClassKeys: 'Zulässige Schiffsklassen',
        moduleClass: 'Modulklasse',
        moduleTier: 'Modulrang',
        researchId: 'Forschung',
        researchRequired: 'Forschungsvoraussetzung',
        faction: 'Fraktion',
        buildingFunctionIds: 'Gebäudefunktionen',
        energyCost: 'Energiekosten',
        populationCost: 'Bevölkerungskosten',
        durationSeconds: 'Fertigungsdauer',
        level: 'Stufe',
        upgradeFactor: 'Aufwertungsfaktor',
        downgradeFactor: 'Abwertungsfaktor',
        crew: 'Crewbedarf (ohne Wirkung)',
        defaultFactor: 'Standardfaktor',
        factionId: 'Fraktion',
        systemType: 'Systemtyp',
        npcCommodity: 'NPC-Ware',
        bound: 'Gebunden',
        credits: 'Credits',
        durastahl: 'Durastahl',
        kyberKristalle: 'Kyberkristalle',
        tibannaGas: 'Tibannagas',
        beskar: 'Beskar',
        kristallinesSilizium: 'Kristallines Silizium',
        energiemodule: 'Energiemodule',
        buildTime: 'Bauzeit',
        baseHullPoints: 'Hülle in % der Schiffsklasse',
        baseSensorRange: 'Sensorsystem',
        baseCargoCapacity: 'Basisfrachtraum',
        baseCrewCapacity: 'Basismannschaft',
        baseSpeed: 'Basissublight-Geschwindigkeit',
        canSurfaceScan: 'Oberflächenscan',
        hyperdriveRating: 'Hyperdrive-Wert',
        baseEvadeChance: 'Basis-Ausweichchance',
        baseWarpdriveCapacity: 'Hyperdrive-Kapazität',
        baseEpsCapacity: 'Basis-Energiekapazität',
        baseBatteryCapacity: 'Batteriekapazität',
        baseReactorOutput: 'Reaktorleistung',
        reactorLoad: 'Reaktorlast in %',
        baseDamage: 'Basisschaden',
        baseShieldStrength: 'Schild in % der Schiffsklasse',
        tibannaConsumption: 'Tibannaverbrauch',
        projectileResistances: 'Projektilresistenzen (JSON)',
        shieldFamily: 'Schildfamilie',
        torpedoStorageBonus: 'Torpedolager-Bonus',
        shuttleLaunchCapacity: 'Shuttlekapazität',
        weaponFamily: 'Waffenfamilie',
        projectileDamageMultiplier: 'Projektilschadensfaktor',
        fighterHitFactor: 'Trefferchance gegen Jäger in %',
        shieldDamageFactor: 'Schaden an Schilden in %',
        hullDamageFactor: 'Schaden an der Hülle in %',
      } as Record<string, string>
    )[field] ?? field
  );
}

function ScalarField({
  field,
  value,
  disabled,
  onChange,
  setNumberError,
}: {
  field: Field;
  value: unknown;
  disabled?: boolean;
  onChange: (value: unknown) => void;
  setNumberError?: (invalid: boolean) => void;
}) {
  if (field.type === 'boolean') {
    return (
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={value === true}
          disabled={disabled || field.disabled}
          onChange={(event) => onChange(event.target.checked)}
        />
        {field.label}
      </label>
    );
  }
  if (field.type === 'select') {
    const choices = currentChoice(field.choices ?? [], value);
    const empty = value == null || value === '';
    return (
      <label className="block text-sm">
        {field.label}
        <select
          aria-label={field.label}
          className={inputClass}
          disabled={disabled || field.disabled}
          value={empty ? '' : String(value)}
          onChange={(event) => {
            if (event.target.value === '') {
              onChange(field.clearMode === 'omit' ? undefined : null);
              return;
            }
            const choice = choices.find(
              (candidate) => String(candidate.value) === event.target.value,
            );
            onChange(choice?.value ?? event.target.value);
          }}
        >
          <option value="">Keine Angabe</option>
          {choices.map((choice) => (
            <option key={String(choice.value)} value={String(choice.value)}>
              {choice.label}
            </option>
          ))}
        </select>
      </label>
    );
  }
  if (field.type === 'number') {
    const blank = value === '';
    return (
      <label className="block text-sm">
        {field.label}
        <NumberInput
          aria-label={field.label}
          className={inputClass}
          disabled={disabled || field.disabled}
          value={blank || value == null ? '' : String(value)}
          step={
            field.key === 'hyperdriveRating' ||
            field.key === 'projectileDamageMultiplier'
              ? 'any'
              : undefined
          }
          onChange={(event) => {
            const raw = event.target.value;
            if (raw === '') {
              if (field.required) {
                onChange('');
                setNumberError?.(true);
              } else {
                onChange(field.clearMode === 'omit' ? undefined : null);
                setNumberError?.(false);
              }
              return;
            }
            setNumberError?.(false);
            onChange(Number(raw));
          }}
        />
      </label>
    );
  }
  return (
    <label className="block text-sm">
      {field.label}
      <input
        aria-label={field.label}
        className={inputClass}
        type="text"
        disabled={disabled || field.disabled}
        value={value == null ? '' : String(value)}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function NumberField({
  label,
  value,
  path,
  setField,
  setNumberError,
  required = true,
  disabled,
  step,
  clearMode,
}: {
  label: string;
  value: unknown;
  path: PathPart[];
  setField: Props['setField'];
  setNumberError: Props['setNumberError'];
  required?: boolean;
  disabled?: boolean;
  step?: number | string;
  clearMode?: 'null' | 'omit';
}) {
  return (
    <label className="block text-sm">
      {label}
      <NumberInput
        aria-label={label}
        className={inputClass}
        disabled={disabled}
        step={step}
        value={value === '' || value == null ? '' : String(value)}
        onChange={(event) => {
          const raw = event.target.value;
          if (raw === '') {
            if (required) {
              setField(path, '');
              setNumberError(path, label, true);
            } else {
              setField(path, clearMode === 'omit' ? undefined : null);
              setNumberError(path, label, false);
            }
            return;
          }
          setNumberError(path, label, false);
          setField(path, Number(raw));
        }}
      />
    </label>
  );
}

function SelectField({
  label,
  value,
  choices,
  path,
  setField,
  disabled,
  clearValue = null,
  clearMode,
}: {
  label: string;
  value: unknown;
  choices: Choice[];
  path: PathPart[];
  setField: Props['setField'];
  disabled?: boolean;
  clearValue?: unknown;
  clearMode?: 'null' | 'omit';
}) {
  const options = currentChoice(choices, value);
  return (
    <label className="block text-sm">
      {label}
      <select
        aria-label={label}
        className={inputClass}
        disabled={disabled}
        value={value == null || value === '' ? '' : String(value)}
        onChange={(event) => {
          if (event.target.value === '') {
            setField(path, clearMode === 'omit' ? undefined : clearValue);
            return;
          }
          const choice = options.find(
            (candidate) => String(candidate.value) === event.target.value,
          );
          setField(path, choice?.value ?? event.target.value);
        }}
      >
        <option value="">Keine Angabe</option>
        {options.map((choice, index) => (
          <option
            key={`${String(choice.value)}:${index}`}
            value={String(choice.value)}
          >
            {choice.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function CostRows({
  label,
  path,
  rows,
  commodityChoices,
  setField,
  setNumberError,
  clearNumberErrors,
}: {
  label: string;
  path: PathPart[];
  rows: unknown;
  commodityChoices: Choice[];
  setField: Props['setField'];
  setNumberError: Props['setNumberError'];
  clearNumberErrors: Props['clearNumberErrors'];
}) {
  const list = Array.isArray(rows) ? (rows as Entry[]) : [];
  const prefix = pathKey(path);
  return (
    <section className="space-y-2 md:col-span-2" aria-label={label}>
      <h3 className="font-medium">{label}</h3>
      {list.map((row, index) => (
        <div
          className="grid items-end gap-2 sm:grid-cols-[2fr_1fr_auto]"
          key={index}
        >
          <SelectField
            label={`${label} – Ware ${index + 1}`}
            value={row.commodityId}
            choices={commodityChoices}
            path={[...path, index, 'commodityId']}
            setField={setField}
          />
          <NumberField
            label={`${label} – Menge ${index + 1}`}
            value={row.amount}
            path={[...path, index, 'amount']}
            setField={setField}
            setNumberError={setNumberError}
          />
          <button
            type="button"
            className={buttonClass}
            aria-label={`${label} Zeile ${index + 1} entfernen`}
            onClick={() => {
              clearNumberErrors(`${prefix}.`);
              setField(
                path,
                list.filter((_, rowIndex) => rowIndex !== index),
              );
            }}
          >
            Entfernen
          </button>
        </div>
      ))}
      <button
        type="button"
        className={buttonClass}
        onClick={() =>
          setField(path, [...list, { commodityId: '', amount: 1 }])
        }
      >
        {label} hinzufügen
      </button>
    </section>
  );
}

function IdListEditor({
  label,
  path,
  values,
  choices,
  setField,
  allowDuplicates,
  reorderable,
}: {
  label: string;
  path: PathPart[];
  values: unknown;
  choices: Choice[];
  setField: Props['setField'];
  allowDuplicates?: boolean;
  reorderable?: boolean;
}) {
  const [next, setNext] = useState('');
  const list = Array.isArray(values) ? (values as Array<string | number>) : [];
  const available = allowDuplicates
    ? choices
    : choices.filter(
        (choice) =>
          !list.some((value) => String(value) === String(choice.value)),
      );
  return (
    <section className="space-y-2 md:col-span-2" aria-label={label}>
      <h3 className="font-medium">{label}</h3>
      <ol className="space-y-2">
        {list.map((value, index) => (
          <li
            className="grid items-end gap-2 sm:grid-cols-[1fr_auto]"
            key={`${String(value)}:${index}`}
          >
            <SelectField
              label={`${label} ${index + 1}`}
              value={value}
              choices={
                allowDuplicates
                  ? choices
                  : choices.filter(
                      (choice) =>
                        String(choice.value) === String(value) ||
                        !list.some(
                          (other, otherIndex) =>
                            otherIndex !== index &&
                            String(other) === String(choice.value),
                        ),
                    )
              }
              path={[...path, index]}
              setField={setField}
            />
            <button
              type="button"
              className={buttonClass}
              aria-label={`${label} ${index + 1} entfernen`}
              onClick={() =>
                setField(
                  path,
                  list.filter((_, rowIndex) => rowIndex !== index),
                )
              }
            >
              Entfernen
            </button>
            {reorderable && (
              <div className="flex gap-1">
                <button
                  type="button"
                  className={buttonClass}
                  aria-label={`${label} ${index + 1} nach oben`}
                  disabled={index === 0}
                  onClick={() => {
                    const reordered = [...list];
                    [reordered[index - 1], reordered[index]] = [
                      reordered[index],
                      reordered[index - 1],
                    ];
                    setField(path, reordered);
                  }}
                >
                  Nach oben
                </button>
                <button
                  type="button"
                  className={buttonClass}
                  aria-label={`${label} ${index + 1} nach unten`}
                  disabled={index === list.length - 1}
                  onClick={() => {
                    const reordered = [...list];
                    [reordered[index + 1], reordered[index]] = [
                      reordered[index],
                      reordered[index + 1],
                    ];
                    setField(path, reordered);
                  }}
                >
                  Nach unten
                </button>
              </div>
            )}
          </li>
        ))}
      </ol>
      <div className="grid items-end gap-2 sm:grid-cols-[1fr_auto]">
        <label className="block text-sm">
          {label} hinzufügen
          <select
            aria-label={`${label} hinzufügen`}
            className={inputClass}
            value={next}
            onChange={(event) => setNext(event.target.value)}
          >
            <option value="">Auswählen</option>
            {available.map((choice, index) => (
              <option
                key={`${String(choice.value)}:${index}`}
                value={String(choice.value)}
              >
                {choice.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={buttonClass}
          disabled={!next}
          onClick={() => {
            const choice = available.find(
              (candidate) => String(candidate.value) === next,
            );
            if (choice) setField(path, [...list, choice.value]);
            setNext('');
          }}
        >
          Hinzufügen
        </button>
      </div>
    </section>
  );
}

function CrewPositions({ props }: { props: Props }) {
  const { form, setField, setNumberError, clearNumberErrors } = props;
  const positions =
    form.positions &&
    typeof form.positions === 'object' &&
    !Array.isArray(form.positions)
      ? (form.positions as Entry)
      : {};
  const [next, setNext] = useState('');
  const available = crewPositions.filter(
    (position) => !Object.hasOwn(positions, position),
  );
  return (
    <section className="space-y-2 md:col-span-2" aria-label="Crewposten">
      <h3 className="font-medium">Crewposten</h3>
      {Object.entries(positions).map(([position, count]) => (
        <div
          className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]"
          key={position}
        >
          <label className="block text-sm">
            Crewposten
            <input
              aria-label={`Crewposten ${position}`}
              className={inputClass}
              value={position}
              readOnly
            />
          </label>
          <NumberField
            label={`${position} Plätze`}
            value={count}
            path={['positions', position]}
            setField={setField}
            setNumberError={setNumberError}
          />
          <button
            type="button"
            className={buttonClass}
            aria-label={`${position} entfernen`}
            onClick={() => {
              const nextPositions = { ...positions };
              delete nextPositions[position];
              clearNumberErrors(`positions.${position}`);
              setField(['positions'], nextPositions);
            }}
          >
            Entfernen
          </button>
        </div>
      ))}
      <div className="grid items-end gap-2 sm:grid-cols-[1fr_auto]">
        <label className="block text-sm">
          Crewposten hinzufügen
          <select
            aria-label="Crewposten hinzufügen"
            className={inputClass}
            value={next}
            onChange={(event) => setNext(event.target.value)}
          >
            <option value="">Auswählen</option>
            {available.map((position) => (
              <option key={position} value={position}>
                {position}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={buttonClass}
          disabled={!next}
          onClick={() => {
            setField(['positions'], { ...positions, [next]: 0 });
            setNext('');
          }}
        >
          Hinzufügen
        </button>
      </div>
    </section>
  );
}

function ModuleRules({ props }: { props: Props }) {
  const { form, setField, setNumberError, clearNumberErrors } = props;
  const rules =
    form.moduleRules &&
    typeof form.moduleRules === 'object' &&
    !Array.isArray(form.moduleRules)
      ? (form.moduleRules as Entry)
      : {};
  const [next, setNext] = useState('');
  const available = shipyardTypes.filter(
    (moduleType) => !Object.hasOwn(rules, moduleType),
  );
  return (
    <section className="space-y-2 md:col-span-2" aria-label="Modulregeln">
      <h3 className="font-medium">Modulregeln</h3>
      {Object.entries(rules).map(([moduleType, value]) => {
        const rule = value && typeof value === 'object' ? (value as Entry) : {};
        return (
          <fieldset
            className="grid gap-2 rounded border border-swu-border p-3 sm:grid-cols-5"
            key={moduleType}
          >
            <legend>{moduleType}</legend>
            {(['level', 'mandatory', 'min', 'max'] as const).map((field) => (
              <NumberField
                key={field}
                label={`${moduleType} ${{ level: 'Modulstufe', mandatory: 'Pflichtanzahl', min: 'Minimum', max: 'Maximum' }[field]}`}
                value={rule[field]}
                path={['moduleRules', moduleType, field]}
                setField={setField}
                setNumberError={setNumberError}
              />
            ))}
            <button
              type="button"
              className={buttonClass}
              aria-label={`${moduleType} entfernen`}
              onClick={() => {
                const nextRules = { ...rules };
                delete nextRules[moduleType];
                clearNumberErrors(`moduleRules.${moduleType}.`);
                setField(['moduleRules'], nextRules);
              }}
            >
              Entfernen
            </button>
          </fieldset>
        );
      })}
      <div className="grid items-end gap-2 sm:grid-cols-[1fr_auto]">
        <label className="block text-sm">
          Modulregel hinzufügen
          <select
            aria-label="Modulregel hinzufügen"
            className={inputClass}
            value={next}
            onChange={(event) => setNext(event.target.value)}
          >
            <option value="">Auswählen</option>
            {available.map((moduleType) => (
              <option key={moduleType} value={moduleType}>
                {moduleType}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={buttonClass}
          disabled={!next}
          onClick={() => {
            setField(['moduleRules'], {
              ...rules,
              [next]: { level: 1, mandatory: 0, min: 0, max: 0 },
            });
            setNext('');
          }}
        >
          Hinzufügen
        </button>
      </div>
    </section>
  );
}

function LayoutSlots({ props }: { props: Props }) {
  const { form, setField, setNumberError, clearNumberErrors } = props;
  const slots = Array.isArray(form.slots) ? (form.slots as Entry[]) : [];
  const sorted = slots
    .map((slot, index) => ({ slot, index }))
    .sort((left, right) => Number(left.slot.order) - Number(right.slot.order));
  return (
    <section className="space-y-3 md:col-span-2" aria-label="Slots">
      <h3 className="font-medium">Slots</h3>
      {sorted.map(({ slot, index }, displayIndex) => (
        <fieldset
          key={`${String(slot.slotId)}:${index}`}
          className="grid gap-2 rounded border border-swu-border p-3 sm:grid-cols-2"
        >
          <legend>
            {String(slot.label || slot.slotId || `Slot ${displayIndex + 1}`)}
          </legend>
          <ScalarField
            field={{
              key: 'slotId',
              label: `Slot ${displayIndex + 1} Schlüssel`,
              type: 'text',
            }}
            value={slot.slotId}
            onChange={(value) => setField(['slots', index, 'slotId'], value)}
          />
          <SelectField
            label={`Slot ${displayIndex + 1} Modultyp`}
            value={slot.moduleCategory}
            choices={staticChoices(shipyardTypes)}
            path={['slots', index, 'moduleCategory']}
            setField={setField}
          />
          <ScalarField
            field={{
              key: 'label',
              label: `Slot ${displayIndex + 1} Beschriftung`,
              type: 'text',
            }}
            value={slot.label}
            onChange={(value) => setField(['slots', index, 'label'], value)}
          />
          <NumberField
            label={`Slot ${displayIndex + 1} X-Position`}
            value={slot.anchorX}
            path={['slots', index, 'anchorX']}
            setField={setField}
            setNumberError={setNumberError}
          />
          <NumberField
            label={`Slot ${displayIndex + 1} Y-Position`}
            value={slot.anchorY}
            path={['slots', index, 'anchorY']}
            setField={setField}
            setNumberError={setNumberError}
          />
          <SelectField
            label={`Slot ${displayIndex + 1} Beschriftungsseite`}
            value={slot.calloutSide}
            choices={staticChoices(['left', 'right', 'top', 'bottom'])}
            path={['slots', index, 'calloutSide']}
            setField={setField}
          />
          <NumberField
            label={`Slot ${displayIndex + 1} Reihenfolge`}
            value={slot.order}
            path={['slots', index, 'order']}
            setField={setField}
            setNumberError={setNumberError}
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              aria-label={`Slot ${displayIndex + 1} erforderlich`}
              checked={slot.required === true}
              onChange={(event) =>
                setField(['slots', index, 'required'], event.target.checked)
              }
            />
            Erforderlich
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={buttonClass}
              aria-label={`Slot ${displayIndex + 1} nach oben`}
              disabled={displayIndex === 0}
              onClick={() => {
                const previous = sorted[displayIndex - 1];
                const reordered = slots.map((current) => ({ ...current }));
                const order = reordered[index].order;
                reordered[index].order = reordered[previous.index].order;
                reordered[previous.index].order = order;
                setField(['slots'], reordered);
              }}
            >
              Nach oben
            </button>
            <button
              type="button"
              className={buttonClass}
              aria-label={`Slot ${displayIndex + 1} nach unten`}
              disabled={displayIndex === sorted.length - 1}
              onClick={() => {
                const following = sorted[displayIndex + 1];
                const reordered = slots.map((current) => ({ ...current }));
                const order = reordered[index].order;
                reordered[index].order = reordered[following.index].order;
                reordered[following.index].order = order;
                setField(['slots'], reordered);
              }}
            >
              Nach unten
            </button>
            <button
              type="button"
              className={buttonClass}
              aria-label={`Slot ${displayIndex + 1} entfernen`}
              onClick={() => {
                clearNumberErrors('slots.');
                setField(
                  ['slots'],
                  slots.filter((_, slotIndex) => slotIndex !== index),
                );
              }}
            >
              Entfernen
            </button>
          </div>
        </fieldset>
      ))}
      <button
        type="button"
        className={buttonClass}
        onClick={() => {
          const nextOrder = slots.length
            ? Math.max(...slots.map((slot) => Number(slot.order))) + 1
            : 0;
          setField(
            ['slots'],
            [
              ...slots,
              {
                slotId: '',
                moduleCategory: 'HULL',
                label: '',
                anchorX: 50,
                anchorY: 50,
                calloutSide: 'top',
                order: nextOrder,
              },
            ],
          );
        }}
      >
        Slot hinzufügen
      </button>
    </section>
  );
}

function ModuleValueGroups({ props }: { props: Props }) {
  const { form, jsonDrafts, setJsonDrafts, setField, setNumberError } = props;
  const publicValues =
    form.public &&
    typeof form.public === 'object' &&
    !Array.isArray(form.public)
      ? (form.public as Entry)
      : {};
  const secretValues =
    form.secret &&
    typeof form.secret === 'object' &&
    !Array.isArray(form.secret)
      ? (form.secret as Entry)
      : {};
  const [publicNext, setPublicNext] = useState('');
  const [secretNext, setSecretNext] = useState('');
  const valueField = (field: string, value: unknown, base: string[]) => {
    if (field === 'canSurfaceScan') {
      return (
        <ScalarField
          key={field}
          field={{ key: field, label: labelFor(field), type: 'boolean' }}
          value={value}
          onChange={(next) => setField(base.concat(field), next)}
        />
      );
    }
    return (
      <NumberField
        key={field}
        label={labelFor(field)}
        value={value}
        path={base.concat(field)}
        setField={setField}
        setNumberError={setNumberError}
        required={field === 'tibannaConsumption'}
        clearMode="omit"
        step={
          field === 'hyperdriveRating' || field === 'projectileDamageMultiplier'
            ? 'any'
            : undefined
        }
      />
    );
  };
  const secretTypeChoices: Record<string, Choice[]> = {
    shieldFamily: staticChoices(['ELECTROMAGNETIC', 'PHASIC', 'POLAR']),
    weaponFamily: staticChoices(['PHASER', 'DISRUPTOR', 'TORPEDO']),
  };
  return (
    <>
      <section
        className="space-y-2 md:col-span-2"
        aria-label="Öffentliche Werte"
      >
        <h3 className="font-medium">Öffentliche Werte</h3>
        {Object.entries(publicValues).map(([field, value]) =>
          valueField(field, value, ['public']),
        )}
        <div className="grid items-end gap-2 sm:grid-cols-[1fr_auto]">
          <label className="block text-sm">
            Öffentliches Merkmal hinzufügen
            <select
              aria-label="Öffentliches Merkmal hinzufügen"
              className={inputClass}
              value={publicNext}
              onChange={(event) => setPublicNext(event.target.value)}
            >
              <option value="">Auswählen</option>
              {modulePublicFields
                .filter((field) => !Object.hasOwn(publicValues, field))
                .map((field) => (
                  <option key={field} value={field}>
                    {labelFor(field)}
                  </option>
                ))}
            </select>
          </label>
          <button
            type="button"
            className={buttonClass}
            disabled={!publicNext}
            onClick={() => {
              const value = publicNext === 'canSurfaceScan' ? false : 0;
              setField(['public'], { ...publicValues, [publicNext]: value });
              setPublicNext('');
            }}
          >
            Hinzufügen
          </button>
        </div>
      </section>
      <section className="space-y-2 md:col-span-2" aria-label="Geheime Werte">
        <h3 className="font-medium">Geheime Werte</h3>
        {Object.entries(secretValues).map(([field, value]) =>
          field === 'projectileResistances' ? (
            <label className="block text-sm" key={field}>
              {labelFor(field)}
              <textarea
                aria-label={labelFor(field)}
                className={inputClass + ' min-h-24 font-mono'}
                value={
                  jsonDrafts['secret.projectileResistances'] ??
                  JSON.stringify(value, null, 2)
                }
                onChange={(event) =>
                  setJsonDrafts({
                    ...jsonDrafts,
                    'secret.projectileResistances': event.target.value,
                  })
                }
              />
            </label>
          ) : secretTypeChoices[field] ? (
            <SelectField
              key={field}
              label={labelFor(field)}
              value={value}
              choices={secretTypeChoices[field]}
              path={['secret', field]}
              setField={setField}
              clearMode="omit"
            />
          ) : (
            valueField(field, value, ['secret'])
          ),
        )}
        <div className="grid items-end gap-2 sm:grid-cols-[1fr_auto]">
          <label className="block text-sm">
            Geheimes Merkmal hinzufügen
            <select
              aria-label="Geheimes Merkmal hinzufügen"
              className={inputClass}
              value={secretNext}
              onChange={(event) => setSecretNext(event.target.value)}
            >
              <option value="">Auswählen</option>
              {moduleSecretFields
                .filter((field) => !Object.hasOwn(secretValues, field))
                .map((field) => (
                  <option key={field} value={field}>
                    {labelFor(field)}
                  </option>
                ))}
            </select>
          </label>
          <button
            type="button"
            className={buttonClass}
            disabled={!secretNext}
            onClick={() => {
              const value =
                secretNext === 'projectileResistances'
                  ? {}
                  : ['shieldFamily', 'weaponFamily'].includes(secretNext)
                    ? ''
                    : 0;
              setField(['secret'], { ...secretValues, [secretNext]: value });
              setSecretNext('');
            }}
          >
            Hinzufügen
          </button>
        </div>
      </section>
    </>
  );
}

function FixedModuleCosts(props: Props) {
  const { form, setField, setNumberError } = props;
  const costs =
    form.costs && typeof form.costs === 'object' && !Array.isArray(form.costs)
      ? (form.costs as Entry)
      : {};
  const fields = Object.keys(costs).length ? Object.keys(costs) : [];
  const [available, setAvailable] = useState('');
  return (
    <section className="space-y-2 md:col-span-2" aria-label="Modulkosten">
      <h3 className="font-medium">Modulkosten</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map((field) => (
          <NumberField
            key={field}
            label={labelFor(field)}
            value={costs[field]}
            path={['costs', field]}
            setField={setField}
            setNumberError={setNumberError}
          />
        ))}
      </div>
      <div className="grid items-end gap-2 sm:grid-cols-[1fr_auto]">
        <label className="block text-sm">
          Kostenfeld hinzufügen
          <select
            aria-label="Kostenfeld hinzufügen"
            className={inputClass}
            value={available}
            onChange={(event) => setAvailable(event.target.value)}
          >
            <option value="">Auswählen</option>
            {moduleCostFields
              .filter((field) => !Object.hasOwn(costs, field))
              .map((field) => (
                <option key={field} value={field}>
                  {labelFor(field)}
                </option>
              ))}
          </select>
        </label>
        <button
          type="button"
          className={buttonClass}
          disabled={!available}
          onClick={() => {
            setField(['costs'], { ...costs, [available]: 0 });
            setAvailable('');
          }}
        >
          Hinzufügen
        </button>
      </div>
    </section>
  );
}

function Research({ props }: { props: Props }) {
  const { form, references, setField, setNumberError } = props;
  const research =
    form.research && typeof form.research === 'object'
      ? (form.research as Entry)
      : null;
  const options = technologyNameChoices(references);
  if (!research) {
    return (
      <section className="space-y-2 md:col-span-2" aria-label="Modulforschung">
        <h3 className="font-medium">Forschung</h3>
        <button
          type="button"
          className={buttonClass}
          onClick={() => setField(['research'], { name: '', level: 1 })}
        >
          Forschung hinzufügen
        </button>
      </section>
    );
  }
  return (
    <section
      className="grid gap-3 md:col-span-2 md:grid-cols-2"
      aria-label="Modulforschung"
    >
      <h3 className="font-medium md:col-span-2">Forschung</h3>
      <SelectField
        label="Forschung"
        value={research.name}
        choices={options}
        path={['research', 'name']}
        setField={setField}
        clearValue=""
      />
      <NumberField
        label="Forschungsstufe"
        value={research.level}
        path={['research', 'level']}
        setField={setField}
        setNumberError={setNumberError}
      />
      <button
        type="button"
        className={buttonClass}
        onClick={() => setField(['research'], null)}
      >
        Forschung entfernen
      </button>
    </section>
  );
}

function ResearchRequirements({ props }: { props: Props }) {
  const { form, references, setField } = props;
  const explicitRequirements = Array.isArray(form.researchRequirements)
    ? (form.researchRequirements as Array<{ faction: string; techId: number }>)
    : undefined;
  const scalarMatches = (references?.technologies ?? []).filter(
    (technology) => technology.id === form.researchId,
  );
  const scalarRequirement =
    scalarMatches.length === 1 && scalarMatches[0].faction !== 'SHARED'
      ? [{ faction: scalarMatches[0].faction, techId: scalarMatches[0].id }]
      : [];
  const requirements = explicitRequirements ?? scalarRequirement;
  const factions = [
    ...new Set(
      (references?.technologies ?? [])
        .map((technology) => technology.faction)
        .filter((faction) => faction !== 'SHARED'),
    ),
  ];
  const available = factions.filter(
    (faction) =>
      !requirements.some((requirement) => requirement.faction === faction),
  );
  const [nextFaction, setNextFaction] = useState('');

  function update(next: Array<{ faction: string; techId: number | '' }>) {
    setField(['researchRequirements'], next);
    setField(['researchId'], null);
  }

  return (
    <section
      className="space-y-2 md:col-span-2"
      aria-label="Fraktionsforschung"
    >
      <h3 className="font-medium">Forschung je Fraktion</h3>
      {requirements.map((requirement, index) => {
        const choices = (references?.technologies ?? [])
          .filter((technology) => technology.faction === requirement.faction)
          .map(({ id, name }) => ({ value: id, label: `${name} (${id})` }));
        return (
          <div
            className="grid items-end gap-2 sm:grid-cols-[1fr_2fr_auto]"
            key={`${requirement.faction}:${index}`}
          >
            <SelectField
              label={`Forschung Fraktion ${index + 1}`}
              value={requirement.faction}
              choices={factions.map((faction) => ({
                value: faction,
                label: faction,
              }))}
              path={[]}
              setField={(_path, faction) =>
                update(
                  requirements.map((current, rowIndex) =>
                    rowIndex === index
                      ? { faction: String(faction ?? ''), techId: '' }
                      : current,
                  ),
                )
              }
              clearValue=""
            />
            <SelectField
              label={`Forschung Fraktion ${requirement.faction || index + 1}`}
              value={requirement.techId}
              choices={choices}
              path={[]}
              setField={(_path, techId) =>
                update(
                  requirements.map((current, rowIndex) =>
                    rowIndex === index
                      ? {
                          ...current,
                          techId:
                            techId == null || techId === ''
                              ? ''
                              : Number(techId),
                        }
                      : current,
                  ),
                )
              }
              clearValue=""
            />
            <button
              type="button"
              className={buttonClass}
              aria-label={`Forschung Fraktion ${index + 1} entfernen`}
              onClick={() => {
                const next = requirements.filter(
                  (_, rowIndex) => rowIndex !== index,
                );
                if (next.length) update(next);
                else {
                  setField(['researchRequirements'], undefined);
                  setField(['researchId'], null);
                }
              }}
            >
              Entfernen
            </button>
          </div>
        );
      })}
      {available.length > 0 && (
        <div className="grid items-end gap-2 sm:grid-cols-[1fr_auto]">
          <label className="block text-sm">
            Fraktion hinzufügen
            <select
              aria-label="Forschungsfraktion hinzufügen"
              className={inputClass}
              value={nextFaction}
              onChange={(event) => setNextFaction(event.target.value)}
            >
              <option value="">Auswählen</option>
              {available.map((faction) => (
                <option key={faction} value={faction}>
                  {faction}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={buttonClass}
            disabled={!nextFaction}
            onClick={() => {
              update([...requirements, { faction: nextFaction, techId: '' }]);
              setNextFaction('');
            }}
          >
            Fraktionsforschung hinzufügen
          </button>
        </div>
      )}
    </section>
  );
}

export function EditorFields(props: Props) {
  const {
    kind,
    form,
    references,
    selected,
    setField,
    setNumberError,
    clearNumberErrors,
  } = props;
  const refs = referenceChoices(references);
  const hasStation =
    kind === 'class' &&
    (form.category === 'STATION' || Object.hasOwn(form, 'station'));
  const isStation = kind === 'class' && form.category === 'STATION';
  const technologyOptions = technologyChoices(references, form.faction);
  const classTechnologies = technologyChoices(references, form.factionKey);
  const researchRequiredChoices = technologyNameChoices(references);
  const fieldsByKind: Record<GameDataKind, Field[]> = {
    rump: [
      {
        key: 'shipClassKey',
        label: 'SWU-Klassenschlüssel',
        type: 'select',
        choices: refs.classes,
        required: true,
        disabled: selected,
      },
      { key: 'resourceOnly', label: 'Nur Ressourcen', type: 'boolean' },
      {
        key: 'moduleLevel',
        label: 'Modulstufe',
        type: 'number',
        required: true,
      },
      {
        key: 'epsCost',
        label: 'Energiekosten',
        type: 'number',
        clearMode: 'null',
      },
      { key: 'fullyLoadedStart', label: 'Start voll geladen', type: 'boolean' },
    ],
    class: [
      {
        key: 'key',
        label: 'Schlüssel',
        type: 'text',
        required: true,
        disabled: selected,
      },
      { key: 'name', label: 'Name', type: 'text', required: true },
      {
        key: 'category',
        label: 'Kategorie',
        type: 'select',
        choices: staticChoices(categories),
        required: true,
      },
      { key: 'role', label: 'Rolle', type: 'text', required: true },
      ...(isStation
        ? []
        : [
            {
              key: 'buildMode',
              label: 'Bauart',
              type: 'select',
              choices: staticChoices(buildModes),
              required: true,
            } as Field,
            {
              key: 'sizeClass',
              label: 'Größenklasse',
              type: 'number',
              required: true,
            } as Field,
          ]),
      {
        key: 'factionKey',
        label: 'Fraktion',
        type: 'select',
        choices: refs.factions,
        clearMode: 'null',
      },
      {
        key: 'unlockTechId',
        label: 'Forschung',
        type: 'select',
        choices: classTechnologies.map(({ id, label }) => ({
          value: id,
          label,
        })),
        clearMode: 'null',
      },
      {
        key: 'buildTimeTicks',
        label: 'Bauzeit',
        type: 'number',
        required: true,
      },
      {
        key: 'cargoCapacity',
        label: 'Laderaum',
        type: 'number',
        required: true,
      },
      { key: 'crewMin', label: 'Mindestcrew', type: 'number', required: true },
      { key: 'crewMax', label: 'Maximalcrew', type: 'number', required: true },
      ...[
        ['hullBase', 'Basishülle'],
        ['shieldBase', 'Basisschild'],
        ['epsBase', 'Basis-EPS'],
        ['batteryBase', 'Batterie'],
        ['reactorBase', 'Reaktor'],
        ['warpdriveBase', 'Antrieb'],
        ['evadeBase', 'Ausweichchance'],
        ['hitChanceBase', 'Trefferchance'],
        ['sensorRangeBase', 'Sensorreichweite'],
        ['torpedoStorageBase', 'Torpedolager'],
        ['flightEnergyCost', 'Flugenergie'],
      ].map(
        ([key, label]) =>
          ({ key, label, type: 'number', required: true }) as Field,
      ),
      {
        key: 'shuttleSlots',
        label: 'Shuttleplätze',
        type: 'number',
        clearMode: 'null',
      },
      {
        key: 'starterAllowed',
        label: 'Als Startschiff zulässig',
        type: 'boolean',
      },
      { key: 'isNpc', label: 'NPC', type: 'boolean' },
      { key: 'hiddenInYard', label: 'In Werft ausblenden', type: 'boolean' },
      { key: 'fighterYardDesign', label: 'Jägerentwurf', type: 'boolean' },
      { key: 'massProduced', label: 'Serienbau (feste Ausrüstung)', type: 'boolean' },
      {
        key: 'canTransportPopulation',
        label: 'Bevölkerung transportieren',
        type: 'boolean',
      },
      { key: 'isColonizer', label: 'Kolonieschiff', type: 'boolean' },
      {
        key: 'colonizerTier',
        label: 'Koloniestufe',
        type: 'number',
        clearMode: 'null',
      },
      {
        key: 'colonizationBuildingId',
        label: 'Koloniegebäude',
        type: 'select',
        choices: refs.buildings,
        clearMode: 'null',
      },
      { key: 'prestige', label: 'Prestige', type: 'number', clearMode: 'null' },
    ],
    layout: [
      {
        key: 'shipClassKey',
        label: 'SWU-Klassenschlüssel',
        type: 'select',
        choices: refs.classes,
        required: true,
        disabled: selected,
      },
      {
        key: 'layoutKey',
        label: 'Layoutschlüssel',
        type: 'text',
        required: true,
      },
      {
        key: 'imageKey',
        label: 'Grafikschlüssel',
        type: 'text',
        required: true,
      },
    ],
    hangar: [
      {
        key: 'shipClassKey',
        label: 'SWU-Klassenschlüssel',
        type: 'select',
        choices: refs.classes,
        required: true,
        disabled: selected,
      },
      {
        key: 'crewRequired',
        label: 'Benötigte Crew',
        type: 'number',
        required: true,
      },
      {
        key: 'hangarCommodityId',
        label: 'Hangarware',
        type: 'select',
        choices: refs.commodities,
        required: true,
      },
      { key: 'salvageOnly', label: 'Nur Bergung', type: 'boolean' },
      {
        key: 'displayName',
        label: 'Anzeigename',
        type: 'text',
        required: true,
      },
      {
        key: 'airfieldFunctionId',
        label: 'Flugfeldfunktion',
        type: 'select',
        choices: refs.functions,
        required: true,
      },
      {
        key: 'startEnergyCost',
        label: 'Start-Energiekosten',
        type: 'number',
        required: true,
      },
      {
        key: 'buildEnergyCost',
        label: 'Bau-Energiekosten',
        type: 'number',
        required: true,
      },
      {
        key: 'defaultTorpedoCommodityId',
        label: 'Standardtorpedo',
        type: 'select',
        choices: refs.torpedoes,
        clearMode: 'null',
      },
      {
        key: 'defaultTorpedoAmount',
        label: 'Standardtorpedos',
        type: 'number',
        required: true,
      },
    ],
    module: [
      {
        key: 'name',
        label: 'Name',
        type: 'text',
        required: true,
        disabled: selected,
      },
      {
        key: 'description',
        label: 'Beschreibung',
        type: 'text',
        required: true,
      },
      {
        key: 'category',
        label: 'Kategorie',
        type: 'select',
        choices: staticChoices(moduleCategories),
        required: true,
      },
      {
        key: 'maxLevel',
        label: 'Maximalstufe',
        type: 'number',
        required: true,
      },
      {
        // STU stu_modules_specials: the ability gives the ship its system on build/retrofit.
        key: 'specialAbility',
        label: 'Spezialfähigkeit',
        type: 'select',
        choices: staticChoices(Object.keys(MODULE_SPECIAL_ABILITY_SYSTEMS)),
      },
    ],
    item: [
      {
        key: 'itemKey',
        label: 'Schlüssel',
        type: 'text',
        required: true,
        disabled: selected,
      },
      {
        key: 'queueType',
        label: 'Warteschlangentyp',
        type: 'select',
        choices: staticChoices(['MODULE', 'TORPEDO']),
        required: true,
      },
      {
        key: 'displayName',
        label: 'Anzeigename',
        type: 'text',
        required: true,
      },
      {
        key: 'outputCommodityId',
        label: 'Ausgabeware',
        type: 'select',
        choices: refs.commodities,
        required: true,
        disabled: selected,
      },
      {
        key: 'outputAmount',
        label: 'Ausgabemenge',
        type: 'number',
        required: true,
      },
      {
        key: 'moduleType',
        label: 'Modul',
        type: 'select',
        choices: refs.modules,
        clearMode: 'omit',
      },
      {
        key: 'moduleCategory',
        label: 'Modulkategorie',
        type: 'select',
        choices: staticChoices(moduleCategories),
        clearMode: 'omit',
      },
      {
        key: 'fabricationCategory',
        label: 'Fertigungskategorie',
        type: 'select',
        choices: staticChoices(fabricationCategories),
        clearMode: 'omit',
      },
      {
        key: 'shipyardType',
        label: 'Slottyp',
        type: 'select',
        choices: staticChoices(shipyardTypes),
        clearMode: 'null',
      },
      {
        key: 'shipyardGroup',
        label: 'Slotgruppe',
        type: 'select',
        choices: staticChoices(shipyardGroups),
        clearMode: 'null',
      },
      {
        key: 'faction',
        label: 'Fraktion',
        type: 'select',
        choices: refs.factions,
        clearMode: 'omit',
      },
      {
        key: 'moduleLevel',
        label: 'Modulstufe',
        type: 'number',
        clearMode: 'null',
      },
      {
        key: 'moduleClass',
        label: 'Modulklasse',
        type: 'number',
        clearMode: 'omit',
      },
      {
        key: 'moduleTier',
        label: 'Modulrang',
        type: 'number',
        clearMode: 'omit',
      },
      {
        key: 'researchId',
        label: 'Forschung',
        type: 'select',
        choices: technologyOptions.map(({ id, label }) => ({
          value: id,
          label,
        })),
        clearMode: 'null',
      },
      {
        key: 'researchRequired',
        label: 'Forschungsvoraussetzung',
        type: 'select',
        choices: researchRequiredChoices,
        clearMode: 'null',
      },
      {
        key: 'populationCost',
        label: 'Bevölkerungskosten',
        type: 'number',
        clearMode: 'omit',
      },
      {
        key: 'energyCost',
        label: 'Energiekosten',
        type: 'number',
        clearMode: 'omit',
      },
      {
        key: 'durationSeconds',
        label: 'Fertigungsdauer',
        type: 'number',
        required: true,
      },
    ],
    stats: [
      {
        key: 'outputCommodityId',
        label: 'Ausgabeware',
        type: 'select',
        choices: refs.commodities,
        required: true,
        disabled: selected,
      },
      { key: 'level', label: 'Stufe', type: 'number', required: true },
      {
        key: 'shipyardType',
        label: 'Slottyp',
        type: 'select',
        choices: staticChoices(shipyardTypes),
        clearMode: 'null',
      },
      {
        key: 'shipyardGroup',
        label: 'Slotgruppe',
        type: 'select',
        choices: staticChoices(shipyardGroups),
        clearMode: 'null',
      },
      {
        key: 'upgradeFactor',
        label: 'Aufwertungsfaktor',
        type: 'number',
        required: true,
      },
      {
        key: 'downgradeFactor',
        label: 'Abwertungsfaktor',
        type: 'number',
        required: true,
      },
      { key: 'crew', label: 'Crewbedarf (ohne Wirkung)', type: 'number', required: true },
      {
        key: 'energyCost',
        label: 'Energiekosten',
        type: 'number',
        required: true,
      },
      {
        key: 'defaultFactor',
        label: 'Standardfaktor',
        type: 'number',
        required: true,
      },
      {
        key: 'factionId',
        label: 'Fraktion',
        type: 'select',
        choices: refs.factionIds,
        clearMode: 'null',
      },
      {
        key: 'systemType',
        label: 'Systemtyp',
        type: 'number',
        clearMode: 'null',
      },
      { key: 'npcCommodity', label: 'NPC-Ware', type: 'boolean' },
      { key: 'bound', label: 'Gebunden', type: 'boolean' },
    ],
  };

  const fields = fieldsByKind[kind];
  return (
    <div className="grid min-w-0 gap-3 text-sm md:grid-cols-2">
      {fields.map((field) => {
        if (kind === 'class' && field.key === 'buildMode' && isStation)
          return null;
        if (
          kind === 'item' &&
          field.key === 'researchId' &&
          Array.isArray(form.researchRequirements) &&
          form.researchRequirements.length > 0
        )
          return null;
        const value = form[field.key];
        const choices =
          field.key === 'researchId' && kind === 'item'
            ? technologyOptions.map(({ id, label }) => ({ value: id, label }))
            : field.choices;
        const effectiveField = choices ? { ...field, choices } : field;
        return (
          <ScalarField
            key={field.key}
            field={effectiveField}
            value={value}
            disabled={selected && field.disabled}
            onChange={(next) => {
              if (kind === 'class' && field.key === 'category')
                props.setClassCategory(String(next));
              else setField([field.key], next);
            }}
            setNumberError={(invalid) =>
              setNumberError([field.key], field.label, invalid)
            }
          />
        );
      })}

      {kind === 'rump' && (
        <>
          <CrewPositions props={props} />
          <ModuleRules props={props} />
        </>
      )}
      {kind === 'class' && (
        <>
          <CostRows
            label="Klassenbaukosten"
            path={['buildCosts']}
            rows={form.buildCosts}
            commodityChoices={refs.commodities}
            setField={setField}
            setNumberError={setNumberError}
            clearNumberErrors={clearNumberErrors}
          />
          <IdListEditor
            label="Bauwerft-Funktionen"
            path={['allowedBuildingFunctionIds']}
            values={form.allowedBuildingFunctionIds}
            choices={refs.functions}
            setField={setField}
          />
          {hasStation &&
            (form.station &&
            typeof form.station === 'object' &&
            !Array.isArray(form.station) ? (
              <>
                <section
                  className="grid gap-3 md:col-span-2 md:grid-cols-2"
                  aria-label="Stationsmerkmale"
                >
                  <h3 className="font-medium md:col-span-2">
                    Stationsmerkmale
                  </h3>
                  <SelectField
                    label="Stationsstandort"
                    value={(form.station as Entry).location}
                    choices={staticChoices(stationLocations)}
                    path={['station', 'location']}
                    setField={setField}
                  />
                  <NumberField
                    label="Baugrenze"
                    value={(form.station as Entry).buildLimit}
                    path={['station', 'buildLimit']}
                    setField={setField}
                    setNumberError={setNumberError}
                    required={false}
                  />
                  <NumberField
                    label="Benötigte Arbeitsdroiden"
                    value={(form.station as Entry).requiredWorkbees}
                    path={['station', 'requiredWorkbees']}
                    setField={setField}
                    setNumberError={setNumberError}
                  />
                  <NumberField
                    label="Andockkapazität"
                    value={(form.station as Entry).dockCapacity}
                    path={['station', 'dockCapacity']}
                    setField={setField}
                    setNumberError={setNumberError}
                  />
                </section>
                <IdListEditor
                  label="Spezialmodule der Station"
                  path={['station', 'specialModuleCommodityIds']}
                  values={(form.station as Entry).specialModuleCommodityIds}
                  choices={refs.moduleOutputs.filter(
                    (choice) =>
                      references?.moduleOutputs.find(
                        (output) => output.commodityId === choice.value,
                      )?.shipyardType === 'SPECIAL',
                  )}
                  setField={setField}
                  reorderable
                />
              </>
            ) : (
              <button
                type="button"
                className={buttonClass}
                onClick={() =>
                  setField(['station'], {
                    location: 'EVERYWHERE',
                    buildLimit: 0,
                    requiredWorkbees: 0,
                    dockCapacity: 0,
                    specialModuleCommodityIds: [],
                  })
                }
              >
                Stationsmerkmale hinzufügen
              </button>
            ))}
        </>
      )}
      {kind === 'layout' && <LayoutSlots props={props} />}
      {kind === 'hangar' && (
        <>
          {Object.hasOwn(form, 'startCosts') && (
            <CostRows
              label="Startkosten"
              path={['startCosts']}
              rows={form.startCosts}
              commodityChoices={refs.commodities}
              setField={setField}
              setNumberError={setNumberError}
              clearNumberErrors={clearNumberErrors}
            />
          )}
          {!Object.hasOwn(form, 'startCosts') && (
            <button
              type="button"
              className={buttonClass}
              onClick={() => setField(['startCosts'], [])}
            >
              Startkosten hinzufügen
            </button>
          )}
          <CostRows
            label="Hangar-Baukosten"
            path={['buildCosts']}
            rows={form.buildCosts}
            commodityChoices={refs.commodities}
            setField={setField}
            setNumberError={setNumberError}
            clearNumberErrors={clearNumberErrors}
          />
          <IdListEditor
            label="Standardmodule"
            path={['defaultModuleCommodityIds']}
            values={form.defaultModuleCommodityIds}
            choices={refs.moduleOutputs}
            setField={setField}
            allowDuplicates
            reorderable
          />
        </>
      )}
      {kind === 'module' && (
        <>
          <ModuleValueGroups props={props} />
          <FixedModuleCosts {...props} />
          <Research props={props} />
        </>
      )}
      {kind === 'item' && (
        <>
          <ResearchRequirements props={props} />
          <IdListEditor
            label="Zulässige Schiffsklassen"
            path={['allowedShipClassKeys']}
            values={form.allowedShipClassKeys}
            choices={refs.classes}
            setField={setField}
          />
          <IdListEditor
            label="Gebäudefunktionen"
            path={['buildingFunctionIds']}
            values={form.buildingFunctionIds}
            choices={refs.functions}
            setField={setField}
          />
          <CostRows
            label="Fertigungskosten"
            path={['costs']}
            rows={form.costs}
            commodityChoices={refs.commodities}
            setField={setField}
            setNumberError={setNumberError}
            clearNumberErrors={clearNumberErrors}
          />
        </>
      )}
    </div>
  );
}
