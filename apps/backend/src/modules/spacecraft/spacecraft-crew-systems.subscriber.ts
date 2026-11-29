import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntitySubscriberInterface, type UpdateEvent } from 'typeorm';
import { User } from '../auth/user.entity';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { Spacecraft } from './entities/spacecraft.entity';
import { allSystemsOff, isCrewlessShip, basicSystemsOn } from './spacecraft-crew-systems';

/**
 * Crew rule for every path that changes `crew`: a ship that needs crew but has none has all
 * systems off; the first crew aboard switches the basic systems on (life support, computer, reactor, EPS, impulse), everything else stays manual.
 */
@Injectable()
export class SpacecraftCrewSystemsSubscriber implements EntitySubscriberInterface<Spacecraft> {
  constructor(@InjectDataSource() dataSource: DataSource) {
    dataSource.subscribers.push(this);
  }

  listenTo() {
    return Spacecraft;
  }

  async beforeUpdate(event: UpdateEvent<Spacecraft>): Promise<void> {
    const ship = event.entity as Spacecraft | undefined;
    const before = event.databaseEntity;
    if (!ship || !before || typeof ship.crew !== 'number' || ship.crew === before.crew) return;
    if (ship.crew > 0 && before.crew <= 0) {
      const next = basicSystemsOn(ship.runtimeSystems);
      if (next) ship.runtimeSystems = next;
    } else if (ship.crew <= 0 && before.crew > 0) {
      const shipClass = await event.manager.findOne(ShipClassDef, { where: { id: ship.shipClassId ?? before.shipClassId }, select: { id: true, key: true } });
      if (!isCrewlessShip(ship, shipClass?.key)) return;
      if (await event.manager.existsBy(User, { id: ship.userId ?? before.userId, isNpc: true })) return;
      const next = allSystemsOff(ship.runtimeSystems);
      if (next) ship.runtimeSystems = next;
    }
  }
}
