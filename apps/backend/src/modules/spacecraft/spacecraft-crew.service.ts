import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { Crew, CrewType } from '../colony/entities/crew.entity';
import { Spacecraft } from './entities/spacecraft.entity';
import { User } from '../auth/user.entity';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { GameDataService } from '../game-data/game-data.service';
import { CrewSkill } from './entities/crew-skill.entity';
import { CrewRank } from './crew-expertise';
import { loadCrewRankNames } from './crew-rank-names';

import { crewManagementMember } from './crew-member-dto';
import { CREW_POSITION_ORDER, crewPositionTargets } from './crew-positions';

@Injectable()
export class SpacecraftCrewService {
  constructor(
    @InjectRepository(CrewAssignment)
    private readonly crewAssignmentRepo: Repository<CrewAssignment>,
    @InjectRepository(Crew)
    private readonly crewRepo: Repository<Crew>,
    @InjectRepository(Spacecraft)
    private readonly shipRepo: Repository<Spacecraft>,
    @InjectRepository(CrewSkill)
    private readonly crewSkillRepo: Repository<CrewSkill>,
    @InjectRepository(ShipClassDef)
    private readonly shipClassRepo: Repository<ShipClassDef>,
    private readonly gameData: GameDataService,
  ) {}

  async getAssignedCrewCount(spacecraftId: number): Promise<number> {
    return this.crewAssignmentRepo.count({ where: { spacecraftId } });
  }

  /** STU ShowSpacecraftDetails crew table: own crew by position, expertise there, name; then guests. */
  async getAssignedCrew(ship: Pick<Spacecraft, 'id' | 'userId'>) {
    const assignments = await this.crewAssignmentRepo.find({
      where: { spacecraftId: ship.id },
      relations: ['crew'],
      order: { crewId: 'ASC' },
    });
    const ownerIds = [...new Set(assignments.map((assignment) => assignment.userId))];
    const [skills, rankName] = await Promise.all([
      assignments.length
        ? this.crewSkillRepo.find({ where: { crewId: In(assignments.map((assignment) => assignment.crewId)) } })
        : [],
      loadCrewRankNames(this.shipRepo.manager, ownerIds),
    ]);
    const rows = assignments.map((assignment) => {
      const position = assignment.slot ?? CrewType.CREWMAN;
      const rank = assignment.crew?.rank ?? CrewRank.CADET;
      return {
        id: assignment.crewId,
        name: assignment.crew?.name ?? `Crew ${assignment.crewId}`,
        position,
        rank,
        rankLabel: rankName(assignment.userId, rank),
        guest: assignment.userId !== ship.userId,
      };
    });
    const expertise = (row: { id: number; position: CrewType }) =>
      skills.find((skill) => skill.crewId === row.id && skill.position === row.position)?.expertise ?? 0;
    const order = (position: CrewType) => CREW_POSITION_ORDER.indexOf(position as never);
    return rows
      .sort((a, b) =>
        Number(a.guest) - Number(b.guest) ||
        order(a.position) - order(b.position) ||
        expertise(b) - expertise(a) ||
        a.name.localeCompare(b.name, 'de'),
      );
  }

  async getCrewManagement(spacecraftId: number, userId: number) {
    const ship = await this.findOwnedShip(spacecraftId, userId);
    const [assignments, targets] = await Promise.all([
      this.crewAssignmentRepo.find({
        where: { spacecraftId },
        relations: ['crew', 'crew.species'],
        order: { crewId: 'ASC' },
      }),
      this.getPositionTargets(ship),
    ]);
    const foreignCrew = assignments.filter((assignment) => assignment.userId !== userId).map((assignment) => ({ id: assignment.crewId, name: assignment.crew.name, ownerId: assignment.userId }));
    const ownAssignments = assignments.filter((assignment) => assignment.userId === userId);
    const [skills, rankName] = await Promise.all([
      this.crewSkillRepo.find({
        where: { crewId: In(assignments.map((assignment) => assignment.crewId)) },
      }),
      loadCrewRankNames(this.shipRepo.manager, [userId]),
    ]);
    for (const assignment of assignments) {
      assignment.crew.skills = skills.filter((skill) => skill.crewId === assignment.crewId);
    }
    const member = (assignment: CrewAssignment) => crewManagementMember(assignment, rankName, userId);
    return {
      foreignCrew,
      positions: CREW_POSITION_ORDER.map((slot) => ({
        slot,
        target: slot === CrewType.CREWMAN ? null : (targets[slot] ?? 0),
        crew: ownAssignments
          .filter((assignment) => assignment.slot === slot)
          .map(member),
      })),
      unassignedCrew: ownAssignments
        .filter((assignment) => assignment.slot == null)
        .map(member),
    };
  }

  /** STU `ShowCrewmanDetails`: an own crew member on this ship with skills, next rank and the latest log entries. */
  /** STU `ShowScan::getCrewPositions`: a scanned spacecraft's crew, read-only, with owners. */
  async getScanCrew(ship: Spacecraft) {
    const [assignments, targets] = await Promise.all([
      this.crewAssignmentRepo.find({
        where: { spacecraftId: ship.id },
        relations: ['crew', 'crew.species'],
        order: { crewId: 'ASC' },
      }),
      this.getPositionTargets(ship),
    ]);
    const ownerIds = [...new Set(assignments.map((assignment) => assignment.userId))];
    const [owners, rankName] = await Promise.all([
      this.shipRepo.manager.findBy(User, { id: In(ownerIds) }),
      // STU ShowScan: rank names as named by each crew member's owner.
      loadCrewRankNames(this.shipRepo.manager, ownerIds),
    ]);
    const ownerName = new Map(owners.map((owner) => [owner.id, owner.username]));
    return CREW_POSITION_ORDER.map((slot) => ({
      slot,
      target: slot === CrewType.CREWMAN ? null : (targets[slot] ?? 0),
      crew: assignments
        .filter((assignment) => assignment.slot === slot)
        .map((assignment) => ({
          id: assignment.crewId,
          name: assignment.crew.name,
          rankLabel: rankName(assignment.userId, assignment.crew.rank ?? CrewRank.CADET),
          speciesLabel: assignment.crew.species?.name ?? '',
          ownerName: ownerName.get(assignment.userId) ?? null,
        })),
    }));
  }

