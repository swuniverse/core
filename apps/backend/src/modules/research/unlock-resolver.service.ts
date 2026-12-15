import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Research, ResearchStatus } from './entities/research.entity';
import { GameDataService, type ResearchGated } from '../game-data/game-data.service';
import { User } from '../auth/user.entity';
import { ShipClassDef } from '../spacecraft/entities/ship-class-def.entity';

@Injectable()
export class UnlockResolverService {
  constructor(
    @InjectRepository(Research)
    private readonly researchRepo: Repository<Research>,
    @InjectRepository(ShipClassDef)
    private readonly shipClassRepo: Repository<ShipClassDef>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly gameData: GameDataService,
  ) {}

  /**
   * Static buildability of a hull for a faction: oldtimer wrecks are salvage-only
   * and hulls of the opposing faction can never be built.
   */
  isShipClassBuildableForFaction(
    shipClassKey: string,
    userFaction: string | null,
  ): boolean {
    const hullFaction = this.gameData.getShipClassDefByKey(shipClassKey)
      ?.factionKey;
    if (this.gameData.getShipClassDefByKey(shipClassKey)?.hiddenInYard) return false;
    if (hullFaction === 'OLDTIMER' || hullFaction === 'DROIDS') return false;
    if (this.gameData.getHangarShipDef(shipClassKey)?.salvageOnly) return false;
    if (
      userFaction &&
      (hullFaction === 'REBEL_ALLIANCE' || hullFaction === 'GALACTIC_EMPIRE') &&
      hullFaction !== userFaction
    ) {
      return false;
    }
    return true;
  }

  /** Researched (or free) AND buildable for the player's faction. */
  async isShipClassBuildable(
    userId: number,
    shipClassId: number,
  ): Promise<boolean> {
    if (!(await this.isShipClassUnlocked(userId, shipClassId))) return false;
    const shipClass = await this.shipClassRepo.findOneBy({ id: shipClassId });
    if (!shipClass) return false;
    const user = await this.userRepo.findOne({ where: { id: userId } });
    return this.isShipClassBuildableForFaction(
      shipClass.key,
      user?.faction ?? null,
    );
  }

  async isBuildingUnlocked(
    userId: number,
    buildingId: number,
  ): Promise<boolean> {
    const building = this.gameData.getBuilding(buildingId);
    if (!building) return false;

    return this.hasResearchRequirement(userId, building);
  }

  async isShipClassUnlocked(
    userId: number,
    shipClassId: number,
  ): Promise<boolean> {
    const shipClass = await this.shipClassRepo.findOneBy({ id: shipClassId });
    if (!shipClass || shipClass.isNpc) return false;
    if (this.gameData.getShipClassDefByKey(shipClass.key)?.hiddenInYard) return false;
    if (!shipClass.unlockTechId) return true;

    const research = await this.researchRepo.findOne({
      where: {
        userId,
        techId: shipClass.unlockTechId,
        status: ResearchStatus.COMPLETED,
      },
    });
    return !!research;
  }

  async getUserFaction(userId:number){return (await this.userRepo.findOneBy({id:userId}))?.faction ?? null;}

  async hasResearchRequirement(userId: number, entry: ResearchGated): Promise<boolean> {
    const [user,completed] = await Promise.all([this.userRepo.findOneBy({id:userId}),this.getCompletedTechIds(userId)]);
    return this.gameData.researchRequirementMet(entry,completed,user?.faction);
  }

  async hasTech(userId: number, techId: number): Promise<boolean> {
    const research = await this.researchRepo.findOne({
      where: { userId, techId, status: ResearchStatus.COMPLETED },
    });
    return !!research;
  }

  async hasTechByName(userId: number, techName: string): Promise<boolean> {
    const techTree = this.gameData.getTechTree();
    const normalized = this.normalizeTechName(techName);
    const user = await this.userRepo.findOneBy({id:userId});
    const tech = techTree.find((t) => {
      if(t.faction !== user?.faction && t.faction !== 'SHARED') return false;
      const candidates = [t.name, t.key].filter(Boolean) as string[];
      return candidates.some(
        (candidate) => this.normalizeTechName(candidate) === normalized,
      );
    });
    if (!tech) return false;

    const research = await this.researchRepo.findOne({
      where: { userId, techId: tech.id, status: ResearchStatus.COMPLETED },
    });
    return !!research;
  }

  async getCompletedTechIds(userId: number): Promise<Set<number>> {
    const completed = await this.researchRepo.find({
      where: { userId, status: ResearchStatus.COMPLETED },
    });
    return new Set(completed.map((research) => research.techId));
  }

  async getCompletedTechNames(userId: number): Promise<Set<string>> {
    const completed = await this.researchRepo.find({
      where: { userId, status: ResearchStatus.COMPLETED },
    });

    const names = new Set<string>();
    for (const r of completed) {
      const tech = this.gameData.getTech(r.techId);
      if (tech) {
        names.add(tech.name);
        if (tech.key) names.add(tech.key);
      }
    }
    return names;
  }

  private normalizeTechName(value: string): string {
    return value
      .trim()
      .toLowerCase()
      .replace(/[´'`’]/g, '')
      .replace(/\s+/g, ' ');
  }
}
