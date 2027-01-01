import { t } from '../../lib/i18n';

export type ColonyMainView =
  'information' | 'build' | 'social' | 'building-control' | 'settings';

export type ColonyContextView =
  | 'orbit-management'
  | 'hangar'
  | 'shipyard'
  | 'fabrication'
  | 'defense'
  | 'waste'
  | 'telescope'
  | null;

export const COLONY_MAIN_VIEWS = [
  { key: 'information', get label() { return t('Informationen'); } },
  { key: 'build', get label() { return t('Baumenü'); } },
  { key: 'social', get label() { return t('Soziales'); } },
  { key: 'building-control', get label() { return t('Gebäudeschaltung'); } },
  { key: 'settings', get label() { return t('Einstellungen'); } },
] as const;

export type BuildingContextAction = {
  view: Exclude<ColonyContextView, null>;
  label: string;
  enabled: boolean;
  /** The building's function that opens this view (e.g. which fab or yard). */
  functionId?: number;
  reason?: string;
};

export const FIGHTER_YARD_FUNCTION_ID = 800400026;
export const SHIELD_GENERATOR_FUNCTION_ID = 800400016;
export const SHIELD_BATTERY_FUNCTION_ID = 800400017;
export const TORPEDO_FAB_FUNCTION_ID = 800400030;
export const MODULE_FAB_FUNCTION_IDS = [800400002, 800400003, 800400004, 800400005, 800400006, 800400007, 800400008, 800400009, 800400010];
export const COMPONENT_FAB_FUNCTION_IDS = [800400021, 800400022];

/** STU menu kind of a fabrication building function. */
export function getFabricationMenuKind(
  functionId: number | null | undefined,
): 'module' | 'component' | 'torpedo' {
  if (functionId === TORPEDO_FAB_FUNCTION_ID) return 'torpedo';
  if (functionId != null && COMPONENT_FAB_FUNCTION_IDS.includes(functionId))
    return 'component';
  return 'module';
}

const BUILDING_CONTEXT_DEFINITIONS: Array<{
  view: BuildingContextAction['view'];
  label: string;
  functionIds: readonly number[];
  requiresActiveField?: boolean;
}> = [
  { view: 'hangar', get label() { return t('Hangar öffnen'); }, functionIds: [800400025] },
  {
    view: 'shipyard',
    get label() { return t('Werft öffnen'); },
    functionIds: [800400026, 800400027, 800400028, 800400029, 800400013],
    // STU opens shipyard menus for deactivated buildings too (disassembly needs no active yard).
    requiresActiveField: false,
  },
  {
    view: 'waste',
    get label() { return t('Müllverbrennung'); },
    functionIds: [800400015],
    requiresActiveField: false,
  },
  {
    view: 'fabrication',
    get label() { return t('Modulherstellung'); },
    functionIds: MODULE_FAB_FUNCTION_IDS,
  },
  {
    view: 'fabrication',
    get label() { return t('Komponentenherstellung'); },
    functionIds: COMPONENT_FAB_FUNCTION_IDS,
  },
  {
    view: 'fabrication',
    get label() { return t('Torpedoherstellung'); },
    functionIds: [TORPEDO_FAB_FUNCTION_ID],
  },
  {
    view: 'defense',
    get label() { return t('Verteidigung öffnen'); },
    functionIds: [800400016, 800400017, 800400018, 800400019, 800400020],
  },
  {
    view: 'telescope',
    get label() { return t('Hyperraum-Teleskop'); },
    functionIds: [800400023],
    requiresActiveField: false,
  },
];

export type BuildingContextAvailability = Partial<
  Record<
    Exclude<ColonyContextView, null>,
    { enabled: boolean; reason?: string }
  >
>;

export function getBuildingContextActions(
  functionIds: number[],
  isFieldActive: boolean,
  availability?: BuildingContextAvailability,
): BuildingContextAction[] {
  return BUILDING_CONTEXT_DEFINITIONS.filter(
    (definition) =>
      definition.functionIds.some((functionId) =>
        functionIds.includes(functionId),
      ) &&
      // The fighter yard is the hangar's front door: no separate hangar entry.
      !(definition.view === 'hangar' && functionIds.includes(FIGHTER_YARD_FUNCTION_ID)),
  ).map(
    ({
      view,
      label,
      functionIds: viewFunctionIds,
      requiresActiveField = true,
    }) => {
      const contextAvailability = availability?.[view];
      const enabled =
        (!requiresActiveField || isFieldActive) &&
        (contextAvailability?.enabled ?? true);
      const reason = !enabled
        ? requiresActiveField && !isFieldActive
          ? t('Gebäude ist deaktiviert')
          : contextAvailability?.reason
        : undefined;
      const functionId = functionIds.find((id) => viewFunctionIds.includes(id));
      return {
        view,
        label,
        enabled,
        ...(functionId != null ? { functionId } : {}),
        ...(reason ? { reason } : {}),
      };
    },
  );
}
