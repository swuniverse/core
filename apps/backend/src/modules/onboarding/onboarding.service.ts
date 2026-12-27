import {
  Injectable,
  BadRequestException,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ShipGiftService } from '../ship-gift/ship-gift.service';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import {
  Faction,
  STU_STARTER_PLANET_CLASS_IDS,
  isStarterPlanetClass,
} from '@swuniverse/shared';
import {
  OnboardingSelection,
  OnboardingSelectionStatus,
} from './entities/onboarding-selection.entity';
import { TestpilotAwardService } from '../awards/testpilot-award.service';
import { FactionService, lockJoinableFaction } from '../faction/faction.service';
import { Layer } from '../starmap/entities/layer.entity';
import { StarSystem } from '../starmap/entities/star-system.entity';
import {
  CelestialObject,
  CelestialObjectType,
} from '../starmap/entities/celestial-object.entity';
import {
  GalaxyField,
  FactionZone,
} from '../starmap/entities/galaxy-field.entity';
import { ColonySeedService } from '../colony/colony-seed.service';
import { User } from '../auth/user.entity';
import { Research, ResearchStatus } from '../research/entities/research.entity';
import { sectorToFieldRange } from './onboarding-sector.util';
import {
  getSwuStarterCandidateClassIds,
  getSwuStarterZones,
  type SwuStarterZone,
} from './onboarding-swu-starter.util';
import {
  findArchetypeBySwuClassId,
} from '../starmap/generator/swu-archetype-registry';
import {
  resolveSwuInstance,
  type SwuZoneSlot,
} from '../starmap/generator/swu-planet-archetypes.generator';
import { firstStepTechs } from '../tutorial/first-steps';
import { TutorialService } from '../tutorial/tutorial.service';
import { MessagingService } from '../messaging/messaging.service';
import { LayerKnowledgeService } from '../starmap/layer-knowledge.service';
import { CelestialClassDiscoveryService } from '../starmap/celestial-class-discovery.service';

const INVALID_STARTER_PLANET_MESSAGE =
  'Only colonizable planets with biome C or E can be claimed as homeworld (STU M, L or O class only if no SWU starter planet is free)';

interface FreeSwuStarterRow {
  id: number;
  name: string | null;
  classId: number;
  objectType: CelestialObjectType;
  layerId: number;
  cx: number;
  cy: number;
  taken: boolean;
}

@Injectable()
export class OnboardingService {
  private readonly logger = new Logger(OnboardingService.name);

