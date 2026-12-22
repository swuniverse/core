import { createHash } from 'node:crypto';
import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Research, ResearchStatus } from './entities/research.entity';
import { User } from '../auth/user.entity';
import { ShipGiftService } from '../ship-gift/ship-gift.service';
import { GameDataService, TechDef } from '../game-data/game-data.service';
import {
  applyResearchBoostCost,
  Faction,
  getProductionBoostState,
  type ProductionBoostState,
  MessageTargetKind,
  WsEventType,
} from '@swuniverse/shared';
import { MessagingService } from '../messaging/messaging.service';
import { MessageFolder } from '../messaging/message-folder';
import { GameGateway } from '../websocket/game.gateway';
import { FactionService } from '../faction/faction.service';
import { AwardService } from '../awards/award.service';
import { AWARD_CATALOG } from '../awards/award.catalog';

export type ResearchShipRewardGranter = (
  userId: number,
  techId: number,
) => Promise<
  { outcome: 'granted'; shipId: number; shipClassName: string } | { outcome: string }
>;

const MAX_QUEUE_SIZE = 10;
/** Research that blocks an exclusive alternative: finished, running or waiting in the queue. */
const ACTIVE_OR_DONE: ResearchStatus[] = [
  ResearchStatus.COMPLETED,
  ResearchStatus.IN_PROGRESS,
  ResearchStatus.QUEUED,
];

function isTechForFaction(tech: TechDef, faction: Faction | null): boolean {
  return !faction || tech.faction === 'SHARED' || tech.faction === faction;
}

@Injectable()
export class ResearchService {
  private readonly logger = new Logger(ResearchService.name);
  private shipRewardGranter: ResearchShipRewardGranter | null = null;

  constructor(
    @InjectRepository(Research)
    private readonly researchRepo: Repository<Research>,
    private readonly gameData: GameDataService,
    private readonly messagingService: MessagingService,
    private readonly gameGateway: GameGateway,
    private readonly factionService?: FactionService,
    private readonly awardService?: AwardService,
    private readonly shipGiftService?: ShipGiftService,
    @Optional() @InjectRepository(User)
    private readonly users?: Repository<User>,
  ) {}

  /** Registered by the spacecraft module; avoids a module import cycle. */
  registerShipRewardGranter(granter: ResearchShipRewardGranter): void {
    this.shipRewardGranter = granter;
  }

  getTechTree(): TechDef[] {
    return this.gameData.getTechTree();
  }

  private getTechForFaction(
    techId: number,
    faction?: Faction | null,
  ): TechDef | undefined {
    if (!faction) return this.gameData.getTech(techId);
    return this.gameData
      .getTechTree()
      .find((tech) => tech.id === techId && isTechForFaction(tech, faction));
  }

  /**
   * First technology in `taken` that excludes `tech` or that `tech` excludes. Both directions count,
   * because the catalog does not always list an exclusion on both sides.
   */
  private findExclusionConflict(
    tech: TechDef,
    taken: Iterable<number>,
    faction?: Faction | null,
  ): number | null {
    const excludes = (source: TechDef, targetId: number) =>
      source.dependencies.some(
        (dep) => dep.type === 'EXCLUDE' && dep.techIds.includes(targetId),
      );
    for (const id of taken) {
      if (id === tech.id) continue;
      const other = this.getTechForFaction(id, faction ?? null);
      if (excludes(tech, id) || (other && excludes(other, tech.id))) return id;
    }
    return null;
  }

  async getUserResearch(userId: number): Promise<Research[]> {
    return this.researchRepo.find({
      where: { userId },
      order: { techId: 'ASC' },
    });
  }

  getResearchState(userId: number, faction?: Faction | null) {
    return this.buildResearchState(userId, faction, false);
  }

  getResearchTreeState(userId: number, faction?: Faction | null) {
    return this.buildResearchState(userId, faction, true);
  }

