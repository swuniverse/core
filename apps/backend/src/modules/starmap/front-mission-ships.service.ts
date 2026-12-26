import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { NpcKey } from '../auth/npc-account.service';
import { NpcFleetService } from '../npc-fleet/npc-fleet.service';
import { FrontMissionShips } from './front-missions.service';

// Only transports: destroying a warship would earn the attacker Ansehen.
const REBELS = {
  owner: NpcKey.REBEL_SUPPLY,
  supplyCruiser: 'REBEL_CRUISER_TON_FALK',
  transports: ['REBEL_FREIGHTER_HAWK', 'REBEL_FREIGHTER_GR75', 'REBEL_FREIGHTER_BFF1', 'REBEL_COLONIZER_CR90'],
  names: [
    'Entschlossenheit', 'Zuversicht', 'Morgenröte', 'Standhaft', 'Dawn Runner', 'Silberstreif',
    'Fernweh', 'Glücksstern', 'Freier Himmel', 'Letzte Hoffnung', 'Sternenwind', 'Corellias Stolz',
  ],
};
const EMPIRE: typeof REBELS = {
  owner: NpcKey.EMPIRE_SUPPLY,
  supplyCruiser: 'EMPIRE_CRUISER_QUASAR_FIRE',
  transports: [
    'EMPIRE_FREIGHTER_ZETA', 'EMPIRE_FREIGHTER_ETA', 'EMPIRE_FREIGHTER_MOSE', 'EMPIRE_COLONIZER_LAMBDA_SETTLEMENT',
  ],
  names: [
    'Vigilance', 'Dominion', 'Resolute', 'Imperative', 'Iron Path', 'Onyx',
    'Obsidian', 'Steadfast', 'Relentless Duty', 'Vanguard', 'Basilisk', 'Ordnung',
  ],
};
const pick = (list: string[]) => list[Math.floor(Math.random() * list.length)];

@Injectable()
export class FrontMissionShipsService extends FrontMissionShips {
  constructor(private readonly npcFleet: NpcFleetService) {
    super();
  }

  async spawn(
    manager: EntityManager,
    { user, faction, kind, locationId }: Parameters<FrontMissionShips['spawn']>[1],
  ) {
    const supply = kind === 'SUPPLY';
    const side = (faction === 1) === supply ? REBELS : EMPIRE;
    const name = pick(side.names);
    const ship = await this.npcFleet.spawnPrivateShip({
      manager,
      // "Niemand" gives nothing away and raises no alert.
      owner: supply ? side.owner : NpcKey.NOONE,
      hullKey: pick(supply ? [side.supplyCruiser, ...side.transports] : side.transports),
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
