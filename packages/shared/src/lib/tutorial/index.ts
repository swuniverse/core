export const TUTORIAL_VIEWS = [
  'maindesk',
  'colony',
  'research',
  'spacecraft',
  'ship',
  'starmap',
  'messages',
  'holonet',
  'trade',
  'alliances',
  'database',
  'stations',
  'events',
] as const;

export type TutorialView = (typeof TUTORIAL_VIEWS)[number];

export interface TutorialStepDto {
  id: string;
  title: string;
  text: string;
  /** `data-tutorial` keys to highlight; the step also shows while none of them is on the page. */
  targets?: readonly string[];
  /** Event that completes the step; the player may skip it as well. */
  waitFor?: string;
}

export interface TutorialDefinitions {
  version: number;
  views: Partial<Record<TutorialView, readonly TutorialStepDto[]>>;
}

export interface TutorialViewDto {
  version: number;
  view: TutorialView;
  steps: readonly TutorialStepDto[];
  currentStepId: string;
}

export interface SetTutorialStepDto {
  stepId: string;
}

export interface TutorialStatusDto {
  enabled: boolean;
}

export const FIRST_STEP_KEYS = [
  'BUILD',
  'FOOD',
  'ENERGY',
  'FLY',
  'CHEMISTRY',
  'SHIPYARD',
  'OWN_SHIP',
] as const;

export type FirstStepKey = (typeof FIRST_STEP_KEYS)[number];

export interface FirstStepDto {
  key: FirstStepKey;
  completed: boolean;
  href: string;
  /** Catalog name of the research or building the step is about. */
  name?: string;
}