  private async buildResearchState(
    userId: number,
    faction: Faction | null | undefined,
    includeExcluded: boolean,
  ) {
    const techTree = this.gameData.getTechTree();
    const userResearch = await this.getUserResearch(userId);
    const boost = await this.loadProductionBoost(userId);
    const completed = new Set(
      userResearch
        .filter((r) => r.status === ResearchStatus.COMPLETED)
        .map((r) => r.techId),
    );
    const exclusionSources = new Set(
      userResearch
        .filter((r) =>
          [
            ResearchStatus.IN_PROGRESS,
            ResearchStatus.QUEUED,
            ResearchStatus.COMPLETED,
          ].includes(r.status),
        )
        .map((r) => r.techId),
    );
    const requiredAwardKeys = [
      ...new Set(
        techTree
          .map((tech) => tech.neededAwardKey)
          .filter((key): key is string => key !== undefined),
      ),
    ];
    const ownedAwardKeys = new Set<string>();
    for (const awardKey of requiredAwardKeys) {
      if (await this.awardService?.hasAward(userId, awardKey)) {
        ownedAwardKeys.add(awardKey);
      }
    }
    const excludedByStartedResearch = new Set<number>();
    for (const sourceTechId of exclusionSources) {
      const sourceTech = this.getTechForFaction(sourceTechId, faction ?? null);
      if (!sourceTech) continue;
      for (const dep of sourceTech.dependencies) {
        if (dep.type !== 'EXCLUDE') continue;
        for (const techId of dep.techIds) {
          excludedByStartedResearch.add(techId);
        }
      }
    }
    for (const tech of techTree) {
      if (this.findExclusionConflict(tech, exclusionSources, faction)) {
        excludedByStartedResearch.add(tech.id);
      }
    }
    const visibleTechs = new Map<number, TechDef>();
    for (const tech of techTree) {
      if (tech.hidden || tech.excludeFromNormalProgression) continue;
      if (tech.neededAwardKey && !ownedAwardKeys.has(tech.neededAwardKey))
        continue;
      if (excludedByStartedResearch.has(tech.id) && !includeExcluded) continue;
      if (!isTechForFaction(tech, faction ?? null)) continue;
      if (
        this.gameData.isResearchRoot(tech.id, faction) &&
        !userResearch.some(
          (research) =>
            research.techId === tech.id &&
            research.status === ResearchStatus.COMPLETED,
        )
      ) {
        continue;
      }
      if (!visibleTechs.has(tech.id)) {
        visibleTechs.set(tech.id, tech);
      }
    }
    return [...visibleTechs.values()].map((tech) => {
      const existing = userResearch.find((r) => r.techId === tech.id);
      let status: ResearchStatus | 'EXCLUDED';

      if (includeExcluded && excludedByStartedResearch.has(tech.id)) {
        status = 'EXCLUDED';
      } else if (existing) {
        status = existing.status;
      } else if (this.areDependenciesMet(tech, completed)) {
        status = ResearchStatus.AVAILABLE;
      } else {
        status = ResearchStatus.LOCKED;
      }

      const baseEffort = this.getPointsRequired(tech);
      const spentPoints = existing?.spentPoints ?? existing?.progress ?? 0;
      // Gestartete Forschungen behalten den beim Start festgelegten Aufwand.
      // Abgeschlossene zeigen den Basisaufwand.
      const effort =
        existing?.status === ResearchStatus.COMPLETED
          ? baseEffort
          : existing?.remainingPoints != null
            ? spentPoints + existing.remainingPoints
            : this.getPointsRequiredForUser(tech, boost);
      const remainingPoints =
        existing?.remainingPoints ?? Math.max(0, effort - spentPoints);
      return {
        ...this.describeTech(tech),
        status,
        effort,
        baseEffort,
        progress: spentPoints,
        spentPoints,
        remainingPoints,
        pointsRequired: effort,
        blockedReason: existing?.blockedReason ?? null,
        finishesAt: existing?.finishesAt || null,
        completedAt: existing?.completedAt || null,
      };
    });
  }

  /** Full tree of a faction without any player state (admin view). */
  getFactionResearchTree(faction: Faction) {
    return this.gameData
      .getTechTree()
      .filter(
        (tech) =>
          !tech.hidden &&
          !tech.excludeFromNormalProgression &&
          isTechForFaction(tech, faction),
      )
      .map((tech) => ({
        ...this.describeTech(tech),
        status: ResearchStatus.LOCKED,
        progress: 0,
        pointsRequired: this.getPointsRequired(tech),
        finishesAt: null,
      }));
  }

