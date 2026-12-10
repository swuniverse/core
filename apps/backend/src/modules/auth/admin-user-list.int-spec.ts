import { GUARDS_METADATA } from '@nestjs/common/constants';
import { AllianceRole, Faction } from '@swuniverse/shared';
import { DataSource } from 'typeorm';
import {
  connectIntegrationDatabase,
  createUser,
  factionId,
  resetDatabase,
} from '../../testing/integration/database';
import { TypeOrmAllianceStore } from '../alliance/typeorm-alliance.store';
import { AdminGuard } from './admin.guard';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { User } from './user.entity';

/** sh-AUD-12d: the admin player list shows avatar and alliance like STU. */
describe('admin player list (PostgreSQL)', () => {
  let source: DataSource;
  beforeAll(async () => {
    source = await connectIntegrationDatabase();
  });
  beforeEach(async () => resetDatabase(source));
  afterAll(async () => source?.destroy());

  it('returns avatar and alliance, null for players without', async () => {
    const rebels = await factionId(source, Faction.REBEL_ALLIANCE);
    const member = await createUser(source, { factionId: rebels, avatar: '/avatars/leia.png' });
    const loner = await createUser(source, { factionId: rebels });
    const store = new TypeOrmAllianceStore(source);
    const alliance = await store.insertAlliance({ name: 'Echo', description: '', factionId: rebels });
    await store.insertMembership({ allianceId: alliance.id, userId: member.id, role: AllianceRole.NONE });

    const service = Object.assign(Object.create(AuthService.prototype), {
      userRepo: source.getRepository(User),
    }) as AuthService;
    const list = await service.listUsers();

    expect(list.find(({ id }) => id === member.id)).toMatchObject({
      avatar: '/avatars/leia.png',
      alliance: { id: alliance.id, name: 'Echo' },
    });
    expect(list.find(({ id }) => id === loner.id)).toMatchObject({ avatar: null, alliance: null });
  });

  it('is restricted to admins', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, AuthController.prototype.listUsers)).toContain(AdminGuard);
  });
});
