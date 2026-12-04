export const Permission = {
  MAP_EDITOR: 'MAP_EDITOR',
  COLONY_SANDBOX: 'COLONY_SANDBOX',
  CREW_SPECIES_MODERATION: 'CREW_SPECIES_MODERATION',
} as const;

export type PermissionKey = (typeof Permission)[keyof typeof Permission];
