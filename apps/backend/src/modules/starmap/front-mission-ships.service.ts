import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { NpcKey } from '../auth/npc-account.service';
import { NpcFleetService } from '../npc-fleet/npc-fleet.service';
import { FrontMissionShips } from './front-missions.service';

const REBELS = {
  owner: NpcKey.REBEL_SUPPLY,
  cruiser: 'REBEL_CRUISER_TON_FALK',
  cruisers: ['Entschlossenheit', 'Zuversicht', 'Morgenröte', 'Standhaft'],
  freighter: 'REBEL_FREIGHTER_GR75',
  freighters: ['Dawn Runner', 'Silberstreif', 'Fernweh', 'Glücksstern'],
};
const EMPIRE: typeof REBELS = {
  owner: NpcKey.EMPIRE_SUPPLY,
  cruiser: 'EMPIRE_CRUISER_QUASAR_FIRE',
  cruisers: ['Vigilance', 'Dominion', 'Resolute', 'Imperative'],
  freighter: 'EMPIRE_FREIGHTER_GOZANTI',
  freighters: ['Iron Path', 'Onyx', 'Obsidian', 'Steadfast'],
};
const pick = (names: string[]) => names[Math.floor(Math.random() * names.length)];

@Injectable()
export class FrontMissionShipsService extends FrontMissionShips {
  constructor(private readonly npcFleet: NpcFleetService) {
    super();
  }

  async spawn(
    manager: EntityManager,
    { user, faction, kind, locationId }: Parameters<FrontMissionShips['spawn']>[1],
  ) {
    const [own, enemy] = faction === 1 ? [REBELS, EMPIRE] : [EMPIRE, REBELS];
    const supply = kind === 'SUPPLY';
    const name = pick(supply ? own.cruisers : enemy.freighters);
    const ship = await this.npcFleet.spawnPrivateShip({
      manager,
      // "Niemand" gives nothing away and raises no alert.
      owner: supply ? own.owner : NpcKey.NOONE,
      hullKey: supply ? own.cruiser : enemy.freighter,
      name: supply ? name : 'Unbekanntes Schiff',
      locationId,
      visibleTo: user,
      standardPlan: false,
    });
    return { id: ship.id, targetName: name };
  }

  remove(shipId: number, user: number) {
    return this.npcFleet.removePrivateShip(shipId, user);
  }
}
