import 'reflect-metadata';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  connectIntegrationDatabase,
  createUser,
  resetDatabase,
} from '../../testing/integration/database';
import { User } from '../auth/user.entity';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { Crew, CrewType } from '../colony/entities/crew.entity';
import { GalaxyField } from '../starmap/entities/galaxy-field.entity';
import { GalaxyFieldType } from '../starmap/entities/galaxy-field-type.entity';
import { Layer } from '../starmap/entities/layer.entity';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import { CrewEnhancementService } from './crew-enhancement.service';
import { CREW_ENHANCEMENT_AMOUNTS, CrewEnhancementEvent } from './crew-expertise';
import { ForeignCrewExperience } from './foreign-crew-experience';
import { CrewRank } from './crew-rank';
import { CrewSkill } from './entities/crew-skill.entity';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { Spacecraft } from './entities/spacecraft.entity';

describe('CrewEnhancementService (PostgreSQL, sc-WP-CREW-5a/5b)', () => {
  let dataSource: DataSource;
  let service: CrewEnhancementService;
  let me: User;
  let other: User;
  let shipClassId: number;
  let locationId: number;

  beforeAll(async () => {
    dataSource = await connectIntegrationDatabase();
    service = new CrewEnhancementService(dataSource);
  });
  afterAll(async () => {
    if (dataSource?.isInitialized) await dataSource.destroy();
  });

  beforeEach(async () => {
    await resetDatabase(dataSource);
    me = await createUser(dataSource, { username: 'me' });
    other = await createUser(dataSource, { username: 'other' });
    const layer = await dataSource.getRepository(Layer).save({ name: 'Kern', width: 5, height: 5, isHidden: false });
    const fieldTypeId = (await dataSource.getRepository(GalaxyFieldType).findOneByOrFail({})).id;
    const field = await dataSource.getRepository(GalaxyField).save({ layerId: layer.id, cx: 2, cy: 3, fieldTypeId });
    locationId = (await dataSource.getRepository(SpaceLocation).findOneByOrFail({ galaxyFieldId: field.id })).id;
    shipClassId = (
      await dataSource.getRepository(ShipClassDef).save({ key: 'TEST_FRIGATE', name: 'Fregatte', category: 'FRIGATE', role: 'ESCORT' })
    ).id;
  });

  const ship = (user: User) =>
    dataSource.getRepository(Spacecraft).save({
      name: 'Schiff', userId: user.id, shipClassId, locationId, hullMax: 100,
    } as Partial<Spacecraft> as Spacecraft);
  const crew = async (owner: User, spacecraftId: number, rank: CrewRank, expertise = 0) => {
    const member = await dataSource.getRepository(Crew).save({ userId: owner.id, name: `Crew ${Math.random()}`, rank } as Crew);
    await dataSource.getRepository(CrewAssignment).save({ crewId: member.id, userId: owner.id, spacecraftId, slot: CrewType.COMMAND } as CrewAssignment);
    if (expertise) await dataSource.getRepository(CrewSkill).save({ crewId: member.id, position: CrewType.COMMAND, expertise });
    return member;
  };
  const rankCount = (rank: CrewRank) => dataSource.getRepository(Crew).count({ where: { userId: me.id, rank } });

  it('keeps the admiral limit when two promotions race for the last slot', async () => {
    const own = await ship(me);
    await crew(me, own.id, CrewRank.ADMIRAL);
    await crew(me, own.id, CrewRank.ADMIRAL);
    const first = await crew(me, own.id, CrewRank.COMMODORE, 100_000);
    const second = await crew(me, own.id, CrewRank.COMMODORE, 100_000);

    // Holds each promotion before its rank count until both arrive (or 300 ms pass, when the lock serializes them).
    const count = EntityManager.prototype.count;
    let arrived = 0;
    let release = () => undefined as void;
    const bothArrived = new Promise<void>((resolve) => (release = resolve));
    const spy = jest.spyOn(EntityManager.prototype, 'count').mockImplementation(async function (
      this: EntityManager,
      ...args: Parameters<EntityManager['count']>
    ) {
      if (args[0] === Crew && (args[1]?.where as { rank?: unknown })?.rank) {
        if (++arrived === 2) release();
        await Promise.race([bothArrived, new Promise((resolve) => setTimeout(resolve, 300))]);
      }
      return count.apply(this, args);
    });

    const results = await Promise.allSettled([
      service.promote(me.id, own.id, first.id),
      service.promote(me.id, own.id, second.id),
    ]);
    spy.mockRestore();

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((result): result is PromiseRejectedResult => result.status === 'rejected');
    expect(rejected?.reason).toBeInstanceOf(BadRequestException);
    expect(await rankCount(CrewRank.ADMIRAL)).toBe(3);
  });

  it('refuses crew that is not on the given ship of the player', async () => {
    const own = await ship(me);
    const elsewhere = await ship(me);
    const foreign = await ship(other);
    const member = await crew(me, elsewhere.id, CrewRank.LIEUTENANT_COMMANDER, 10_000);

    await expect(service.promote(me.id, own.id, member.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.promote(me.id, foreign.id, member.id)).rejects.toBeInstanceOf(NotFoundException);
    expect(await rankCount(CrewRank.COMMANDER)).toBe(0);

    await service.promote(me.id, elsewhere.id, member.id);
    expect(await rankCount(CrewRank.COMMANDER)).toBe(1);
  });
  describe('XP cooldown (sc-WP-CREW-5b)', () => {
    const expertise = async (crewId: number) =>
      (await dataSource.getRepository(CrewSkill).findOneBy({ crewId, position: CrewType.COMMAND }))?.expertise ?? 0;

    it('grants a cooldown event once per crew within the cooldown', async () => {
      const own = await ship(me);
      const member = await crew(me, own.id, CrewRank.CADET);

      await service.enhanceSpacecraft(own.id, CrewEnhancementEvent.FOREIGN_CONTACT_MESSAGE);
      await service.enhanceSpacecraft(own.id, CrewEnhancementEvent.FOREIGN_CONTACT_MESSAGE);
      expect(await expertise(member.id)).toBe(5);

      await dataSource.query(`UPDATE crew_enhancement_cooldowns SET "grantedAt" = now() - interval '3601 seconds'`);
      await service.enhanceSpacecraft(own.id, CrewEnhancementEvent.FOREIGN_CONTACT_MESSAGE);
      expect(await expertise(member.id)).toBe(10);
    });

    it('grants a cooldown event once when two triggers race', async () => {
      const own = await ship(me);
      const member = await crew(me, own.id, CrewRank.CADET);

      await Promise.all([
        service.enhanceSpacecraft(own.id, CrewEnhancementEvent.FOREIGN_CONTACT_MESSAGE),
        service.enhanceSpacecraft(own.id, CrewEnhancementEvent.FOREIGN_CONTACT_MESSAGE),
      ]);
      expect(await expertise(member.id)).toBe(5);
    });

    it('keeps granting events without cooldown', async () => {
      const own = await ship(me);
      const member = await crew(me, own.id, CrewRank.CADET);
      await dataSource.getRepository(CrewAssignment).update({ crewId: member.id }, { slot: CrewType.TECHNICAL });

      await service.enhanceSpacecraft(own.id, CrewEnhancementEvent.REPAIR_COMPLETED);
      await service.enhanceSpacecraft(own.id, CrewEnhancementEvent.REPAIR_COMPLETED);
      const skill = await dataSource.getRepository(CrewSkill).findOneBy({ crewId: member.id, position: CrewType.TECHNICAL });
      expect(skill?.expertise).toBe(20);
    });
  });

  // sc-WP-CREW-5d: the events wired to their STU sources raise expertise exactly at their slots.
  describe('events wired in sc-WP-CREW-5d', () => {
    const wired = [
      CrewEnhancementEvent.SALVAGE_EMERGENCY_PODS,
      CrewEnhancementEvent.FOREIGN_SPACECRAFT_SCAN,
      CrewEnhancementEvent.FOREIGN_COLONY_SCAN,
      CrewEnhancementEvent.EVADE_ATTACK,
      CrewEnhancementEvent.ESCAPE_TRACTOR_BEAM,
      CrewEnhancementEvent.ACTIVATE_TRACTOR_BEAM,
      CrewEnhancementEvent.SET_ALERT_YELLOW_OR_RED,
      CrewEnhancementEvent.DECLOAK_FOREIGN_SPACECRAFT,
      CrewEnhancementEvent.START_FOREIGN_SUBSPACE_ANALYSIS,
      CrewEnhancementEvent.SUBSPACE_ELLIPSE_TICK,
      CrewEnhancementEvent.ATTACK_FOREIGN_COLONY,
      CrewEnhancementEvent.CONSTRUCTION_CREATED,
      CrewEnhancementEvent.BEAM_COMMODITIES,
    ];

    it.each(wired)('%s raises expertise only at its slots', async (event) => {
      const own = await ship(me);
      const bySlot = new Map<CrewType, number>();
      for (const slot of Object.values(CrewType).filter((type) => type !== CrewType.CREWMAN)) {
        const member = await dataSource.getRepository(Crew).save({ userId: me.id, name: `Crew ${slot}` } as Crew);
        await dataSource.getRepository(CrewAssignment).save({ crewId: member.id, userId: me.id, spacecraftId: own.id, slot } as CrewAssignment);
        bySlot.set(slot, member.id);
      }

      await service.enhanceSpacecraft(own.id, event);

      for (const [slot, crewId] of bySlot) {
        const skill = await dataSource.getRepository(CrewSkill).findOneBy({ crewId, position: slot });
        expect([slot, skill?.expertise ?? 0]).toEqual([slot, CREW_ENHANCEMENT_AMOUNTS[event][slot] ?? 0]);
      }
    });

    it('grants foreign experience only against a non-NPC owner who is no friend', async () => {
      const own = await ship(me);
      const member = await dataSource.getRepository(Crew).save({ userId: me.id, name: 'Wissenschaft' } as Crew);
      await dataSource.getRepository(CrewAssignment).save({ crewId: member.id, userId: me.id, spacecraftId: own.id, slot: CrewType.SCIENCE } as CrewAssignment);
      const npc = await createUser(dataSource, { username: 'npc', isNpc: true });
      const friend = await createUser(dataSource, { username: 'friend' });
      const relationships = { resolve: jest.fn(async (_viewer: number, otherId: number) => ({ isFriend: otherId === friend.id })) };
      const foreign = new ForeignCrewExperience(dataSource, relationships as never, service);
      const expertise = async () =>
        (await dataSource.getRepository(CrewSkill).findOneBy({ crewId: member.id, position: CrewType.SCIENCE }))?.expertise ?? 0;

      for (const owner of [me.id, npc.id, friend.id, null]) {
        await foreign.grant(own, owner, CrewEnhancementEvent.SUBSPACE_ELLIPSE_TICK);
      }
      expect(await expertise()).toBe(0);

      await foreign.grant(own, other.id, CrewEnhancementEvent.SUBSPACE_ELLIPSE_TICK);
      expect(await expertise()).toBe(5);
    });
  });
});