  /**
   * STU `AssignCrewSlot`: move an own crew member into a position with a free seat, or swap
   * positions with another own crew member (no capacity check, as in STU).
   */
  async assignSlot(
    spacecraftId: number,
    crewId: number,
    userId: number,
    slot: CrewType,
    swapCrewId?: number,
  ) {
    if (!(CREW_POSITION_ORDER as readonly CrewType[]).includes(slot)) {
      throw new BadRequestException('Unbekannte Crewposition');
    }
    await this.shipRepo.manager.transaction(async (manager) => {
      // Lock the ship so two requests cannot both take the last free seat.
      const ship = await manager.findOne(Spacecraft, {
        where: { id: spacecraftId, userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!ship) throw new NotFoundException('Schiff nicht gefunden');
      const assignment = await manager.findOneBy(CrewAssignment, { crewId, spacecraftId, userId });
      if (!assignment) throw new NotFoundException('Crewmitglied nicht gefunden');
      if (swapCrewId != null && swapCrewId !== crewId) {
        const other = await manager.findOneBy(CrewAssignment, { crewId: swapCrewId, spacecraftId, userId });
        if (!other) throw new NotFoundException('Crewmitglied nicht gefunden');
        [assignment.slot, other.slot] = [other.slot ?? CrewType.CREWMAN, assignment.slot ?? CrewType.CREWMAN];
        await manager.save([assignment, other]);
        return;
      }
      if (assignment.slot === slot) return;
      if (slot !== CrewType.CREWMAN) {
        const shipClass = await manager.findOneBy(ShipClassDef, { id: ship.shipClassId });
        const target = crewPositionTargets(this.gameData, shipClass)[slot] ?? 0;
        const assigned = await manager.countBy(CrewAssignment, { spacecraftId, userId, slot });
        if (assigned >= target) throw new BadRequestException('Diese Crewposition ist voll besetzt');
      }
      assignment.slot = slot;
      await manager.save(assignment);
    });
    return this.getCrewManagement(spacecraftId, userId);
  }

  async renameCrew(spacecraftId: number, userId: number, name: string) {
    await this.findMutableOwnedShip(spacecraftId, userId);
    const baseName = this.validateName(name);
    const assignments = await this.crewAssignmentRepo.find({
      where: { spacecraftId, userId },
      relations: ['crew'],
      order: { crewId: 'ASC' },
    });
    assignments.forEach((assignment, index) => {
      assignment.crew.name = `${baseName} ${index + 1}`;
    });
    if (assignments.length > 0) {
      await this.crewRepo.save(assignments.map((assignment) => assignment.crew));
    }
    return this.getCrewManagement(spacecraftId, userId);
  }

  async getRequiredCrew(ship: Spacecraft): Promise<number> {
    return Math.max(0, ship.crewRequired ?? 0);
  }

  async getOwnCrewCount(ship: Spacecraft): Promise<number> {
    return this.crewAssignmentRepo.count({ where: { spacecraftId: ship.id, userId: ship.userId } });
  }

  async hasEnoughCrew(ship: Spacecraft): Promise<boolean> {
    const [assigned, required] = await Promise.all([
      ship.kind === 'STATION' ? this.getOwnCrewCount(ship) : this.getAssignedCrewCount(ship.id),
      this.getRequiredCrew(ship),
    ]);
    return required <= 0 || assigned >= required;
  }

  async syncCrewCache(ship: Spacecraft): Promise<Spacecraft> {
    ship.crew = await this.getAssignedCrewCount(ship.id);
    return this.shipRepo.save(ship);
  }

  async assertEnoughCrew(ship: Spacecraft): Promise<void> {
    if (!(await this.hasEnoughCrew(ship))) {
      throw new Error('Not enough crew');
    }
  }

  private async findOwnedShip(spacecraftId: number, userId: number) {
    const ship = await this.shipRepo.findOne({
      where: { id: spacecraftId, userId },
    });
    if (!ship) throw new NotFoundException('Schiff nicht gefunden');
    return ship;
  }

  private async findMutableOwnedShip(spacecraftId: number, userId: number) {
    return this.findOwnedShip(spacecraftId, userId);
  }

  private async getPositionTargets(ship: Spacecraft) {
    const shipClass = await this.shipClassRepo.findOneBy({ id: ship.shipClassId });
    return crewPositionTargets(this.gameData, shipClass);
  }

  private validateName(name: string) {
    const trimmed = name?.trim();
    if (!trimmed) throw new BadRequestException('Der Crewname fehlt');
    if (/\p{Cc}/u.test(trimmed)) {
      throw new BadRequestException('Crew name contains control characters');
    }
    if ([...trimmed].length > 255) {
      throw new BadRequestException('Der Crewname ist zu lang');
    }
    return trimmed;
  }
}
