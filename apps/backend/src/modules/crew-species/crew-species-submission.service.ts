import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, In, type EntityManager } from 'typeorm';
import { Faction, type CrewSpeciesModerationDto, type CrewSpeciesStatus, type CrewSpeciesSubmissionDto } from '@swuniverse/shared';
import { User } from '../auth/user.entity';
import { Permission } from '../auth/permissions';
import { BannerImageError, normalizeBannerPng } from '../alliance/alliance-banner-image';
import { MessagingService } from '../messaging/messaging.service';
import { CrewSpecies } from '../spacecraft/entities/crew-species.entity';
import { CrewSpeciesGraphic } from '../spacecraft/entities/crew-species-graphic.entity';
import { UserCrewSpecies } from '../spacecraft/entities/user-crew-species.entity';
import { portraitGenders } from '../spacecraft/crew-species';

/** STU `CrewRaceGraphics`: 51×52 PNG, at most 10 KB. */
const GRAPHIC_LIMITS = { maxBytes: 10 * 1024, width: 51, height: 52, exact: true };
const SLOTS = [1, 2, 3, 4, 5, 6];
const MAX_OWN_SPECIES = 3;
const GENDER_LABEL = { m: 'Männer', w: 'Frauen' } as const;
/** STU `CrewRaceInput::isValidDescription`. */
const NAME = /^\p{Lu}[\p{L}'`]*(?: [\p{L}'`]+)*$/u;
const PLAYABLE = Object.values(Faction) as string[];

export interface UploadedGraphic {
  fieldname: string;
  buffer: Buffer;
}

export interface CrewSpeciesInput {
  name?: unknown;
  maleRatio?: unknown;
  chance?: unknown;
  shared?: unknown;
  factions?: unknown;
}

export interface Actor {
  sub: number;
  isAdmin?: boolean;
}

const intIn = (value: unknown, min: number, max: number): number | null => {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return Number.isInteger(number) && (number as number) >= min && (number as number) <= max ? (number as number) : null;
};

const flag = (value: unknown) => value === true || value === '1' || value === 'true';

/** Multipart sends repeated fields or a comma list; only playable factions count. */
const parseFactions = (value: unknown): Faction[] =>
  [...new Set((Array.isArray(value) ? value : String(value ?? '').split(',')).map(String))].filter((faction) =>
    PLAYABLE.includes(faction),
  ) as Faction[];

function parseName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : '';
  if ([...name].length > 255 || !NAME.test(name) || /['`]{2}/.test(name))
    throw new BadRequestException(
      'Der Name muss mit einem Großbuchstaben beginnen und darf nur Buchstaben, einzelne Leerzeichen sowie einzelne Apostrophe oder Backticks enthalten',
    );
  return name;
}

function parseMaleRatio(value: unknown): number {
  const ratio = intIn(value, 0, 100);
  if (ratio === null) throw new BadRequestException('Das Männerverhältnis muss eine Zahl zwischen 0 und 100 sein');
  return ratio;
}

function parseChance(value: unknown): number {
  const chance = intIn(value, 1, 100);
  if (chance === null) throw new BadRequestException('Die Zufallsrate muss eine Zahl zwischen 1 und 100 sein');
  return chance;
}

const statusOf = (species: CrewSpecies): CrewSpeciesStatus =>
  species.accepted ? 'ACCEPTED' : species.moderatedByUserId !== null ? 'REJECTED' : 'PENDING';

/**
 * STU crew race submission (`CrewRaceSubmission`, `UpdateCrewRaceDistribution`)
 * and moderation (`ModerateCrewRace`, `UpdateCrewRaceModeration`). Graphics are
 * stored as bytes in the database, so a submission replaces them atomically.
 */
