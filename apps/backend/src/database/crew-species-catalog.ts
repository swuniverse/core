/** Droids belong to no faction, so nobody can select or train them. Id 0 never collides with species of players. */
export const DROID_CREW_SPECIES_ID = 0;

/**
 * Fixed Star Wars species catalog replacing STU's standard crew races. One row
 * per faction (STU races are faction bound) so each faction keeps its own
 * default chance; Human id 1 is the column default and the fallback for players
 * without a faction.
 */
export const CREW_SPECIES_CATALOG = [
  { id: DROID_CREW_SPECIES_ID, name: 'Droide', faction: null, chance: 1 },
  { id: 1, name: 'Mensch', faction: 'REBEL_ALLIANCE', chance: 50 },
  { id: 2, name: 'Mon Calamari', faction: 'REBEL_ALLIANCE', chance: 15 },
  { id: 3, name: 'Sullustaner', faction: 'REBEL_ALLIANCE', chance: 10 },
  { id: 4, name: 'Bothaner', faction: 'REBEL_ALLIANCE', chance: 10 },
  { id: 5, name: 'Duros', faction: 'REBEL_ALLIANCE', chance: 10 },
  { id: 6, name: "Twi'lek", faction: 'REBEL_ALLIANCE', chance: 5 },
  { id: 7, name: 'Mensch', faction: 'GALACTIC_EMPIRE', chance: 85 },
  { id: 8, name: 'Chiss', faction: 'GALACTIC_EMPIRE', chance: 5 },
  { id: 9, name: 'Pantoraner', faction: 'GALACTIC_EMPIRE', chance: 5, portraits: 'pantoraner' },
  { id: 10, name: 'Duros', faction: 'GALACTIC_EMPIRE', chance: 5 },
] as const;

/** Folder under `/assets/crew/` with the portraits of a catalog species, if it has any. */
export function catalogPortraitFolder(speciesId: number): string | null {
  const species = CREW_SPECIES_CATALOG.find((entry) => entry.id === speciesId);
  return species && 'portraits' in species ? species.portraits : null;
}

/** Idempotent; also used by the integration reset, which truncates via user FKs. */
export async function seedCrewSpeciesCatalog(q: { query(sql: string, parameters?: unknown[]): Promise<unknown> }): Promise<void> {
  for (const species of CREW_SPECIES_CATALOG) {
    await q.query(
      `INSERT INTO crew_species (id, name, factions, chance, "maleRatio", standard, accepted)
       VALUES ($1, $2, $3::jsonb, $4, 50, true, true) ON CONFLICT (id) DO NOTHING`,
      [species.id, species.name, JSON.stringify(species.faction ? [species.faction] : []), species.chance],
    );
  }
  await q.query(`SELECT setval(pg_get_serial_sequence('crew_species', 'id'), (SELECT max(id) FROM crew_species))`);
}
