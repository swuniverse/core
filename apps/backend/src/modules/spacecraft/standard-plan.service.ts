import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, IsNull, type Repository } from 'typeorm';
import { ADMIN_BUILDPLAN_STANDARD_STATEMENTS } from '../../database/migrations/20261202100000-admin-buildplan-standard-flag';
import { type FabricationItemDef, GameDataService } from '../game-data/game-data.service';
import { HANGAR_MODULE_NAMES, standardHangarCount } from '../game-data/ship-class-rules';
import { generateStandardFit, needsGeneratedStandardPlan } from '../game-data/standard-fit';
import { AdminShipBuildplan } from './entities/admin-ship-buildplan.entity';
import { ShipClassDef } from './entities/ship-class-def.entity';

/**
 * Every class has a standard plan, the admin buildplan that shops, spawns and the hangar use. Plans that exist are
 * only flagged; missing ones of the designer hulls are generated from the game data (see generateStandardFit) and
 * can be edited by the admin afterwards, which is the single place to change a standard fit.
 */
@Injectable()
export class StandardPlanService {
  private readonly logger = new Logger(StandardPlanService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly gameData: GameDataService,
  ) {}

  async ensure(): Promise<number> {
    const manager = this.dataSource.manager;
    for (const statement of ADMIN_BUILDPLAN_STANDARD_STATEMENTS) await manager.query(statement);
    // One-off marker: frigates, destroyers and cruisers get their standard hangars once, later admin edits stay.
    await manager.query(`ALTER TABLE "admin_ship_buildplans" ADD COLUMN IF NOT EXISTS "hangarTopUp" boolean NOT NULL DEFAULT false`);

    const classes = await manager.find(ShipClassDef);
    const flagged = new Set<number>(
      (await manager.query(`SELECT "shipClassId" FROM "admin_ship_buildplans" WHERE "isStandard" AND "variant" IS NULL`)).map(
        (row: { shipClassId: number }) => row.shipClassId,
      ),
    );
    const items = this.gameData.getAllFabricationItems().filter((item) => item.moduleType);
    const plans = manager.getRepository(AdminShipBuildplan);
    let created = 0;
    for (const shipClass of classes) {
      const def = this.gameData.getShipClassDefByKey(shipClass.key);
      if (def && flagged.has(shipClass.id)) await this.syncName(plans, shipClass.id, `Standard ${def.name}`);
      if (!def || flagged.has(shipClass.id) || !needsGeneratedStandardPlan(def)) continue;
      const layout = this.gameData.getShipClassSlotRuleForShipClass(shipClass);
      const rules = this.gameData.getShipyardRumpModuleRules(def.stuRumpId)?.moduleRules;
      if (!layout || !rules) continue;
      const selections = generateStandardFit({
        slots: layout.slots,
        items,
        levelOf: (category) => rules[category as keyof typeof rules]?.level,
        role: def.role,
        factionKey: def.factionKey,
        hangars: this.standardHangars(items, def),
        allowed: (item) => this.gameData.isShipyardModuleAllowedForShipClass(item as FabricationItemDef, shipClass),
      });
      if (selections.length === 0) {
        this.logger.warn(`Kein Standardplan für ${shipClass.key} erzeugt: keine passenden Module`);
        continue;
      }
      const name = `Standard ${def.name}`;
      const existing = await plans.findOneBy({ name });
      if (existing) {
        // A plan of that name already exists (the name is unique): it becomes the standard plan of this class, also
        // when it belonged to a class row that is gone (there is no foreign key on the class).
        const ownerExists = existing.shipClassId === shipClass.id || (await manager.existsBy(ShipClassDef, { id: existing.shipClassId }));
        if (!ownerExists) await plans.update(existing.id, { shipClassId: shipClass.id, isStandard: true, variant: null });
        else if (existing.shipClassId === shipClass.id && !existing.isStandard) await plans.update(existing.id, { isStandard: true });
        continue;
      }
      const saved = await plans.save(plans.create({ name, shipClassId: shipClass.id, moduleSelections: selections, isStandard: true, variant: null }));
      await manager.query(`UPDATE "admin_ship_buildplans" SET "hangarTopUp" = true WHERE "id" = $1`, [saved.id]);
      created += 1;
    }
    await this.addStandardHangars(classes, items);
    if (created > 0) this.logger.log(`${created} Standardpläne erzeugt`);
    return created;
  }

  private standardHangars(items: Array<{ outputCommodityId: number; moduleType?: string }>, def: { sizeClass?: number; role: string }) {
    const count = standardHangarCount(def.sizeClass, def.role);
    const hangar = items.find((item) => item.moduleType && HANGAR_MODULE_NAMES.has(item.moduleType.toLowerCase()));
    return count > 0 && hangar ? { commodityId: hangar.outputCommodityId, count } : undefined;
  }

  /** Existing standard plans of frigates, destroyers and cruisers get their hangars once (marker "hangarTopUp"). */
  private async addStandardHangars(classes: ShipClassDef[], items: Array<{ outputCommodityId: number; moduleType?: string }>): Promise<void> {
    const manager = this.dataSource.manager;
    const plans = manager.getRepository(AdminShipBuildplan);
    for (const shipClass of classes) {
      const def = this.gameData.getShipClassDefByKey(shipClass.key);
      if (!def || !needsGeneratedStandardPlan(def)) continue;
      const hangars = this.standardHangars(items, def);
      if (!hangars) continue;
      const plan = await plans.findOneBy({ shipClassId: shipClass.id, isStandard: true, variant: IsNull() });
      if (!plan) continue;
      const done = await manager.query(`SELECT "hangarTopUp" FROM "admin_ship_buildplans" WHERE "id" = $1`, [plan.id]);
      if (done[0]?.hangarTopUp) continue;
      const selections = [...(plan.moduleSelections ?? [])];
      const has = selections.filter((selection) => selection.commodityId === hangars.commodityId).length;
      const used = new Set(selections.map((selection) => selection.slotId));
      const free = (this.gameData.getShipClassSlotRuleForShipClass(shipClass)?.slots ?? []).filter(
        (slot) => slot.moduleCategory === 'SPECIAL' && !used.has(slot.slotId),
      );
      for (const slot of free.slice(0, Math.max(0, hangars.count - has))) {
        selections.push({ slotId: slot.slotId, commodityId: hangars.commodityId });
      }
      await plans.update(plan.id, { moduleSelections: selections });
      await manager.query(`UPDATE "admin_ship_buildplans" SET "hangarTopUp" = true WHERE "id" = $1`, [plan.id]);
      this.logger.log(`Standardplan ${plan.name}: ${hangars.count} Schiffshangar(s) ergänzt`);
    }
  }

  /** A class that was renamed in the game data renames its default standard plan along, unless the new name is taken. */
  private async syncName(plans: Repository<AdminShipBuildplan>, shipClassId: number, name: string): Promise<void> {
    const plan = await plans.findOneBy({ shipClassId, isStandard: true, variant: IsNull() });
    if (!plan || plan.name === name || !plan.name.startsWith('Standard ') || (await plans.existsBy({ name }))) return;
    await plans.update(plan.id, { name });
  }
}