  /** Tech definition with resolved names for display. */
  private describeTech(tech: TechDef) {
    const commodityId = tech.mappedCommodityId ?? tech.commodityId ?? null;
    return {
      ...tech,
      commodity: commodityId
        ? (this.gameData.getCommodity(commodityId) ?? {
            id: commodityId,
            name: `Ware #${commodityId}`,
          })
        : null,
      shipReward: tech.shipReward
        ? {
            shipClassKey: tech.shipReward.shipClassKey,
            name:
              this.gameData.getShipClassDefByKey(tech.shipReward.shipClassKey)
                ?.name ?? tech.shipReward.shipClassKey,
          }
        : null,
      award: tech.awardKey
        ? (() => {
            const definition = AWARD_CATALOG.find(
              (award) => award.key === tech.awardKey,
            );
            return definition
              ? {
                  key: definition.key,
                  name: definition.description,
                  image: definition.image,
                }
              : null;
          })()
        : null,
      unlocks: {
        ...tech.unlocks,
        shipClasses: (tech.unlocks?.shipClasses ?? []).map((key) => ({
          key,
          name: this.gameData.getShipClassDefByKey(key)?.name ?? key,
        })),
        modules: (tech.unlocks?.modules ?? []).map((name) => {
          const item = this.gameData
            .getAllFabricationItems()
            .find(
              (candidate) =>
                candidate.moduleType === name ||
                candidate.displayName === name,
            );
          return {
            name: item?.displayName ?? name,
            commodityId: item?.outputCommodityId ?? null,
          };
        }),
        buildings: (tech.unlocks?.buildings ?? [])
          .filter(
            (
              b,
            ): b is Exclude<
              NonNullable<TechDef['unlocks']>['buildings'],
              undefined
            >[number] => typeof b === 'number' || b.visible !== false,
          )
          .map((b) => {
            const buildingId = typeof b === 'number' ? b : b.id;
            const def = this.gameData.getBuilding(buildingId);
            return {
              id: buildingId,
              name: typeof b === 'number' ? def?.name : (b.name ?? def?.name),
              buildTime: def?.costs?.buildTime ?? 0,
              resourceCosts: (def?.resourceCosts ?? []).map((c) => ({
                ...c,
                name:
                  this.gameData.getCommodity(c.commodityId)?.name ??
                  `#${c.commodityId}`,
              })),
              production: (def?.production ?? []).map((p) => ({
                ...p,
                name:
                  this.gameData.getCommodity(p.commodityId)?.name ??
                  `#${p.commodityId}`,
              })),
              epsProc: def?.epsProc ?? 0,
              bevPro: def?.bevPro ?? 0,
              bonuses: def?.bonuses ?? {
                energy: 0,
                population: 0,
                storage: 0,
              },
            };
          }),
      },
    };
  }

  async startResearch(
    userId: number,
    techId: number,
    faction?: Faction | null,
  ): Promise<Research> {
    const tech = this.getTechForFaction(techId, faction ?? null);
    if (!tech || tech.hidden) throw new NotFoundException('Technology not found');
    if (this.gameData.isResearchRoot(techId, faction)) {
      throw new BadRequestException('Root research cannot be started manually');
    }

    const userResearch = await this.getUserResearch(userId);
    const boost = await this.loadProductionBoost(userId);
    const completed = new Set(
      userResearch
        .filter((r) => r.status === ResearchStatus.COMPLETED)
        .map((r) => r.techId),
    );

    if (completed.has(techId)) {
      throw new BadRequestException('Already researched');
    }
    if (
      tech.neededAwardKey &&
      !(await this.awardService?.hasAward(userId, tech.neededAwardKey))
    ) {
      throw new BadRequestException('Required award not owned');
    }
    if (!this.areDependenciesMet(tech, completed)) {
      throw new BadRequestException('Dependencies not met');
    }
    const taken = userResearch
      .filter((r) => ACTIVE_OR_DONE.includes(r.status))
      .map((r) => r.techId);
    if (this.findExclusionConflict(tech, taken, faction)) {
      throw new BadRequestException('Excluded by started research');
    }

    const alreadyQueued = userResearch.find(
      (r) =>
        r.techId === techId &&
        (r.status === ResearchStatus.IN_PROGRESS ||
          r.status === ResearchStatus.QUEUED),
    );
    if (alreadyQueued) {
      throw new BadRequestException('Already in research queue');
    }

    const inProgress = userResearch.find(
      (r) => r.status === ResearchStatus.IN_PROGRESS,
    );
    const queuedItems = userResearch.filter(
      (r) => r.status === ResearchStatus.QUEUED,
    );

    let targetStatus: ResearchStatus;
    let queuePosition: number | null = null;

    if (!inProgress) {
      targetStatus = ResearchStatus.IN_PROGRESS;
    } else if (queuedItems.length < MAX_QUEUE_SIZE) {
      targetStatus = ResearchStatus.QUEUED;
      queuePosition = this.getNextQueuePosition(queuedItems);
    } else {
      throw new BadRequestException('Research queue is full');
    }

    let research = userResearch.find((r) => r.techId === techId);
    if (research) {
      research.status = targetStatus;
      research.queuePosition = queuePosition;
      research.blockedReason = null;
      research.remainingPoints =
        research.remainingPoints ?? this.getPointsRequiredForUser(tech, boost);
    } else {
      research = this.researchRepo.create({
        userId,
        techId,
        status: targetStatus,
        progress: 0,
        remainingPoints: this.getPointsRequiredForUser(tech, boost),
        spentPoints: 0,
        sourceCommodityId: tech.mappedCommodityId ?? tech.commodityId ?? null,
        blockedReason: null,
        queuePosition,
        targetTechId: null,
      });
    }

    return this.researchRepo.save(research);
  }

