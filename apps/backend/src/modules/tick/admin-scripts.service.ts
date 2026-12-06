import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  parsePlayerName,
  stripShipNameBbCode,
  validateShipName,
  type AdminBbCodeFindingDto,
  type AdminChargeRequestDto,
  type AdminChargeTarget,
  type AdminCreateCrewRequestDto,
  type AdminCreditCommodityRequestDto,
  type AdminCrewUsageFindingDto,
  type AdminScriptResultDto,
} from '@swuniverse/shared';
import { GameDataService } from '../game-data/game-data.service';
import { User } from '../auth/user.entity';
import { Colony } from '../colony/entities/colony.entity';
import { ColonyField } from '../colony/entities/colony-field.entity';
import { ColonyCrewService } from '../colony/colony-crew.service';
import { ColonyShipyardService } from '../colony/colony-shipyard.service';
import { ColonyStatsService } from '../colony/colony-stats.service';
import { ColonyStorageService } from '../colony/colony-storage.service';
import { Crew, CrewType } from '../colony/entities/crew.entity';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { loadCrewSpeciesRoller } from '../spacecraft/crew-species';
import { CargoItem } from '../spacecraft/entities/cargo-item.entity';
import { Fleet } from '../spacecraft/entities/fleet.entity';
import { ShipClassDef } from '../spacecraft/entities/ship-class-def.entity';
import { Spacecraft } from '../spacecraft/entities/spacecraft.entity';
import { SpacecraftModule } from '../spacecraft/entities/spacecraft-module.entity';
import { ColonyCorrectorMaintenanceService } from './colony-corrector-maintenance.service';
import { MissingAwardsMaintenanceService } from './missing-awards-maintenance.service';
import { staffCrewPositions } from '../spacecraft/crew-positions';

const BATCH_SIZE = 200;
const writeLock = { mode: 'pessimistic_write' as const };
const MAX_CHARGE_SPACECRAFT = 1000;
const CHARGE_COLUMNS: Record<AdminChargeTarget, [current: string, max: string]> = {
  EPS: ['energy', 'energyMax'],
  WARPDRIVE: ['warpdrive', 'warpdriveMax'],
  SHIELDS: ['shields', 'shieldsMax'],
  REACTOR: ['reactorFuel', 'reactorFuelMax'],
  BATTERY: ['battery', 'batteryMax'],
};
const CHARGE_LABELS: Record<AdminChargeTarget, string> = {
  EPS: 'EPS',
  WARPDRIVE: 'Warpantrieb',
  SHIELDS: 'Schilde',
  REACTOR: 'Reaktor',
  BATTERY: 'Ersatzbatterie',
};

/** A name is a BB-Code finding when removing its tags changes the validation outcome. */
export function cleanShipNameBbCode(name: string, noun: string): string | null {
  const error = validateShipName(name, noun);
  const stripped = stripShipNameBbCode(name);
  if (!error || stripped === name || validateShipName(stripped, noun) === error) return null;
  return stripped.trim() || 'Unbenannt';
}

function isValidPlayerNameMarkup(markup: string): boolean {
  try {
    parsePlayerName(markup);
    return true;
  } catch {
    return false;
  }
}

