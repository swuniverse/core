import { Faction } from '@swuniverse/shared';
import { DataSource } from 'typeorm';
import { NpcKey } from '../../modules/auth/npc-account.service';
import { User } from '../../modules/auth/user.entity';
import { ShipClassDef } from '../../modules/spacecraft/entities/ship-class-def.entity';
import { Spacecraft } from '../../modules/spacecraft/entities/spacecraft.entity';
import { ESCAPE_POD_CATEGORY } from '../../modules/spacecraft/escape-pod.service';
import { factionId } from './database';

const POD_CLASS_KEYS: Record<Faction, string> = {
  [Faction.REBEL_ALLIANCE]: 'REBEL_ESCAPE_PODS',
  [Faction.GALACTIC_EMPIRE]: 'IMPERIAL_ESCAPE_PODS',
};

/** "Niemand" and the pod classes, normally seeded on app start (NpcAccountService, ShipClassService). */
export async function seedEscapePodSupport(source: DataSource) {
  const users = source.getRepository(User);
  const noone =
    (await users.findOneBy({ npcKey: NpcKey.NOONE })) ??
    (await users.save(
      users.create({ username: '~0', displayName: 'Niemand', email: 'npc-noone@invalid.local', passwordHash: '', isNpc: true, npcKey: NpcKey.NOONE }),
    ));
  const classes = source.getRepository(ShipClassDef);
  const classIds = {} as Record<Faction, number>;
  for (const faction of [Faction.REBEL_ALLIANCE, Faction.GALACTIC_EMPIRE]) {
    const key = POD_CLASS_KEYS[faction];
    classIds[faction] = (
      (await classes.findOneBy({ key })) ??
      (await classes.save({
        key,
        name: faction === Faction.REBEL_ALLIANCE ? 'Rettungskapseln der Rebellenallianz' : 'Imperiale Rettungskapseln',
        category: ESCAPE_POD_CATEGORY,
        role: ESCAPE_POD_CATEGORY,
        buildMode: 'WRECK',
        sizeClass: 0,
        factionId: await factionId(source, faction),
        hullBase: 1,
        prestige: -20,
        isNpc: true,
      }))
    ).id;
  }
  return { noone, classIds };
}

/** An escape pod spacecraft of Niemand; put crew aboard through `crew_assignments.spacecraftId`. */
export async function createEscapePod(
  source: DataSource,
  locationId: number,
  { faction = Faction.REBEL_ALLIANCE, name = 'Rettungskapseln von (1)', crew = 0 } = {},
): Promise<Spacecraft> {
  const { noone, classIds } = await seedEscapePodSupport(source);
  return source.getRepository(Spacecraft).save({
    name,
    shipClassId: classIds[faction],
    userId: noone.id,
    locationId,
    hull: 1,
    hullMax: 1,
    shields: 0,
    shieldsMax: 0,
    energy: 0,
    energyMax: 0,
    crew,
    crewMax: crew,
    crewRequired: 0,
    runtimeSystems: {},
  } as Partial<Spacecraft> as Spacecraft);
}