  async queueTarget(
    userId: number,
    targetTechId: number,
    faction?: Faction | null,
  ): Promise<Research[]> {
    const tech = this.getTechForFaction(targetTechId, faction ?? null);
    if (!tech) throw new NotFoundException('Technology not found');
    if (this.gameData.isResearchRoot(targetTechId, faction)) {
      throw new BadRequestException('Cannot target root research');
    }

    const userResearch = await this.getUserResearch(userId);
    const boost = await this.loadProductionBoost(userId);
    const completed = new Set(
      userResearch
        .filter((r) => r.status === ResearchStatus.COMPLETED)
        .map((r) => r.techId),
    );

    if (completed.has(targetTechId)) {
      throw new BadRequestException('Already researched');
    }
    if (
      tech.neededAwardKey &&
      !(await this.awardService?.hasAward(userId, tech.neededAwardKey))
    ) {
      throw new BadRequestException('Required award not owned');
    }

    const path = this.resolvePrerequisitePath(
      targetTechId,
      completed,
      faction ?? null,
    );
    if (path.length === 0) {
      throw new BadRequestException('No prerequisites needed');
    }
    // The queue is replaced, so only completed research and the running one stay taken.
    const taken = userResearch
      .filter(
        (r) =>
          r.status === ResearchStatus.COMPLETED ||
          r.status === ResearchStatus.IN_PROGRESS,
      )
      .map((r) => r.techId);
    for (const techId of path.slice(0, MAX_QUEUE_SIZE)) {
      const step = this.getTechForFaction(techId, faction ?? null);
      if (step && this.findExclusionConflict(step, taken, faction)) {
        throw new BadRequestException('Excluded by started research');
      }
      taken.push(techId);
    }

    // Clear existing queue
    await this.clearQueue(userId);

    const inProgress = userResearch.find(
      (r) => r.status === ResearchStatus.IN_PROGRESS,
    );

    const trimmedPath = path.slice(0, MAX_QUEUE_SIZE);
    const results: Research[] = [];

    for (let i = 0; i < trimmedPath.length; i++) {
      const techId = trimmedPath[i];
      const techDef = this.getTechForFaction(techId, faction ?? null)!;
      const isFirst = i === 0 && !inProgress;

      let research = userResearch.find((r) => r.techId === techId);
      if (research) {
        research.status = isFirst
          ? ResearchStatus.IN_PROGRESS
          : ResearchStatus.QUEUED;
        research.queuePosition = isFirst ? null : i;
        research.targetTechId = targetTechId;
        research.remainingPoints =
          research.remainingPoints ?? this.getPointsRequiredForUser(techDef, boost);
      } else {
        research = this.researchRepo.create({
          userId,
          techId,
          status: isFirst ? ResearchStatus.IN_PROGRESS : ResearchStatus.QUEUED,
          progress: 0,
          remainingPoints: this.getPointsRequiredForUser(techDef, boost),
          spentPoints: 0,
          sourceCommodityId:
            techDef.mappedCommodityId ?? techDef.commodityId ?? null,
          blockedReason: null,
          queuePosition: isFirst ? null : i,
          targetTechId,
        });
      }
      results.push(await this.researchRepo.save(research));
    }

    return results;
  }

  getQueuePreview(
    _userId: number,
    targetTechId: number,
    faction?: Faction | null,
  ): number[] {
    const tech = this.getTechForFaction(targetTechId, faction ?? null);
    if (!tech) throw new NotFoundException('Technology not found');
    // ponytail: sync method, no DB call needed — path resolution is pure game-data
    return this.resolvePrerequisitePath(
      targetTechId,
      new Set(),
      faction ?? null,
    );
  }

