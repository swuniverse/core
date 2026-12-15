import { generateStandardFit, needsGeneratedStandardPlan } from './standard-fit';
import { validateFit } from './ship-class-rules';
import { classes, moduleItems, rumpRules, slotRules, type ClassRow } from './testing/real-game-data';
import type { ShipyardType } from './shipyard-types';

const fitFor = (def: ClassRow) =>
  generateStandardFit({
    slots: slotRules.find((rule) => rule.shipClassKey === def.key)!.slots,
    items: moduleItems as never,
    levelOf: (category) => rumpRules.get(def.key)?.[category as ShipyardType]?.level,
    role: def.role,
    factionKey: def.factionKey,
  });

describe('standard fit generator on the real game data', () => {
  const targets = classes.filter((def) => needsGeneratedStandardPlan(def));

  it('reproduces the existing standard plan of the Defender', () => {
    const defender = classes.find((def) => def.key === 'REBEL_CORVETTE_DEFENDER')!;
    expect(fitFor(defender).map((selection) => selection.commodityId)).toEqual([
      800000011, // Matrix-Panzerung L2
      800000034, // Standard-Deflektorschild
      800000201, // Astromechdroide
      800000073, // Sublicht-Ionenantrieb
      800000099, // Sensor
      800000135, // Standard-Hyperantrieb
      800000087, // Hypermaterie-Reaktor
      800000063, // Energieverteiler
      800000176, // Schwerer Turbolaser (role PULSE)
      800000123, // Protonentorpedo-Werfer (light launcher)
    ]);
  });

  it('fills every slot but the optional special slots with a module of the standard level of the hull', () => {
    const problems: string[] = [];
    for (const def of targets) {
      const layout = slotRules.find((rule) => rule.shipClassKey === def.key)!;
      const fit = fitFor(def);
      const wanted = layout.slots.filter((slot) => slot.moduleCategory !== 'SPECIAL').map((slot) => slot.slotId);
      const got = fit.map((selection) => selection.slotId);
      if (JSON.stringify(wanted) !== JSON.stringify(got)) problems.push(`${def.key}: Slots ${got.length} von ${wanted.length} gefüllt`);
      for (const selection of fit) {
        const item = moduleItems.find((candidate) => candidate.outputCommodityId === selection.commodityId)!;
        const level = item.shipyardType ? rumpRules.get(def.key)?.[item.shipyardType]?.level : undefined;
        if (item.moduleLevel !== level) problems.push(`${def.key}: ${item.moduleType} Stufe ${item.moduleLevel}, erwartet ${level}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('never takes a module of the other faction and follows the weapon profile of the role', () => {
    const problems = targets.flatMap((def) =>
      validateFit(
        { key: def.key, role: def.role, factionKey: def.factionKey },
        fitFor(def).map((selection) => {
          const item = moduleItems.find((candidate) => candidate.outputCommodityId === selection.commodityId)!;
          return { moduleType: item.moduleType ?? '', faction: item.faction ?? null };
        }),
      ),
    );
    // A role without weapon profile (scouts) takes light weapons; the multi launcher rule only concerns TORPEDO.
    expect(problems).toEqual([]);
  });

  it('is meant for the combat designer hulls and the NPC super cruiser', () => {
    const keys = targets.map((def) => def.key);
    expect(keys).toContain('EMPIRE_CORVETTE_RENDILI');
    expect(keys).toContain('EMPIRE_FRIGATE_LANCER');
    expect(keys).toContain('REBEL_CRUISER_MC80');
    expect(keys).toContain('EMPIRE_CRUISER_INTIMIDATOR');
    expect(keys).not.toContain('REBEL_FIGHTER_X_WING');
    expect(keys).not.toContain('REBEL_FREIGHTER_HAWK');
  });
});