  constructor(
    @InjectRepository(OnboardingSelection)
    private readonly onboardingRepo: Repository<OnboardingSelection>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Layer)
    private readonly layerRepo: Repository<Layer>,
    @InjectRepository(StarSystem)
    private readonly starSystemRepo: Repository<StarSystem>,
    @InjectRepository(CelestialObject)
    private readonly objectRepo: Repository<CelestialObject>,
    @InjectRepository(GalaxyField)
    private readonly galaxyFieldRepo: Repository<GalaxyField>,
    @InjectRepository(Research)
    private readonly researchRepo: Repository<Research>,
    private readonly factionService: FactionService,
    private readonly colonySeedService: ColonySeedService,
    private readonly tutorialService: TutorialService,
    private readonly messagingService: MessagingService,
    private readonly layerKnowledgeService: LayerKnowledgeService,
    @Optional()
    private readonly celestialClassDiscovery?: CelestialClassDiscoveryService,
    @Optional() private readonly shipGiftService?: ShipGiftService,
    @Optional() private readonly testpilotAward?: TestpilotAwardService,
  ) {}

  async getOrCreateSelection(userId: number): Promise<OnboardingSelection> {
    const existing = await this.onboardingRepo.findOne({ where: { userId } });
    if (existing) {
      return existing;
    }
    // The onboarding page loads several endpoints at once on the first visit;
    // a plain insert lets the second request fail on the unique userId.
    await this.onboardingRepo
      .createQueryBuilder()
      .insert()
      .values({ userId })
      .orIgnore()
      .execute();
    return this.onboardingRepo.findOneOrFail({ where: { userId } });
  }

  async selectFaction(
    userId: number,
    factionKey: Faction,
  ): Promise<OnboardingSelection> {
    const user = await this.userRepo.findOneBy({ id: userId });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (user.factionId) {
      throw new BadRequestException('Faction is already selected');
    }

    const faction = await this.userRepo.manager.transaction(async (manager) => {
      const joinable = await lockJoinableFaction(manager, { key: factionKey });
      // Conditional update: a parallel request must not switch an already chosen faction.
      const { affected } = await manager.update(
        User,
        { id: userId, factionId: IsNull() },
        { faction: joinable.key as Faction, factionId: joinable.id },
      );
      if (!affected) throw new BadRequestException('Faction is already selected');
      return joinable;
    });

    const selection = await this.getOrCreateSelection(userId);
    selection.factionId = faction.id;
    return this.onboardingRepo.save(selection);
  }

  async listSectors(userId: number) {
    const selection = await this.getOrCreateSelection(userId);
    const layers = await this.layerRepo.find({ order: { id: 'ASC' } });
    const factionId = await this.getEffectiveFactionId(userId, selection);
    const allowedZones = this.getStarterFactionZones(factionId);
    // SWU first: STU-Starterklassen nur, wenn kein freier SWU-Starterplanet existiert.
    const swuCandidates = allowedZones.length
      ? await this.loadSwuStarterCandidates(allowedZones)
      : [];
    const useSwu = swuCandidates.some((row) => !row.taken);
    const starterClassIds = useSwu
      ? getSwuStarterCandidateClassIds()
      : STU_STARTER_PLANET_CLASS_IDS;

    return Promise.all(
      layers.map(async (layer) => {
        const sectorSize = layer.sectorSize;
        const sectorColumns = Math.ceil(layer.width / sectorSize);
        const sectorRows = Math.ceil(layer.height / sectorSize);
        const rows = allowedZones.length
          ? ((await this.galaxyFieldRepo.query(
              `SELECT
                 FLOOR((gf.cx - 1) / $2)::int AS "sectorX",
                 FLOOR((gf.cy - 1) / $2)::int AS "sectorY",
                 COUNT(DISTINCT s.id)::int AS "playableSystemCount",
                 COUNT(DISTINCT co.id)::int AS "totalStarterPlanets",
                 COUNT(DISTINCT CASE WHEN c.id IS NULL THEN co.id END)::int AS "availableStarterPlanets",
                 MIN(gf."factionZone") AS "dominantFactionZone"
               FROM "galaxy_fields" gf
               JOIN "star_systems" s
                 ON s.id = gf."starSystemId"
                AND s."landmarkKey" IS NULL
               LEFT JOIN "celestial_objects" co
                 ON co."systemId" = s.id
                AND co."objectType" = $3
                AND co."isColonizable" = true
                AND co."classId" = ANY($4::int[])
               LEFT JOIN "colonies" c
                 ON c."celestialObjectId" = co.id
               WHERE gf."layerId" = $1
                 AND gf."factionZone" = ANY($5::text[])
               GROUP BY FLOOR((gf.cx - 1) / $2), FLOOR((gf.cy - 1) / $2)`,
              [
                layer.id,
                sectorSize,
                CelestialObjectType.PLANET,
                starterClassIds,
                allowedZones,
              ],
            )) as Array<{
              sectorX: number;
              sectorY: number;
              playableSystemCount: number;
              totalStarterPlanets: number;
              availableStarterPlanets: number;
              dominantFactionZone: FactionZone | null;
            }>)
          : [];

        const statsBySector = new Map(
          rows.map((row) => [`${row.sectorX}:${row.sectorY}`, row]),
        );
        if (useSwu) {
          // Exakte Zaehlung (Rotation/Zonen-Biom) statt SQL-Vorfilter.
          for (const row of rows) {
            row.totalStarterPlanets = 0;
            row.availableStarterPlanets = 0;
          }
          for (const candidate of swuCandidates) {
            if (candidate.layerId !== layer.id) continue;
            const key = `${Math.floor((candidate.cx - 1) / sectorSize)}:${Math.floor((candidate.cy - 1) / sectorSize)}`;
            const row = statsBySector.get(key);
            if (!row) continue;
            row.totalStarterPlanets += 1;
            if (!candidate.taken) row.availableStarterPlanets += 1;
          }
        }

        return {
          layerId: layer.id,
          layerName: layer.name,
          sectorSize,
          sectorColumns,
          sectorRows,
          suggestedFactionId: selection.factionId,
          sectors: Array.from(
            { length: sectorColumns * sectorRows },
            (_, index) => {
              const sectorX = index % sectorColumns;
              const sectorY = Math.floor(index / sectorColumns);
              const stats = statsBySector.get(`${sectorX}:${sectorY}`);
              return {
                layerId: layer.id,
                sectorX,
                sectorY,
                minX: sectorX * sectorSize + 1,
                minY: sectorY * sectorSize + 1,
                maxX: Math.min((sectorX + 1) * sectorSize, layer.width),
                maxY: Math.min((sectorY + 1) * sectorSize, layer.height),
                fieldCount:
                  (Math.min((sectorX + 1) * sectorSize, layer.width) -
                    (sectorX * sectorSize + 1) +
                    1) *
                  (Math.min((sectorY + 1) * sectorSize, layer.height) -
                    (sectorY * sectorSize + 1) +
                    1),
                systemCount: Number(stats?.playableSystemCount ?? 0),
                playableSystemCount: Number(stats?.playableSystemCount ?? 0),
                totalStarterPlanets: Number(stats?.totalStarterPlanets ?? 0),
                availableStarterPlanets: Number(
                  stats?.availableStarterPlanets ?? 0,
                ),
                dominantFactionZone: stats?.dominantFactionZone ?? null,
              };
            },
          ),
        };
      }),
    );
  }

  async listSystems(
    userId: number,
    layerId: number,
    sectorX: number,
    sectorY: number,
  ) {
    const selection = await this.getOrCreateSelection(userId);
    const layer = await this.layerRepo.findOneBy({ id: layerId });
    if (!layer) {
      throw new NotFoundException('Layer not found');
    }

    const sectorSize = layer.sectorSize;
    const { minX, maxX, minY, maxY } = sectorToFieldRange(
      sectorX,
      sectorY,
      sectorSize,
    );

    const factionId = await this.getEffectiveFactionId(userId, selection);
    const allowedZones = this.getStarterFactionZones(factionId);
    if (allowedZones.length === 0) return [];

    let systemIds: number[] | null = null;
    if (allowedZones.length > 0) {
      const zoneFields = await this.galaxyFieldRepo
        .createQueryBuilder('gf')
        .select('DISTINCT gf.starSystemId', 'starSystemId')
        .where('gf.layerId = :layerId', { layerId })
        .andWhere('gf.cx BETWEEN :minX AND :maxX', { minX, maxX })
        .andWhere('gf.cy BETWEEN :minY AND :maxY', { minY, maxY })
        .andWhere('gf.starSystemId IS NOT NULL')
        .andWhere('gf.factionZone IN (:...zones)', { zones: allowedZones })
        .getRawMany<{ starSystemId: number }>();
      systemIds = zoneFields.map((f) => f.starSystemId);
    }

    const query = this.starSystemRepo
      .createQueryBuilder('system')
      .where('system.layerId = :layerId', { layerId })
      .andWhere('system.cx BETWEEN :minX AND :maxX', { minX, maxX })
      .andWhere('system.cy BETWEEN :minY AND :maxY', { minY, maxY })
      .andWhere('system.landmarkKey IS NULL');

    if (systemIds !== null) {
      if (systemIds.length === 0) {
        return [];
      }
      query.andWhere('system.id IN (:...systemIds)', { systemIds });
    }

    const systems = await query.orderBy('system.name', 'ASC').getMany();

    selection.selectedLayerId = layerId;
    selection.selectedSectorX = sectorX;
    selection.selectedSectorY = sectorY;
    await this.onboardingRepo.save(selection);

    return systems;
  }

  async listPlanets(userId: number, systemId: number) {
    const selection = await this.getOrCreateSelection(userId);
    const system = await this.starSystemRepo.findOneBy({ id: systemId });
    if (!system || system.landmarkKey) {
      throw new NotFoundException('System not found');
    }
    const factionId = await this.getEffectiveFactionId(userId, selection);
    await this.assertSystemInStarterFaction(system, factionId);

    const useSwu = await this.hasFreeSwuStarterPlanet(factionId);
    let objects: Array<CelestialObject & { starterZones?: SwuStarterZone[] }>;
    if (useSwu) {
      const candidates = await this.objectRepo.find({
        where: {
          systemId,
          objectType: CelestialObjectType.PLANET,
          isColonizable: true,
          classId: In(getSwuStarterCandidateClassIds()),
        },
        order: { posX: 'ASC', posY: 'ASC' },
      });
      const takenIds = new Set(
        (
          candidates.length
            ? ((await this.objectRepo
                .createQueryBuilder('object')
                .innerJoin(
                  'colonies',
                  'colony',
                  'colony.celestialObjectId = object.id',
                )
                .select('object.id', 'id')
                .where('object.id IN (:...ids)', {
                  ids: candidates.map((c) => c.id),
                })
                .getRawMany()) as Array<{ id: number }>)
            : []
        ).map((row) => Number(row.id)),
      );
      objects = candidates.flatMap((object) => {
        const starterZones = getSwuStarterZones(object);
        return starterZones.length > 0 && !takenIds.has(object.id)
          ? [Object.assign(object, { starterZones })]
          : [];
      });
    } else {
      objects = await this.objectRepo
        .createQueryBuilder('object')
        .leftJoin(
          'colonies',
          'colony',
          'colony.celestialObjectId = object.id',
        )
        .where('object.systemId = :systemId', { systemId })
        .andWhere('object.objectType = :objectType', {
          objectType: CelestialObjectType.PLANET,
        })
        .andWhere('object.isColonizable = true')
        .andWhere('object.classId IN (:...classIds)', {
          classIds: STU_STARTER_PLANET_CLASS_IDS,
        })
        .andWhere('colony.id IS NULL')
        .orderBy('object.posX', 'ASC')
        .addOrderBy('object.posY', 'ASC')
        .getMany();
    }

    selection.selectedSystemId = systemId;
    await this.onboardingRepo.save(selection);

    return objects;
  }

  async claimHomeworld(
    userId: number,
    celestialObjectId: number,
    zoneSlot?: number,
  ) {
    const selection = await this.getOrCreateSelection(userId);
    const user = await this.userRepo.findOneBy({ id: userId });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    const factionId = selection.factionId ?? user.factionId;
    if (!factionId) {
      throw new BadRequestException('Faction must be selected first');
    }
    if (!selection.factionId) {
      selection.factionId = factionId;
    }

    const object = await this.objectRepo.findOneBy({ id: celestialObjectId });
    if (!object) {
      throw new NotFoundException('Celestial object not found');
    }
    const system = await this.starSystemRepo.findOneBy({ id: object.systemId });
    if (!system || system.landmarkKey) {
      throw new BadRequestException(INVALID_STARTER_PLANET_MESSAGE);
    }
    await this.assertSystemInStarterFaction(system, factionId);
    const swuZones = getSwuStarterZones(object);
    let chosenZone: SwuStarterZone | null = null;
    if (object.objectType === CelestialObjectType.PLANET && object.isColonizable && swuZones.length > 0) {
      chosenZone =
        zoneSlot != null
          ? (swuZones.find((zone) => zone.zoneSlot === zoneSlot) ?? null)
          : (swuZones.find((zone) => zone.letter === 'C') ?? swuZones[0]);
      if (!chosenZone) {
        throw new BadRequestException(
          'Selected zone is not a valid starter zone (biome C or E only)',
        );
      }
    } else if (
      !this.isAllowedStuStarterPlanet(object) ||
      (await this.hasFreeSwuStarterPlanet(factionId))
    ) {
      // STU nur als Fallback, solange kein freier SWU-Starterplanet existiert.
      throw new BadRequestException(INVALID_STARTER_PLANET_MESSAGE);
    }

    if (user.onboardingCompleted || user.starterColonyId) {
      throw new BadRequestException('Onboarding already completed');
    }
    if (
      selection.status === OnboardingSelectionStatus.COMPLETED ||
      selection.completedAt !== null
    ) {
      throw new BadRequestException('Homeworld already claimed');
    }

    const existingClaim = await this.objectRepo
      .createQueryBuilder('object')
      .innerJoin('colonies', 'colony', 'colony.celestialObjectId = object.id')
      .where('object.id = :celestialObjectId', { celestialObjectId })
      .getOne();
    if (existingClaim) {
      throw new BadRequestException('Celestial object already claimed');
    }

    selection.selectedCelestialObjectId = celestialObjectId;
    selection.status = OnboardingSelectionStatus.COMPLETED;
    selection.completedAt = new Date();
    await this.onboardingRepo.save(selection);

    const faction = await this.factionService.findById(factionId);
    if (!faction) {
      throw new NotFoundException('Faction not found');
    }
    if (!faction.startBuildingId) {
      throw new BadRequestException('Faction has no starter building configured');
    }
    const swuArchetype =
      chosenZone && object.classId != null
        ? findArchetypeBySwuClassId(object.classId)
        : null;
    const colony =
      chosenZone && swuArchetype
        ? await this.colonySeedService.createStarterSwuColony({
            userId: user.id,
            username: user.username,
            celestialObjectId,
            startBuildingId: faction.startBuildingId,
            archetype: swuArchetype,
            rotation: resolveSwuInstance(object).rotation,
            bodyFeature: resolveSwuInstance(object).bodyFeature,
            zoneSlot: chosenZone.zoneSlot as SwuZoneSlot,
          })
        : await this.colonySeedService.createStarterColony(
            user.id,
            user.username,
            celestialObjectId,
            faction.startBuildingId,
          );
    user.onboardingCompleted = true;
    user.starterColonyId = colony.id;
    user.factionId = factionId;
    await this.userRepo.save(user);
    await this.layerKnowledgeService.markKnown(user.id, system.layerId);
    // STU `FirstColony`: database entry of the colony class with prestige, once.
    await this.celestialClassDiscovery?.discover({
      userId: user.id,
      object,
      spacecraftId: null,
      source: 'FIRST_COLONY',
    });
    await this.grantFirstColonyGift(user.id);
    await this.ensureBaseResearchCompleted(user.id, factionId);
    await this.tutorialService.activateForNewPlayer(user.id);
    try {
      await this.testpilotAward?.grantIfEligible(user.id);
    } catch (error) {
      // The onboarding is done either way; the maintenance grants the award later.
      this.logger.warn(`Testpilot award failed: ${String(error)}`);
    }
    await this.deliverWelcomeMessage(user.id, faction.key as Faction);

    return {
      success: true,
      celestialObjectId,
      selectionId: selection.id,
      starterColonyId: colony.id,
      nextObjective: {
        key: 'RESEARCH_FOOD',
        label: 'Nahrung erforschen',
        href: `/research?focus=${firstStepTechs(faction.startResearchTechId).food}`,
      },
    };
  }

  /** Story gift: the first colony brings a Sheathipede into its orbit. */
  private async grantFirstColonyGift(userId: number): Promise<void> {
    try {
      await this.shipGiftService?.onFirstColony(userId);
    } catch (error) {
      this.logger.error(
        `First colony gift failed for user ${userId}: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  private async deliverWelcomeMessage(
    userId: number,
    factionKey: Faction,
  ): Promise<void> {
    try {
      await this.sendWelcomeMessage(userId, factionKey);
    } catch (error) {
      this.logger.error(
        `Failed to send welcome message to user ${userId}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  private async sendWelcomeMessage(
    userId: number,
    factionKey: Faction,
  ): Promise<void> {
    const commandName =
      factionKey === Faction.GALACTIC_EMPIRE
        ? 'Imperiales Oberkommando'
        : 'Oberkommando der Rebellenallianz';
    const body = `Willkommen in der Galaxis!

Deine Heimatwelt wurde erfolgreich als Kolonie registriert. Sichere zunächst Energie, Bevölkerung und Rohstoffe und baue Deine Infrastruktur schrittweise aus.

Nutze die Forschung, um neue Gebäude, Schiffe und Systeme freizuschalten. Im HoloNet findest Du Neuigkeiten und Diskussionen, während die Datenbank Dein Wissen über Waren, Systeme und bekannte Einrichtungen bündelt.

Wenn Du gemeinsam mit anderen Siedlern handeln und planen möchtest, kannst Du einer Allianz beitreten oder selbst eine gründen.

Viel Erfolg bei Deinen ersten Schritten.

[i]– ${commandName}[/i]`;

    await this.messagingService.sendSystem(
      userId,
      body,
      `welcome:${userId}`,
    );
  }

  private async ensureBaseResearchCompleted(
    userId: number,
    factionId: number,
  ): Promise<void> {
    const faction = await this.factionService.findById(factionId);
    if (!faction?.startResearchTechId) {
      return;
    }
    const baseResearchId = faction.startResearchTechId;
    const existing = await this.researchRepo.findOne({
      where: { userId, techId: baseResearchId },
    });
    if (existing) {
      existing.status = ResearchStatus.COMPLETED;
      existing.progress = 0;
      existing.remainingPoints = 0;
      existing.spentPoints = 0;
      existing.blockedReason = null;
      await this.researchRepo.save(existing);
      return;
    }

    await this.researchRepo.save(
      this.researchRepo.create({
        userId,
        techId: baseResearchId,
        status: ResearchStatus.COMPLETED,
        progress: 0,
        remainingPoints: 0,
        spentPoints: 0,
        sourceCommodityId: 800000248,
        blockedReason: null,
      }),
    );
  }

  private isAllowedStuStarterPlanet(object: CelestialObject): boolean {
    return (
      object.objectType === CelestialObjectType.PLANET &&
      object.isColonizable &&
      isStarterPlanetClass(object.classId)
    );
  }

  /** Alle SWU-Planeten der Fraktionszonen mit gueltiger Starter-Zone (Biom C/E). */
  private async loadSwuStarterCandidates(
    allowedZones: FactionZone[],
  ): Promise<Array<FreeSwuStarterRow>> {
    const rows = (await this.galaxyFieldRepo.query(
      `SELECT DISTINCT
         co.id AS id,
         co.name AS name,
         co."classId" AS "classId",
         co."objectType" AS "objectType",
         gf."layerId" AS "layerId",
         gf.cx AS cx,
         gf.cy AS cy,
         (c.id IS NOT NULL) AS taken
       FROM "galaxy_fields" gf
       JOIN "star_systems" s
         ON s.id = gf."starSystemId"
        AND s."landmarkKey" IS NULL
       JOIN "celestial_objects" co
         ON co."systemId" = s.id
        AND co."objectType" = $1
        AND co."isColonizable" = true
        AND co."classId" = ANY($2::int[])
       LEFT JOIN "colonies" c
         ON c."celestialObjectId" = co.id
       WHERE gf."factionZone" = ANY($3::text[])`,
      [
        CelestialObjectType.PLANET,
        getSwuStarterCandidateClassIds(),
        allowedZones,
      ],
    )) as FreeSwuStarterRow[];
    return rows.filter(
      (row) => getSwuStarterZones({ ...row, objectType: row.objectType }).length > 0,
    );
  }

  private async hasFreeSwuStarterPlanet(
    factionId: number | null,
  ): Promise<boolean> {
    const zones = this.getStarterFactionZones(factionId);
    if (zones.length === 0) return false;
    const candidates = await this.loadSwuStarterCandidates(zones);
    return candidates.some((row) => !row.taken);
  }

  private async getEffectiveFactionId(
    userId: number,
    selection: OnboardingSelection,
  ): Promise<number | null> {
    if (selection.factionId) return selection.factionId;
    const user = await this.userRepo.findOneBy({ id: userId });
    return user?.factionId ?? null;
  }

  private getStarterFactionZones(factionId: number | null): FactionZone[] {
    if (!factionId) return [];
    // factionId 1 = Rebel, factionId 2 = Empire (based on faction seeding)
    if (factionId === 1) return [FactionZone.REBEL];
    if (factionId === 2) return [FactionZone.EMPIRE];
    return [];
  }

  private async assertSystemInStarterFaction(
    system: StarSystem,
    factionId: number | null,
  ): Promise<void> {
    const allowedZones = this.getStarterFactionZones(factionId);
    if (allowedZones.length === 0) {
      throw new BadRequestException('Faction must be selected first');
    }
    const field = await this.galaxyFieldRepo.findOne({
      where: { starSystemId: system.id },
    });
    if (!field || !allowedZones.includes(field.factionZone)) {
      throw new BadRequestException(
        'Selected system is not in your faction starter zone',
      );
    }
  }
}