  async getQueuePreviewForUser(
    userId: number,
    targetTechId: number,
    faction?: Faction | null,
  ): Promise<TechDef[]> {
    const tech = this.getTechForFaction(targetTechId, faction ?? null);
    if (!tech) throw new NotFoundException('Technology not found');

    const userResearch = await this.getUserResearch(userId);
    const completed = new Set(
      userResearch
        .filter((r) => r.status === ResearchStatus.COMPLETED)
        .map((r) => r.techId),
    );

    const path = this.resolvePrerequisitePath(
      targetTechId,
      completed,
      faction ?? null,
    );
    return path
      .map((id) => this.getTechForFaction(id, faction ?? null))
      .filter((t): t is TechDef => t != null);
  }

  async clearQueue(userId: number): Promise<void> {
    const queued = await this.researchRepo.find({
      where: { userId, status: ResearchStatus.QUEUED },
    });
    for (const r of queued) {
      r.status = ResearchStatus.AVAILABLE;
      r.queuePosition = null;
      r.targetTechId = null;
      r.blockedReason = null;
    }
    if (queued.length > 0) {
      await this.researchRepo.save(queued);
    }
  }

  private resolvePrerequisitePath(
    targetId: number,
    completed: Set<number>,
    faction?: Faction | null,
  ): number[] {
    const needed: number[] = [];
    const visited = new Set<number>();
    const stack = [targetId];

    while (stack.length > 0) {
      const current = stack.pop()!;
      if (visited.has(current) || completed.has(current)) continue;
      if (this.gameData.isResearchRoot(current, faction)) continue;
      visited.add(current);

      const tech = this.getTechForFaction(current, faction ?? null);
      if (!tech) continue;

      for (const dep of tech.dependencies) {
        if (dep.type === 'REQUIRE') {
          for (const id of dep.techIds) {
            if (
              this.getTechForFaction(id, faction ?? null) &&
              !completed.has(id) &&
              !visited.has(id)
            ) {
              stack.push(id);
            }
          }
        }
        if (dep.type === 'REQUIRE_SOME') {
          const alreadyDone = dep.techIds.find((id) => completed.has(id));
          if (!alreadyDone) {
            // Pick cheapest unresearched prerequisite
            const cheapest = dep.techIds
              .map((id) => ({
                id,
                tech: this.getTechForFaction(id, faction ?? null),
              }))
              .filter((t) => t.tech && !completed.has(t.id))
              .sort(
                (a, b) =>
                  this.getPointsRequired(a.tech!) -
                  this.getPointsRequired(b.tech!),
              )[0];
            if (cheapest) stack.push(cheapest.id);
          }
        }
      }

      needed.push(current);
    }

    return this.topologicalSort(needed, faction ?? null);
  }

  private topologicalSort(
    techIds: number[],
    faction?: Faction | null,
  ): number[] {
    const idSet = new Set(techIds);
    const inDegree = new Map<number, number>();
    const adjacency = new Map<number, number[]>();

    for (const id of techIds) {
      inDegree.set(id, 0);
      adjacency.set(id, []);
    }

    for (const id of techIds) {
      const tech = this.getTechForFaction(id, faction ?? null);
      if (!tech) continue;
      for (const dep of tech.dependencies) {
        if (dep.type === 'EXCLUDE') continue;
        for (const depId of dep.techIds) {
          if (idSet.has(depId)) {
            adjacency.get(depId)!.push(id);
            inDegree.set(id, (inDegree.get(id) ?? 0) + 1);
          }
        }
      }
    }

    const queue: number[] = [];
    for (const [id, deg] of inDegree) {
      if (deg === 0) queue.push(id);
    }

    const sorted: number[] = [];
    while (queue.length > 0) {
      const current = queue.shift()!;
      sorted.push(current);
      for (const next of adjacency.get(current) ?? []) {
        const newDeg = (inDegree.get(next) ?? 1) - 1;
        inDegree.set(next, newDeg);
        if (newDeg === 0) queue.push(next);
      }
    }

    return sorted;
  }

  private getNextQueuePosition(queuedItems: Research[]): number {
    if (queuedItems.length === 0) return 1;
    return Math.max(...queuedItems.map((r) => r.queuePosition ?? 0)) + 1;
  }

  async cancelResearch(userId: number, techId?: number): Promise<Research> {
    let research: Research | null;

    if (techId) {
      research = await this.researchRepo.findOne({
        where: [
          { userId, techId, status: ResearchStatus.IN_PROGRESS },
          { userId, techId, status: ResearchStatus.QUEUED },
        ],
      });
    } else {
      research = await this.researchRepo.findOne({
        where: { userId, status: ResearchStatus.IN_PROGRESS },
      });
    }

    if (!research) {
      throw new BadRequestException('No active research to cancel');
    }

    const wasActive = research.status === ResearchStatus.IN_PROGRESS;
    research.status = ResearchStatus.AVAILABLE;
    research.blockedReason = null;
    research.queuePosition = null;
    research.targetTechId = null;
    await this.researchRepo.save(research);

    if (wasActive) {
      await this.promoteQueued(userId);
    }

    await this.reorderQueue(userId);
    return research;
  }

