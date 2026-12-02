import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { Reflector } from '@nestjs/core';
import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Faction } from '@swuniverse/shared';
import { connectIntegrationDatabase, createUser, resetDatabase } from '../../testing/integration/database';
import { makePng } from '../alliance/testing/png-fixtures';
import { User } from '../auth/user.entity';
import { PermissionGuard } from '../auth/permission.guard';
import type { MessagingService } from '../messaging/messaging.service';
import { CrewSpecies } from '../spacecraft/entities/crew-species.entity';
import { UserCrewSpecies } from '../spacecraft/entities/user-crew-species.entity';
import { listCrewSpeciesSelection } from '../spacecraft/crew-species';
import { CrewSpeciesModerationController } from './crew-species.controller';
import { CrewSpeciesSubmissionService, type UploadedGraphic } from './crew-species-submission.service';

describe('crew species submission and moderation (PostgreSQL, soc-AUD-12f)', () => {
  let dataSource: DataSource;
  let service: CrewSpeciesSubmissionService;
  let sent: Array<[number, string]>;
  let creator: User;
  let moderator: User;
  let other: User;

  beforeAll(async () => {
    dataSource = await connectIntegrationDatabase();
  });
  afterAll(async () => {
    if (dataSource?.isInitialized) await dataSource.destroy();
  });
  beforeEach(async () => {
    await resetDatabase(dataSource);
    sent = [];
    const messaging = { sendSystem: async (id: number, body: string) => void sent.push([id, body]) };
    service = new CrewSpeciesSubmissionService(dataSource, messaging as unknown as MessagingService);
    creator = await createUser(dataSource, { faction: Faction.REBEL_ALLIANCE });
    moderator = await createUser(dataSource, { faction: Faction.GALACTIC_EMPIRE, permissions: ['CREW_SPECIES_MODERATION'] });
    other = await createUser(dataSource, { faction: Faction.GALACTIC_EMPIRE });
  });

  const portrait = makePng(51, 52);
  const files = (genders: Array<'m' | 'w'>, image = portrait): UploadedGraphic[] =>
    genders.flatMap((gender) => [1, 2, 3, 4, 5, 6].map((slot) => ({ fieldname: `${gender}${slot}`, buffer: image })));
  const input = { name: 'Ithorianer', maleRatio: '100', chance: '20', shared: '1', factions: ['GALACTIC_EMPIRE', 'NOPE'] };
  const submit = () => service.submit({ sub: creator.id }, input, files(['m']));
  const actor = (user: User) => ({ sub: user.id });

  it('stores a submission with its portraits and notifies moderators', async () => {
    const [own] = await submit();
    expect(own).toMatchObject({
      name: 'Ithorianer', status: 'PENDING', shared: true, factions: ['REBEL_ALLIANCE', 'GALACTIC_EMPIRE'], creatorName: creator.username,
    });
    expect(Object.keys(own.graphics).sort()).toEqual(['m1', 'm2', 'm3', 'm4', 'm5', 'm6']);
    expect(own.graphics.m1).toMatch(/^data:image\/png;base64,/);
    expect(sent).toEqual([[moderator.id, `Die Crew-Spezies Ithorianer wurde von Spieler ${creator.id} zur Freigabe eingereicht`]]);
    await expect(service.publicGraphic(own.id, 'm1')).rejects.toThrow('Grafik nicht gefunden');
  });

  it('rejects invalid names, missing or wrong portraits and a fourth species', async () => {
    await expect(service.submit(actor(creator), { ...input, name: 'kleiner' }, files(['m']))).rejects.toThrow('Großbuchstaben');
    await expect(service.submit(actor(creator), { ...input, maleRatio: '50' }, files(['m']))).rejects.toThrow(
      'Für Frauen Grafik 1 wurde keine Datei hochgeladen',
    );
    await expect(service.submit(actor(creator), input, files(['m'], makePng(52, 52)))).rejects.toThrow(
      'Grafik 1 für Männer muss eine PNG-Datei mit 51x52 Pixeln und höchstens 10 KB sein',
    );
    for (let i = 0; i < 3; i++) await submit();
    await expect(submit()).rejects.toThrow('maximal drei');
    await service.submit({ sub: creator.id, isAdmin: true }, input, files(['m']));
    expect(await dataSource.getRepository(CrewSpecies).countBy({ creatorUserId: creator.id })).toBe(4);
  });

  it('accepts once, selects it for the creator and serves the portraits publicly', async () => {
    const [own] = await submit();
    const result = await service.decide(actor(moderator), own.id, 'accept', '');
    expect(result.accepted.map((s) => s.id)).toEqual([own.id]);
    await expect(service.decide(actor(moderator), own.id, 'reject', '')).rejects.toThrow('kann nicht moderiert werden');
    expect(await dataSource.getRepository(UserCrewSpecies).findOneBy({ userId: creator.id, speciesId: own.id })).toMatchObject({ chance: 20 });
    expect(sent.at(-1)).toEqual([creator.id, 'Deine Crew-Spezies Ithorianer wurde akzeptiert']);
    expect((await service.publicGraphic(own.id, 'm3')).subarray(1, 4).toString()).toBe('PNG');
    await expect(service.publicGraphic(own.id, 'w3')).rejects.toThrow('Grafik nicht gefunden');

    // Shared to the Empire: selectable there with portraits.
    const offered = (await listCrewSpeciesSelection(dataSource.manager, other.id)).find((s) => s.id === own.id);
    expect(offered?.portraits).toHaveLength(6);
    expect(offered?.portraits[0]).toBe(`/api/crew-species/${own.id}/graphics/m1?v=1`);
  });

  it('rejects with a reason, then allows a resubmission keeping stored portraits', async () => {
    const [own] = await submit();
    await expect(service.resubmit(actor(creator), own.id, input, [])).rejects.toThrow('Nur eigene abgelehnte');
    await service.decide(actor(moderator), own.id, 'reject', 'Bitte bessere Bilder');
    expect(sent.at(-1)?.[1]).toContain('Begründung: Bitte bessere Bilder');
    await expect(service.resubmit(actor(other), own.id, input, [])).rejects.toThrow('Nur eigene abgelehnte');

    const [again] = await service.resubmit(actor(creator), own.id, { ...input, name: 'Ithorianer Neu' }, files(['m']).slice(0, 1));
    expect(again).toMatchObject({ name: 'Ithorianer Neu', status: 'PENDING', rejectionReason: null });
    expect(Object.keys(again.graphics)).toHaveLength(6);
    expect((await dataSource.getRepository(CrewSpecies).findOneByOrFail({ id: own.id })).graphicsVersion).toBe(2);
    expect(sent.at(-1)?.[1]).toContain('erneut zur Freigabe eingereicht');
  });

  it('lets moderators rename only pending species, admins change values, creators add factions after acceptance', async () => {
    const [own] = await service.submit(actor(creator), { ...input, shared: '0' }, files(['m']));
    await service.moderate(actor(moderator), own.id, { name: 'Ithorianer Prime', maleRatio: '0' });
    let stored = await dataSource.getRepository(CrewSpecies).findOneByOrFail({ id: own.id });
    expect(stored).toMatchObject({ name: 'Ithorianer Prime', maleRatio: 100, factions: ['REBEL_ALLIANCE'] });

    await expect(service.updateDistribution(actor(creator), own.id, { shared: '1', factions: 'GALACTIC_EMPIRE' })).rejects.toThrow(
      'kann nicht geändert werden',
    );
    await service.decide(actor(moderator), own.id, 'accept', '');
    await expect(service.moderate(actor(moderator), own.id, { name: 'Später' })).rejects.toThrow('nur vor der Entscheidung');
    await service.moderate({ sub: moderator.id, isAdmin: true }, own.id, {
      name: 'Ithorianer', maleRatio: '60', chance: '5', shared: '0', factions: ['REBEL_ALLIANCE'],
    });
    await service.updateDistribution(actor(creator), own.id, { shared: '1', factions: 'GALACTIC_EMPIRE' });
    stored = await dataSource.getRepository(CrewSpecies).findOneByOrFail({ id: own.id });
    expect(stored).toMatchObject({ maleRatio: 60, chance: 5, shared: true, factions: ['REBEL_ALLIANCE', 'GALACTIC_EMPIRE'] });
  });

  it('requires the moderation permission on the moderation controller', () => {
    const guard = new PermissionGuard(new Reflector());
    const context = (user: object) =>
      ({
        getHandler: () => CrewSpeciesModerationController.prototype.list,
        getClass: () => CrewSpeciesModerationController,
        switchToHttp: () => ({ getRequest: () => ({ user }) }),
      }) as unknown as ExecutionContext;
    expect(() => guard.canActivate(context({ permissions: [] }))).toThrow(ForbiddenException);
    expect(guard.canActivate(context({ permissions: ['CREW_SPECIES_MODERATION'] }))).toBe(true);
    expect(guard.canActivate(context({ isAdmin: true, permissions: [] }))).toBe(true);
  });
});
