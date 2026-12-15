import type { EntityManager } from 'typeorm';

export interface StandardBuildplanDef {
  shipClassKey: string;
  name: string;
  moduleSelections: Array<{ slotId: string; commodityId: number }>;
}

/** Explicit initial plans only. An existing plan, including an empty fit, belongs to the admin. */
export async function importStandardBuildplans(manager: EntityManager, plans: StandardBuildplanDef[]): Promise<void> {
  for (const plan of plans) {
    const [hull] = await manager.query('SELECT id FROM ship_class_defs WHERE key=$1', [plan.shipClassKey]);
    if (!hull) throw new Error(`Standardplan: Schiffsklasse fehlt: ${plan.shipClassKey}`);
    const existing = await manager.query(`SELECT id FROM admin_ship_buildplans WHERE "shipClassId"=$1 AND "isStandard" AND variant IS NULL`, [hull.id]);
    if (existing.length) continue;
    const named = await manager.query('SELECT "shipClassId" FROM admin_ship_buildplans WHERE name=$1', [plan.name]);
    if (named.length) {
      if (named[0].shipClassId !== hull.id) throw new Error(`Standardplanname gehört zu einer anderen Klasse: ${plan.name}`);
      continue;
    }
    const slots: { slotId: string }[] = await manager.query('SELECT "slotId" FROM ship_class_slots WHERE "shipClassKey"=$1', [plan.shipClassKey]);
    for (const selection of plan.moduleSelections) {
      if (!slots.some(slot => slot.slotId === selection.slotId)) throw new Error(`Standardplan ${plan.shipClassKey}: Slot fehlt: ${selection.slotId}`);
    }
    await manager.query(`INSERT INTO admin_ship_buildplans (name,"shipClassId","moduleSelections","isStandard",variant)
      VALUES ($1,$2,$3,true,NULL)`, [plan.name, hull.id, JSON.stringify(plan.moduleSelections)]);
  }
}