  /**
   * Takes retired technologies back from every player. Spent points (completed
   * technologies count at least their effort) are credited to the player's active
   * research, in progress first, then the queue; points that find no active research
   * are lost. Idempotent: the rows are gone afterwards.
   */
  async retireResearch(techIds: number[]): Promise<number> {
    const rows = await this.researchRepo.find({
      where: { techId: In(techIds) },
    });
    const refundByUser = new Map<number, number>();
    const namesByUser = new Map<number, string[]>();
    for (const row of rows) {
      const tech = this.gameData.getTech(row.techId);
      const refund =
        row.status === ResearchStatus.COMPLETED
          ? Math.max(row.spentPoints ?? 0, tech ? this.getPointsRequired(tech) : 0)
          : (row.spentPoints ?? 0);
      refundByUser.set(row.userId, (refundByUser.get(row.userId) ?? 0) + refund);
      namesByUser.set(row.userId, [
        ...(namesByUser.get(row.userId) ?? []),
        tech?.name ?? `#${row.techId}`,
      ]);
    }
    if (rows.length === 0) return 0;
    await this.researchRepo.remove(rows);
    for (const [userId, refund] of refundByUser) {
      await this.reorderQueue(userId);
      const credited = await this.creditPoints(userId, refund);
      await this.messagingService.sendSystem(
        userId,
        `Die Forschung ${[...new Set(namesByUser.get(userId))].join(', ')} wurde zurückgenommen. ` +
          `${credited} von ${refund} Forschungspunkten wurden Ihren aktiven Forschungen gutgeschrieben.`,
        // The full id list would overflow the 100 character delivery key, so it is hashed.
        `research-retired:${userId}:${createHash('sha1').update(techIds.join('-')).digest('hex').slice(0, 20)}`,
        MessageFolder.COLONY,
      );
    }
    return rows.length;
  }

  /**
   * Technologies that need an award: running or queued research of players without that
   * award is cancelled and its spent points are credited to their other active research.
   * Completed technologies stay. Idempotent: the cancelled rows no longer run.
   */
  async cancelAwardLockedResearch(): Promise<number> {
    const locked = this.gameData
      .getTechTree()
      .filter((tech) => tech.neededAwardKey);
    if (locked.length === 0) return 0;
    const rows = await this.researchRepo.find({
      where: {
        techId: In(locked.map((tech) => tech.id)),
        status: In([ResearchStatus.IN_PROGRESS, ResearchStatus.QUEUED]),
      },
    });
    const refundByUser = new Map<number, number>();
    const namesByUser = new Map<number, string[]>();
    const cancelled: Research[] = [];
    for (const row of rows) {
      const tech = this.gameData.getTech(row.techId);
      if (!tech?.neededAwardKey) continue;
      if (await this.awardService?.hasAward(row.userId, tech.neededAwardKey)) continue;
      refundByUser.set(
        row.userId,
        (refundByUser.get(row.userId) ?? 0) + (row.spentPoints ?? 0),
      );
      namesByUser.set(row.userId, [...(namesByUser.get(row.userId) ?? []), tech.name]);
      row.status = ResearchStatus.AVAILABLE;
      row.spentPoints = 0;
      row.progress = 0;
      row.remainingPoints = null;
      row.finishesAt = null;
      row.queuePosition = null;
      row.targetTechId = null;
      row.blockedReason = null;
      cancelled.push(row);
    }
    if (cancelled.length === 0) return 0;
    await this.researchRepo.save(cancelled);
    for (const [userId, refund] of refundByUser) {
      await this.promoteIfIdle(userId);
      await this.reorderQueue(userId);
      const credited = refund > 0 ? await this.creditPoints(userId, refund) : 0;
      await this.messagingService.sendSystem(
        userId,
        `Die Forschung ${[...new Set(namesByUser.get(userId))].join(', ')} erfordert einen Award und wurde abgebrochen. ` +
          `${credited} von ${refund} Forschungspunkten wurden Ihren aktiven Forschungen gutgeschrieben.`,
        `research-award-locked:${userId}:${Date.now()}`,
        MessageFolder.COLONY,
      );
    }
    return cancelled.length;
  }