@Injectable()
export class CrewSpeciesSubmissionService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly messaging: MessagingService,
  ) {}

  /**
   * Validates every portrait before anything is written. A gender is required
   * when the male ratio allows it; on resubmission stored images may stay.
   */
  private graphics(files: UploadedGraphic[], maleRatio: number, existing: Set<string>): Map<string, Buffer> {
    const result = new Map<string, Buffer>();
    for (const gender of ['m', 'w'] as const) {
      const required = portraitGenders(maleRatio).includes(gender);
      for (const slot of SLOTS) {
        const key = `${gender}${slot}`;
        const file = files.find((entry) => entry.fieldname === key);
        if (!file || file.buffer.length === 0) {
          if (!required || existing.has(key)) continue;
          throw new BadRequestException(`Für ${GENDER_LABEL[gender]} Grafik ${slot} wurde keine Datei hochgeladen`);
        }
        try {
          result.set(key, normalizeBannerPng(file.buffer, GRAPHIC_LIMITS).data);
        } catch (error) {
          if (!(error instanceof BannerImageError)) throw error;
          throw new BadRequestException(
            `Grafik ${slot} für ${GENDER_LABEL[gender]} muss eine PNG-Datei mit 51x52 Pixeln und höchstens 10 KB sein`,
          );
        }
      }
    }
    return result;
  }

  private async storeGraphics(tx: EntityManager, speciesId: number, graphics: Map<string, Buffer>) {
    if (!graphics.size) return;
    await tx.upsert(
      CrewSpeciesGraphic,
      [...graphics].map(([key, png]) => ({ speciesId, gender: key[0] as 'm' | 'w', slot: Number(key[1]), png })),
      ['speciesId', 'gender', 'slot'],
    );
  }

  private async lockedUser(tx: EntityManager, userId: number): Promise<User> {
    const user = await tx.findOne(User, { where: { id: userId }, lock: { mode: 'pessimistic_write' } });
    if (!user) throw new NotFoundException('Spieler nicht gefunden');
    return user;
  }

  /** STU `CrewRaceSubmission::getFactionIds`: own faction, plus chosen ones when shared. */
  private factions(own: Faction, shared: boolean, chosen: unknown): Faction[] {
    return shared ? [...new Set([own, ...parseFactions(chosen)])] : [own];
  }

  /** STU `CreateCrewRace`. */
  async submit(actor: Actor, input: CrewSpeciesInput, files: UploadedGraphic[]): Promise<CrewSpeciesSubmissionDto[]> {
    const name = parseName(input.name);
    const maleRatio = parseMaleRatio(input.maleRatio);
    const chance = parseChance(input.chance);
    const shared = flag(input.shared);
    const graphics = this.graphics(files, maleRatio, new Set());
    const species = await this.dataSource.transaction(async (tx) => {
      const user = await this.lockedUser(tx, actor.sub);
      if (!user.faction) throw new BadRequestException('Ohne Fraktion können keine Crew-Spezies eingereicht werden');
      if (!actor.isAdmin && (await tx.count(CrewSpecies, { where: { creatorUserId: user.id } })) >= MAX_OWN_SPECIES)
        throw new BadRequestException('Du kannst maximal drei eigene Crew-Spezies erstellen');
      const created = await tx.save(CrewSpecies, tx.create(CrewSpecies, {
        name, maleRatio, chance, shared, factions: this.factions(user.faction, shared, input.factions),
        standard: false, accepted: false, creatorUserId: user.id, moderatedByUserId: null, rejectionReason: null,
        graphicsVersion: 1,
      }));
      await this.storeGraphics(tx, created.id, graphics);
      return created;
    });
    await this.notifyModerators(species, false);
    return this.own(actor.sub);
  }

  /** STU `ResubmitCrewRace`: only own rejected species; missing images keep the stored ones. */
  async resubmit(actor: Actor, speciesId: number, input: CrewSpeciesInput, files: UploadedGraphic[]): Promise<CrewSpeciesSubmissionDto[]> {
    const name = parseName(input.name);
    const maleRatio = parseMaleRatio(input.maleRatio);
    const chance = parseChance(input.chance);
    const shared = flag(input.shared);
    const species = await this.dataSource.transaction(async (tx) => {
      const user = await this.lockedUser(tx, actor.sub);
      const current = await tx.findOne(CrewSpecies, { where: { id: speciesId }, lock: { mode: 'pessimistic_write' } });
      if (!current || current.creatorUserId !== user.id || statusOf(current) !== 'REJECTED' || !user.faction)
        throw new BadRequestException('Nur eigene abgelehnte Crew-Spezies können erneut eingereicht werden');
      const stored = await tx.find(CrewSpeciesGraphic, { where: { speciesId }, select: { gender: true, slot: true } });
      const graphics = this.graphics(files, maleRatio, new Set(stored.map((g) => `${g.gender}${g.slot}`)));
      Object.assign(current, {
        name, maleRatio, chance, shared, factions: this.factions(user.faction, shared, input.factions),
        accepted: false, moderatedByUserId: null, rejectionReason: null, graphicsVersion: current.graphicsVersion + 1,
      });
      await tx.save(current);
      await this.storeGraphics(tx, speciesId, graphics);
      return current;
    });
    await this.notifyModerators(species, true);
    return this.own(actor.sub);
  }

  /** STU `UpdateCrewRaceDistribution`: an accepted own species can only be released to more factions. */
  async updateDistribution(actor: Actor, speciesId: number, input: CrewSpeciesInput): Promise<CrewSpeciesSubmissionDto[]> {
    await this.dataSource.transaction(async (tx) => {
      const species = await tx.findOne(CrewSpecies, { where: { id: speciesId }, lock: { mode: 'pessimistic_write' } });
      if (!species || species.standard || !species.accepted || species.creatorUserId !== actor.sub)
        throw new BadRequestException('Diese Crew-Spezies kann nicht geändert werden');
      const shared = species.shared || flag(input.shared);
      species.shared = shared;
      species.factions = shared ? [...new Set([...species.factions, ...parseFactions(input.factions)])] : species.factions;
      await tx.save(species);
    });
    return this.own(actor.sub);
  }

  async own(userId: number): Promise<CrewSpeciesSubmissionDto[]> {
    return this.toDtos(await this.dataSource.manager.find(CrewSpecies, { where: { creatorUserId: userId }, order: { id: 'ASC' } }));
  }

  /** Public delivery of accepted portraits; unmoderated images only reach creator and moderators as data URLs. */
  async publicGraphic(speciesId: number, key: string): Promise<Buffer> {
    const match = /^([mw])([1-6])$/.exec(key);
    const species = match ? await this.dataSource.manager.findOneBy(CrewSpecies, { id: speciesId }) : null;
    const graphic = species?.accepted && match
      ? await this.dataSource.manager.findOneBy(CrewSpeciesGraphic, { speciesId, gender: match[1] as 'm' | 'w', slot: Number(match[2]) })
      : null;
    if (!graphic) throw new NotFoundException('Grafik nicht gefunden');
    return graphic.png;
  }

  /** STU `ShowCrewRaceModeration`. */
  async moderation(): Promise<CrewSpeciesModerationDto> {
    const all = await this.toDtos(
      await this.dataSource.manager.find(CrewSpecies, { where: { standard: false }, order: { id: 'ASC' } }),
    );
    return {
      pending: all.filter((s) => s.status === 'PENDING'),
      accepted: all.filter((s) => s.status === 'ACCEPTED'),
      rejected: all.filter((s) => s.status === 'REJECTED'),
    };
  }

  /** STU `ModerateCrewRace`: decide a pending species once; acceptance selects it for its creator. */
  async decide(actor: Actor, speciesId: number, decision: unknown, reasonInput: unknown): Promise<CrewSpeciesModerationDto> {
    if (decision !== 'accept' && decision !== 'reject') throw new BadRequestException('Die Crew-Spezies kann nicht moderiert werden');
    const reason = typeof reasonInput === 'string' ? reasonInput.trim() : '';
    if ([...reason].length > 2000) throw new BadRequestException('Der Ablehnungsgrund darf höchstens 2000 Zeichen enthalten');
    const accepted = decision === 'accept';
    const species = await this.dataSource.transaction(async (tx) => {
      const current = await tx.findOne(CrewSpecies, { where: { id: speciesId }, lock: { mode: 'pessimistic_write' } });
      if (!current || current.standard || statusOf(current) !== 'PENDING')
        throw new BadRequestException('Die Crew-Spezies kann nicht moderiert werden');
      Object.assign(current, { accepted, moderatedByUserId: actor.sub, rejectionReason: accepted || !reason ? null : reason });
      await tx.save(current);
      if (accepted && current.creatorUserId !== null)
        await tx.createQueryBuilder().insert().into(UserCrewSpecies)
          .values({ userId: current.creatorUserId, speciesId, chance: current.chance }).orIgnore().execute();
      return current;
    });
    if (species.creatorUserId !== null && (await this.dataSource.manager.existsBy(User, { id: species.creatorUserId })))
      await this.messaging.sendSystem(
        species.creatorUserId,
        accepted
          ? `Deine Crew-Spezies ${species.name} wurde akzeptiert`
          : `Deine Crew-Spezies ${species.name} wurde abgelehnt` +
              (reason ? `\n\nBegründung: ${reason}` : '') +
              '\n\nDu kannst sie unter Einstellungen > Crew-Spezies überarbeiten und erneut einreichen',
      );
    return this.moderation();
  }

  /** STU `UpdateCrewRaceModeration`: moderators rename before the decision, admins also change the values. */
  async moderate(actor: Actor, speciesId: number, input: CrewSpeciesInput): Promise<CrewSpeciesModerationDto> {
    const name = parseName(input.name);
    await this.dataSource.transaction(async (tx) => {
      const species = await tx.findOne(CrewSpecies, { where: { id: speciesId }, lock: { mode: 'pessimistic_write' } });
      if (!species || species.standard) throw new BadRequestException('Die Crew-Spezies kann nicht geändert werden');
      if (!actor.isAdmin && statusOf(species) !== 'PENDING')
        throw new BadRequestException('Diese Crew-Spezies kann nur vor der Entscheidung geändert werden');
      species.name = name;
      if (actor.isAdmin) {
        const factions = parseFactions(input.factions);
        if (!factions.length) throw new BadRequestException('Es muss mindestens eine spielbare Fraktion gewählt werden');
        Object.assign(species, {
          maleRatio: parseMaleRatio(input.maleRatio), chance: parseChance(input.chance), shared: flag(input.shared), factions,
        });
      }
      await tx.save(species);
    });
    return this.moderation();
  }

  /** STU `CrewRaceSubmissionNotifier`: every moderator (and admin) gets a system message. */
  private async notifyModerators(species: CrewSpecies, resubmitted: boolean): Promise<void> {
    const moderators = await this.dataSource.manager
      .createQueryBuilder(User, 'user')
      .select('user.id')
      .where('user.isAdmin = true OR user.permissions LIKE :permission', {
        permission: `%"${Permission.CREW_SPECIES_MODERATION}"%`,
      })
      .getMany();
    const body = resubmitted
      ? `Die Crew-Spezies ${species.name} wurde von Spieler ${species.creatorUserId} überarbeitet und erneut zur Freigabe eingereicht`
      : `Die Crew-Spezies ${species.name} wurde von Spieler ${species.creatorUserId} zur Freigabe eingereicht`;
    for (const moderator of moderators) await this.messaging.sendSystem(moderator.id, body);
  }

  private async toDtos(species: CrewSpecies[]): Promise<CrewSpeciesSubmissionDto[]> {
    if (!species.length) return [];
    const manager = this.dataSource.manager;
    const creatorIds = [...new Set(species.map((s) => s.creatorUserId).filter((id): id is number => id !== null))];
    const [creators, graphics] = await Promise.all([
      creatorIds.length ? manager.find(User, { where: { id: In(creatorIds) }, select: { id: true, username: true } }) : [],
      manager.find(CrewSpeciesGraphic, { where: { speciesId: In(species.map((s) => s.id)) } }),
    ]);
    return species.map((s) => ({
      id: s.id,
      name: s.name,
      creatorId: s.creatorUserId,
      creatorName: creators.find((creator) => creator.id === s.creatorUserId)?.username ?? null,
      maleRatio: s.maleRatio,
      chance: s.chance,
      shared: s.shared,
      factions: s.factions,
      status: statusOf(s),
      rejectionReason: s.rejectionReason,
      graphics: Object.fromEntries(
        graphics
          .filter((g) => g.speciesId === s.id)
          .map((g) => [`${g.gender}${g.slot}`, `data:image/png;base64,${g.png.toString('base64')}`]),
      ),
    }));
  }
}