/** STU `admin/scripts.twig`: one-off correction and creation actions for admins. */
@Injectable()
export class AdminScriptsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly gameData: GameDataService,
    private readonly colonyCorrector: ColonyCorrectorMaintenanceService,
    private readonly missingAwards: MissingAwardsMaintenanceService,
    private readonly colonyCrew: ColonyCrewService,
    private readonly colonyStats: ColonyStatsService,
    private readonly colonyStorage: ColonyStorageService,
    private readonly shipyard: ColonyShipyardService,
  ) {}

  /** STU `DoColonyCorrection`: the maintenance handler, run on demand. */
  async correctColonies(): Promise<AdminScriptResultDto> {
    return this.handlerResult(await this.colonyCorrector.run());
  }

  /** STU `CreateMissingUserWards`: the maintenance handler, run on demand. */
  async createMissingAwards(): Promise<AdminScriptResultDto> {
    return this.handlerResult(await this.missingAwards.run());
  }

  /** STU `ClearFaultyBBCodes`, preview without writing. */
  previewBbCodes(): Promise<AdminBbCodeFindingDto[]> {
    return this.findBbCodes(this.dataSource.manager);
  }

  async clearBbCodes(): Promise<AdminScriptResultDto> {
    const findings = await this.dataSource.transaction(async (manager) => {
      const found = await this.findBbCodes(manager, true);
      for (const finding of found) {
        if (finding.target === 'PLAYER_NAME')
          await manager.update(User, finding.id, { displayNameMarkup: null });
        else
          await manager.update(finding.target === 'SPACECRAFT' ? Spacecraft : Fleet, finding.id, {
            name: finding.after ?? finding.before,
          });
      }
      return found;
    });
    return { message: `${findings.length} Texte mit fehlerhaftem BB-Code bereinigt`, count: findings.length };
  }

  /** STU `RecalculateBuildplanCrewUsage`: SWU stores the crew on the spacecraft, not the buildplan. */
  previewCrewUsage(): Promise<AdminCrewUsageFindingDto[]> {
    return this.findCrewUsage(this.dataSource.manager);
  }

  async recalculateCrewUsage(): Promise<AdminScriptResultDto> {
    const findings = await this.dataSource.transaction(async (manager) => {
      const found = await this.findCrewUsage(manager, true);
      for (const finding of found)
        await manager.query(
          'UPDATE "spacecraft" SET "crewRequired" = $2, "crewMax" = GREATEST("crewMax", $2) WHERE "id" = $1',
          [finding.spacecraftId, finding.after],
        );
      return found;
    });
    return { message: `Crewbedarf von ${findings.length} Spacecraft neu berechnet`, count: findings.length };
  }

  /** STU `CreateCrew`: credits crewmen to a player's colony or directly aboard a spacecraft. */
  async createCrew(input: AdminCreateCrewRequestDto): Promise<AdminScriptResultDto> {
    if (input.target === 'SPACECRAFT') return this.createSpacecraftCrew(input.targetId, input.amount);
    const colony = await this.dataSource.manager.findOneBy(Colony, { id: input.targetId });
    if (!colony) throw new NotFoundException('Kolonie nicht gefunden');
    if (colony.userId == null || colony.isAbandoned)
      throw new BadRequestException('Die Kolonie gehört keinem Spieler');
    const created = await this.colonyCrew.createCrewOnColony(colony, input.amount);
    return {
      message: `${created.length} Crewmitglieder auf ${colony.name} erstellt`,
      count: created.length,
    };
  }

  /** STU `ChargeSpacecraftResources` without its override: values never exceed the maximum. */
  async charge(input: AdminChargeRequestDto): Promise<AdminScriptResultDto> {
    const kinds = [input.ships && 'SHIP', input.stations && 'STATION'].filter(Boolean);
    if (kinds.length === 0) throw new BadRequestException('Schiffe oder Stationen auswählen');
    if (input.spacecraftIds.length === 0 && input.userIds.length === 0)
      throw new BadRequestException('Spacecraft-IDs oder Spieler-IDs angeben');
    const [current, max] = CHARGE_COLUMNS[input.target];
    const { charged, skipped } = await this.dataSource.transaction(async (manager) => {
      const rows = (await manager.query(
        `SELECT "id", "${max}" AS "max" FROM "spacecraft"
          WHERE ("id" = ANY($1) OR "userId" = ANY($2)) AND "kind" = ANY($3) AND "status" <> 'DESTROYED'
          ORDER BY "id" FOR UPDATE`,
        [input.spacecraftIds, input.userIds, kinds],
      )) as Array<{ id: number; max: number }>;
      if (rows.length === 0) throw new BadRequestException('Keine passenden Spacecraft gefunden');
      if (rows.length > MAX_CHARGE_SPACECRAFT)
        throw new BadRequestException(`Höchstens ${MAX_CHARGE_SPACECRAFT} Spacecraft je Aufruf`);
      const ids = rows.filter((row) => row.max > 0).map((row) => row.id);
      if (ids.length > 0)
        await manager.query(
          input.value === 'max'
            ? `UPDATE "spacecraft" SET "${current}" = "${max}" WHERE "id" = ANY($1)`
            : `UPDATE "spacecraft" SET "${current}" = LEAST($2::int, "${max}") WHERE "id" = ANY($1)`,
          input.value === 'max' ? [ids] : [ids, input.value],
        );
      return { charged: ids.length, skipped: rows.length - ids.length };
    });
    const skippedText = skipped ? `; ${skipped} übersprungen, weil das System fehlt` : '';
    return {
      message: `${charged} Spacecraft für ${CHARGE_LABELS[input.target]} mit Wert ${input.value} aufgeladen${skippedText}`,
      count: charged,
    };
  }

  /** STU `CommodityCheat`: credits commodities within the target's free storage. */
  async creditCommodity(input: AdminCreditCommodityRequestDto): Promise<AdminScriptResultDto> {
    const commodity = this.gameData.getCommodity(input.commodityId);
    if (!commodity) throw new BadRequestException('Unbekannte Ware');
    const credited = await this.dataSource.transaction((manager) =>
      input.target === 'COLONY'
        ? this.creditColony(manager, input.targetId, input.commodityId, input.amount)
        : this.creditSpacecraft(manager, input.targetId, input.commodityId, input.amount),
    );
    const target = input.target === 'COLONY' ? 'Kolonie' : 'Spacecraft';
    const capped = credited < input.amount ? ` (von ${input.amount}, Lager voll)` : '';
    return {
      message: `${credited} ${commodity.name} gutgeschrieben: ${target} ${input.targetId}${capped}`,
      count: credited,
    };
  }

  /** Unlike STU, never beyond the ship's crew quarters. */
  private async createSpacecraftCrew(id: number, amount: number): Promise<AdminScriptResultDto> {
    const { ship, created } = await this.dataSource.transaction(async (manager) => {
      const ship = await manager.findOne(Spacecraft, { where: { id }, lock: writeLock });
      if (!ship) throw new NotFoundException('Spacecraft nicht gefunden');
      const assigned = await manager.count(CrewAssignment, { where: { spacecraftId: id } });
      const created = Math.max(0, Math.min(amount, ship.crewMax - assigned));
      const rollSpecies = await loadCrewSpeciesRoller(manager, ship.userId);
      for (let index = 0; index < created; index += 1) {
        const crew = await manager.save(
          manager.create(Crew, {
            userId: ship.userId,
            type: CrewType.CREWMAN,
            ...rollSpecies(),
            name: `Crew ${ship.id}-${assigned + index + 1}`,
          }),
        );
        await manager.save(
          manager.create(CrewAssignment, {
            crewId: crew.id,
            userId: ship.userId,
            colonyId: null,
            spacecraftId: id,
            slot: null,
          }),
        );
      }
      await manager.update(Spacecraft, id, { crew: assigned + created });
      await staffCrewPositions(manager, this.gameData, [id]);
      return { ship, created };
    });
    const capped = created < amount ? ` (von ${amount}, Quartiere voll)` : '';
    return { message: `${created} Crewmitglieder auf ${ship.name} erstellt${capped}`, count: created };
  }

  private handlerResult(message: string | void): AdminScriptResultDto {
    const text = message || 'Ausgeführt';
    return { message: text, count: Number.parseInt(text, 10) || 0 };
  }

  private async findBbCodes(manager: EntityManager, lock = false): Promise<AdminBbCodeFindingDto[]> {
    const lockClause = lock ? ' FOR UPDATE' : '';
    const findings: AdminBbCodeFindingDto[] = [];
    for (const [target, table, noun] of [
      ['SPACECRAFT', 'spacecraft', 'Schiffsname'],
      ['FLEET', 'fleets', 'Flottenname'],
    ] as const) {
      const rows = (await manager.query(
        `SELECT "id", "name" FROM "${table}" WHERE "name" LIKE '%[%' ORDER BY "id"${lockClause}`,
      )) as Array<{ id: number; name: string }>;
      for (const row of rows) {
        const after = cleanShipNameBbCode(row.name, noun);
        if (after !== null) findings.push({ target, id: row.id, before: row.name, after });
      }
    }
    const users = (await manager.query(
      `SELECT "id", "displayNameMarkup" FROM "users" WHERE "displayNameMarkup" IS NOT NULL ORDER BY "id"${lockClause}`,
    )) as Array<{ id: number; displayNameMarkup: string }>;
    for (const user of users)
      if (!isValidPlayerNameMarkup(user.displayNameMarkup))
        findings.push({ target: 'PLAYER_NAME', id: user.id, before: user.displayNameMarkup, after: null });
    return findings;
  }

  private async findCrewUsage(manager: EntityManager, lock = false): Promise<AdminCrewUsageFindingDto[]> {
    const classes = new Map<number, ShipClassDef>();
    const findings: AdminCrewUsageFindingDto[] = [];
    let lastId = 0;
    for (;;) {
      // Same population as the spacecraft corrector: finished player ships built from a buildplan.
      const rows = (await manager.query(
        `SELECT s."id", s."name", s."userId", s."shipClassId", s."crewRequired" FROM "spacecraft" s
           JOIN "users" u ON u."id" = s."userId"
          WHERE NOT u."isNpc" AND s."buildPlanId" IS NOT NULL
            AND s."status" NOT IN ('DESTROYED', 'UNDER_CONSTRUCTION') AND s."id" > $1
          ORDER BY s."id" LIMIT $2${lock ? ' FOR UPDATE OF s' : ''}`,
        [lastId, BATCH_SIZE],
      )) as Array<{ id: number; name: string; userId: number; shipClassId: number; crewRequired: number }>;
      if (rows.length === 0) return findings;
      lastId = rows[rows.length - 1].id;
      for (const row of rows) {
        let shipClass = classes.get(row.shipClassId);
        if (!shipClass) {
          shipClass = await manager.findOneByOrFail(ShipClassDef, { id: row.shipClassId });
          classes.set(row.shipClassId, shipClass);
        }
        const modules = await manager.findBy(SpacecraftModule, { spacecraftId: row.id });
        const after = this.shipyard.installedCrewRequired(shipClass, modules);
        if (after !== row.crewRequired)
          findings.push({ spacecraftId: row.id, name: row.name, userId: row.userId, before: row.crewRequired, after });
      }
    }
  }

  private async creditColony(manager: EntityManager, id: number, commodityId: number, amount: number) {
    const colony = await manager.findOne(Colony, { where: { id }, lock: writeLock });
    if (!colony) throw new NotFoundException('Kolonie nicht gefunden');
    if (colony.userId == null || colony.isAbandoned)
      throw new BadRequestException('Die Kolonie gehört keinem Spieler');
    const hydrated = await manager.findOneOrFail(Colony, {
      where: { id },
      relations: ['stats', 'changeable', 'celestialObject', 'systemField'],
    });
    Object.assign(colony, {
      stats: hydrated.stats,
      changeable: hydrated.changeable,
      celestialObject: hydrated.celestialObject,
      systemField: hydrated.systemField,
    });
    colony.fields = await manager.find(ColonyField, { where: { colonyId: id }, order: { id: 'ASC' } });
    const max = this.colonyStats.calculateSummary(colony).effectiveStorageMax;
    return this.colonyStorage.upperStorage(colony, commodityId, amount, max, manager);
  }

  private async creditSpacecraft(manager: EntityManager, id: number, commodityId: number, amount: number) {
    const ship = await manager.findOne(Spacecraft, { where: { id }, lock: writeLock });
    if (!ship) throw new NotFoundException('Spacecraft nicht gefunden');
    const rows = await manager.find(CargoItem, { where: { spacecraftId: id }, lock: writeLock });
    const used = rows.reduce((sum, row) => sum + Math.max(0, row.amount), 0);
    const credited = Math.max(0, Math.min(amount, ship.cargoMax - used));
    if (credited === 0) return 0;
    const row =
      rows.find((item) => item.commodityId === commodityId) ??
      manager.create(CargoItem, { spacecraftId: id, commodityId, amount: 0 });
    row.amount += credited;
    await manager.save(row);
    await manager.update(Spacecraft, id, { cargoUsed: used + credited });
    return credited;
  }
}