  private async promoteIfIdle(userId: number): Promise<void> {
    const active = await this.researchRepo.existsBy({
      userId,
      status: ResearchStatus.IN_PROGRESS,
    });
    if (!active) await this.promoteQueued(userId);
  }

  /** Applies points to the active research, then to the queue; returns what was used. */
  async creditPoints(userId: number, points: number): Promise<number> {
    let leftover = points;
    let current: Research | null =
      (await this.researchRepo.findOne({
        where: { userId, status: ResearchStatus.IN_PROGRESS },
      })) ?? (await this.promoteQueued(userId));
    while (leftover > 0 && current) {
      const tech = this.gameData.getTech(current.techId);
      if (!tech) break;
      const remaining = current.remainingPoints ?? this.getPointsRequired(tech);
      const applied = Math.min(leftover, remaining);
      leftover -= applied;
      current.spentPoints = (current.spentPoints ?? 0) + applied;
      current.progress = current.spentPoints;
      current.remainingPoints = remaining - applied;
      if (current.remainingPoints > 0) {
        await this.researchRepo.save(current);
        break;
      }
      current.status = ResearchStatus.COMPLETED;
      current.finishesAt = null;
      current.completedAt = new Date();
      current.blockedReason = null;
      await this.researchRepo.save(current);
      await this.notifyCompletion(userId, current.id, tech);
      current = await this.promoteQueued(userId);
    }
    return points - leftover;
  }

  private async promoteQueued(userId: number): Promise<Research | null> {
    const queued = await this.researchRepo.find({
      where: { userId, status: ResearchStatus.QUEUED },
      order: { queuePosition: 'ASC' },
    });
    if (queued.length === 0) return null;
    const completed = (
      await this.researchRepo.find({
        where: { userId, status: ResearchStatus.COMPLETED },
      })
    ).map((r) => r.techId);
    for (const next of queued) {
      const tech = this.gameData.getTech(next.techId);
      // Queued before the exclusion check existed, or before the excluding research finished.
      if (tech && this.findExclusionConflict(tech, completed)) {
        next.status = ResearchStatus.AVAILABLE;
        next.queuePosition = null;
        next.targetTechId = null;
        await this.researchRepo.save(next);
        continue;
      }
      next.status = ResearchStatus.IN_PROGRESS;
      next.queuePosition = null;
      await this.researchRepo.save(next);
      return next;
    }
    return null;
  }

  private async reorderQueue(userId: number): Promise<void> {
    const queued = await this.researchRepo.find({
      where: { userId, status: ResearchStatus.QUEUED },
      order: { queuePosition: 'ASC' },
    });
    for (let i = 0; i < queued.length; i++) {
      queued[i].queuePosition = i + 1;
    }
    if (queued.length > 0) {
      await this.researchRepo.save(queued);
    }
  }

  async processTick(
    userId: number,
    _producedResearchPoints = 0,
    commodityProduction: Map<number, number> = new Map(),
    faction?: Faction | null,
  ): Promise<void> {
    let current = await this.researchRepo.findOne({
      where: { userId, status: ResearchStatus.IN_PROGRESS },
    });
    if (!current) {
      current = await this.promoteQueued(userId);
      if (!current) return;
    }

    const tech = this.gameData.getTech(current.techId);
    if (!tech) return;

    const commodityId = tech.mappedCommodityId ?? tech.commodityId ?? null;
    const basePoints =
      commodityId != null ? commodityProduction.get(commodityId) || 0 : 0;
    const factionConfig =
      faction && this.factionService
        ? await this.factionService.findByKey(faction)
        : null;
    const researchMultiplier =
      factionConfig?.modifiers[0]?.researchMultiplier ?? 1;
    const totalPoints = Math.floor(basePoints * researchMultiplier);

    if (totalPoints <= 0) {
      current.blockedReason =
        tech.researchMode === 'commodity'
          ? 'NO_COMMODITY_PRODUCTION'
          : 'NO_RESEARCH_PRODUCTION';
      await this.researchRepo.save(current);
      return;
    }

    let leftover = totalPoints;

    while (leftover > 0 && current) {
      const currentTech = this.gameData.getTech(current.techId);
      if (!currentTech) break;

      const remaining =
        current.remainingPoints ?? this.getPointsRequired(currentTech);

      if (remaining <= 0) {
        current.status = ResearchStatus.COMPLETED;
        current.remainingPoints = 0;
        current.finishesAt = null;
        current.completedAt = new Date();
        current.blockedReason = null;
        await this.researchRepo.save(current);
        await this.notifyCompletion(userId, current.id, currentTech);
        current = await this.promoteQueued(userId);
        if (
          current &&
          (this.gameData.getTech(current.techId)?.mappedCommodityId ??
            this.gameData.getTech(current.techId)?.commodityId ??
            null) !== commodityId
        ) {
          break;
        }
        continue;
      }

      const applied = Math.min(leftover, remaining);
      leftover -= applied;

      current.spentPoints = (current.spentPoints ?? 0) + applied;
      current.progress = current.spentPoints;
      current.remainingPoints = remaining - applied;
      current.blockedReason = null;
      current.lastAdvancedAt = new Date();

      if (current.remainingPoints <= 0) {
        current.status = ResearchStatus.COMPLETED;
        current.remainingPoints = 0;
        current.finishesAt = null;
        current.completedAt = new Date();
        await this.researchRepo.save(current);
        await this.notifyCompletion(userId, current.id, currentTech);
        current = await this.promoteQueued(userId);
        if (
          current &&
          (this.gameData.getTech(current.techId)?.mappedCommodityId ??
            this.gameData.getTech(current.techId)?.commodityId ??
            null) !== commodityId
        ) {
          break;
        }
      } else {
        await this.researchRepo.save(current);
        current = null;
      }
    }
  }

