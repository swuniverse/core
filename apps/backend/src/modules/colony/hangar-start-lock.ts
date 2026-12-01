/**
 * Why a hangar hull cannot be started right now, or null when it can. The same conditions make the server
 * refuse the start, so the button is disabled instead of leaving a half-started ship on the ground.
 */
export function hangarStartLockReason(input: {
  colonizerLockReason?: string | null;
  crewAvailable: number;
  crewRequired: number;
}): string | null {
  if (input.colonizerLockReason) return input.colonizerLockReason;
  if (input.crewAvailable < input.crewRequired) {
    return `Nicht genug ausgebildete Crew: benötigt ${input.crewRequired}, vorhanden ${input.crewAvailable}`;
  }
  return null;
}
