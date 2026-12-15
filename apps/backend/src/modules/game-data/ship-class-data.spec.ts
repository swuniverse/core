import {
  catalogDomains,
  classes,
  fabricationItems,
} from './testing/real-game-data';
import { hasReactorProfile } from '../spacecraft/reactor-fuel-profile';
import { validateFit, validateShipClassRules } from './ship-class-rules';

interface HangarRow { shipClassKey: string; defaultModuleCommodityIds: number[] }
interface TechnologyRow { id: number; dependencies?: Array<{ techIds?: number[] }> }

describe('ship class data', () => {
  const hangar = catalogDomains.ship_building.hangarShips as HangarRow[];
  const fabrication = new Map(
    fabricationItems.map((item) => [item.outputCommodityId, item]),
  );
  const technologies = catalogDomains.research.technologies as TechnologyRow[];

  it('gives every non-station class a valid build mode and size', () => {
    expect(classes.flatMap((def) => validateShipClassRules(def))).toEqual([]);
  });

  it('links every buildable Rebel and Imperial class to a research that exists, and no research to two classes', () => {
    const techIds = new Set(technologies.map((tech) => tech.id));
    const playerClasses = classes.filter(
      (def) =>
        ['REBEL_ALLIANCE', 'GALACTIC_EMPIRE'].includes(def.factionKey ?? '') &&
        def.category !== 'STATION' &&
        ['HULL', 'MODULE'].includes(def.buildMode ?? '') &&
        !def.isNpc,
    );
    const problems = playerClasses
      .filter((def) => !def.unlockTechId || !techIds.has(def.unlockTechId))
      .map((def) => `${def.key}: Forschung ${def.unlockTechId ?? 'fehlt'} nicht im Forschungsbaum`);
    const byTech = new Map<number, string[]>();
    for (const def of classes) if (def.unlockTechId) byTech.set(def.unlockTechId, [...(byTech.get(def.unlockTechId) ?? []), def.key]);
    for (const [tech, keys] of byTech) if (keys.length > 1) problems.push(`Forschung ${tech} gehört zu mehreren Klassen: ${keys.join(', ')}`);
    expect(problems).toEqual([]);
  });

  it('has no research that requires or excludes a research that does not exist', () => {
    const ids = new Set(technologies.map((tech) => tech.id));
    const dangling = technologies.flatMap((tech) =>
      (tech.dependencies ?? []).flatMap((dependency) => (dependency.techIds ?? []).filter((id) => !ids.has(id)).map((id) => `${tech.id} -> ${id}`)),
    );
    expect(dangling).toEqual([]);
  });

  it('has unique class keys', () => {
    const keys = classes.map((def) => def.key);
    expect(keys.filter((key, index) => keys.indexOf(key) !== index)).toEqual([]);
  });

  it('keeps the standard configurations free of foreign-faction modules and gives torpedo hulls a multi launcher', () => {
    const problems = hangar.flatMap((ship) => {
      const def = classes.find((candidate) => candidate.key === ship.shipClassKey);
      if (!def) return [`${ship.shipClassKey}: Klasse fehlt`];
      const modules = ship.defaultModuleCommodityIds.flatMap((id) => {
        const item = fabrication.get(id);
        return item ? [{ moduleType: item.moduleType ?? '', faction: item.faction ?? null }] : [];
      });
      return validateFit(def, modules);
    });
    expect(problems).toEqual([]);
  });

  it('gives every standard configuration exactly one reactor that the code can load', () => {
    const problems: string[] = [];
    for (const ship of hangar) {
      const items = ship.defaultModuleCommodityIds.map((id) => fabrication.get(id));
      if (items.some((item) => !item)) problems.push(`${ship.shipClassKey}: unbekanntes Modul in der Standardkonfiguration`);
      const reactors = items.filter((item) => item && /Reaktor/.test(item.moduleType ?? item.displayName ?? ''));
      // Work bees are built with hull, special and computer module only and have no reactor by design.
      if (classes.find((def) => def.key === ship.shipClassKey)?.role === 'WORKBEE') continue;
      if (reactors.length !== 1) problems.push(`${ship.shipClassKey}: ${reactors.length} Reaktoren statt 1`);
      else if (!hasReactorProfile(reactors[0]!.moduleType ?? '')) problems.push(`${ship.shipClassKey}: Reaktor "${reactors[0]!.moduleType}" ohne Ladeprofil`);
    }
    expect(problems).toEqual([]);
  });
});