  private async notifyCompletion(
    userId: number,
    researchId: number,
    tech: TechDef,
  ): Promise<void> {
    const message = `Forschung '${tech.name}' wurde abgeschlossen`;
    await this.messagingService.sendSystem(
      userId,
      message,
      `research-completed:${researchId}`,
      MessageFolder.COLONY,
    );
    this.gameGateway.emitToUser(userId, WsEventType.RESEARCH_COMPLETED, {
      techId: tech.id,
      name: tech.name,
    });
    if (tech.awardKey) {
      await this.awardService?.grant(userId, tech.awardKey);
    }
    await this.grantShipReward(userId, tech);
    await this.grantGiftShips(userId, tech.id);
  }

  private async grantGiftShips(userId: number, techId: number): Promise<void> {
    try {
      await this.shipGiftService?.onResearchCompleted(userId, techId);
    } catch (error) {
      this.logger.error(
        `Gift ship for research ${techId} failed for user ${userId}: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  private async grantShipReward(userId: number, tech: TechDef): Promise<void> {
    if (!this.shipRewardGranter || tech.shipReward === undefined) return;
    try {
      const result = await this.shipRewardGranter(userId, tech.id);
      if (result.outcome !== 'granted') return;
      const { shipId, shipClassName } = result as { shipId: number; shipClassName: string };
      const message = `Als Belohnung für den Abschluss der Forschung wurde dir ein Schiff vom Typ ${shipClassName} überstellt`;
      await this.messagingService.sendSystem(
        userId,
        message,
        `research-reward-ship:${userId}:${tech.id}`,
        MessageFolder.SHIP,
        { kind: MessageTargetKind.SPACECRAFT, id: shipId },
      );
    } catch (error) {
      this.logger.error(
        `Ship reward for tech ${tech.id} failed: ${(error as Error).message}`,
      );
    }
  }

  /** Aufwand für einen Spieler: während des Start-Produktionsboosts mit Aufschlag auf Rohstoff-Forschungen. */
  private getPointsRequiredForUser(tech: TechDef, boost: ProductionBoostState | null): number {
    return applyResearchBoostCost(
      this.getPointsRequired(tech),
      tech.mappedCommodityId ?? tech.commodityId ?? null,
      boost,
    );
  }

  /** Start-Produktionsboost des Spielers aus dem Gründungsdatum seines Accounts. */
  private async loadProductionBoost(userId: number): Promise<ProductionBoostState | null> {
    const user = await this.users?.findOne({ where: { id: userId }, select: ['id', 'createdAt'] });
    return getProductionBoostState(user?.createdAt);
  }

  private getPointsRequired(tech: TechDef): number {
    return tech.effort ?? (tech.duration ?? 1) * 10;
  }

  private areDependenciesMet(tech: TechDef, completed: Set<number>): boolean {
    for (const dep of tech.dependencies) {
      switch (dep.type) {
        case 'REQUIRE':
          if (!dep.techIds.every((id) => completed.has(id))) return false;
          break;
        case 'REQUIRE_SOME':
          if (!dep.techIds.some((id) => completed.has(id))) return false;
          break;
        case 'EXCLUDE':
          if (dep.techIds.some((id) => completed.has(id))) return false;
          break;
      }
    }
    return true;
  }
}
