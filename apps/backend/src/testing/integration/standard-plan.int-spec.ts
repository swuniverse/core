import { DataSource } from 'typeorm';
import { FactionEntity } from '../../modules/faction/entities/faction.entity';
import { GameDataService } from '../../modules/game-data/game-data.service';
import { AdminShipBuildplan } from '../../modules/spacecraft/entities/admin-ship-buildplan.entity';
import { ShipClassDef } from '../../modules/spacecraft/entities/ship-class-def.entity';
import { ShipClassService } from '../../modules/spacecraft/ship-class.service';
import { StandardPlanService } from '../../modules/spacecraft/standard-plan.service';
import { connectIntegrationDatabase, resetDatabase } from './database';

describe('standard plans', () => {
  let source: DataSource;
  let gameData: GameDataService;

  beforeAll(async () => {
    source = await connectIntegrationDatabase();
    gameData = new GameDataService();
    gameData.onModuleInit();
  }, 120_000);
  beforeEach(async () => resetDatabase(source));
  afterAll(async () => source?.destroy());

  const seedClasses = () =>
    new ShipClassService(source.getRepository(ShipClassDef), source.getRepository(FactionEntity), gameData).seedDefaults();

  it('flags the existing plans, generates the missing ones of the designer hulls once, and keeps one standard plan per class', async () => {
    await seedClasses();
    const classes = source.getRepository(ShipClassDef);
    const plans = source.getRepository(AdminShipBuildplan);
    const defender = await classes.findOneByOrFail({ key: 'REBEL_CORVETTE_DEFENDER' });
    const brahatok = await classes.findOneByOrFail({ key: 'REBEL_CORVETTE_BRAHATOK' });
    const existing = [{ slotId: 'corvette-hull-1', commodityId: 10102 }];
    await plans.save([
      { name: 'Standard C2-N2 "Defender" Korvette', shipClassId: defender.id, moduleSelections: existing },
      { name: "Kartograf Braha'tok Korvette", shipClassId: brahatok.id, moduleSelections: existing },
    ] as never);
    const service = new StandardPlanService(source, gameData);

    const created = await service.ensure();

    const flagged = await plans.findOneByOrFail({ shipClassId: defender.id });
    expect(flagged).toMatchObject({ isStandard: true, variant: null, moduleSelections: existing });
    expect(await plans.findOneByOrFail({ shipClassId: brahatok.id })).toMatchObject({ isStandard: true, variant: 'KARTOGRAF' });
    for (const key of ['EMPIRE_CORVETTE_RENDILI', 'EMPIRE_FRIGATE_LANCER', 'EMPIRE_FRIGATE_ARDENT', 'REBEL_DESTROYER_MC40A', 'REBEL_CRUISER_MC80', 'EMPIRE_CRUISER_INTIMIDATOR']) {
      const shipClass = await classes.findOneByOrFail({ key });
      const plan = await plans.findOneByOrFail({ shipClassId: shipClass.id, isStandard: true });
      expect(plan.moduleSelections.length).toBeGreaterThanOrEqual(10);
      expect(plan.name).toBe(`Standard ${shipClass.name}`);
    }
    // Hangar hulls keep the fit of their hangar definition: no plan is generated for them.
    const xWing = await classes.findOneByOrFail({ key: 'REBEL_FIGHTER_X_WING' });
    expect(await plans.countBy({ shipClassId: xWing.id })).toBe(0);
    expect(created).toBeGreaterThanOrEqual(10);

    // A second start changes nothing.
    expect(await service.ensure()).toBe(0);
    expect(await plans.count()).toBe(await plans.countBy({ isStandard: true }));

    // The database refuses a second standard plan of the same class and variant.
    await expect(plans.save({ name: 'Zweiter Standard', shipClassId: defender.id, moduleSelections: existing, isStandard: true } as never)).rejects.toThrow();
    await plans.save({ name: 'Variante ohne Flag', shipClassId: defender.id, moduleSelections: existing } as never);
  });
  it('adopts a plan whose class row is gone instead of skipping the class because of the name', async () => {
    await seedClasses();
    const classes = source.getRepository(ShipClassDef);
    const plans = source.getRepository(AdminShipBuildplan);
    const rendili = await classes.findOneByOrFail({ key: 'EMPIRE_CORVETTE_RENDILI' });
    const ghostClassId = rendili.id + 1000;
    const saved = await plans.save({ name: `Standard ${rendili.name}`, shipClassId: ghostClassId, moduleSelections: [{ slotId: 'corvette-hull-1', commodityId: 10102 }] } as never) as unknown as { id: number };

    await new StandardPlanService(source, gameData).ensure();

    expect(await plans.findOneByOrFail({ id: saved.id })).toMatchObject({ shipClassId: rendili.id, isStandard: true });
    expect(await plans.countBy({ shipClassId: rendili.id })).toBe(1);
  });
});
