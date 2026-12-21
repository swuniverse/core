import { MessageTargetKind } from '@swuniverse/shared';
import { CartographyArrivalConsequence } from './cartography-arrival-consequence';

describe('CartographyArrivalConsequence', () => {
  const systems = {
    ASTROMETRY_LAB: { active: true, integrity: 100 },
    SHORT_RANGE_SENSORS: { active: true, integrity: 100 },
    LONG_RANGE_SENSORS: { active: true, integrity: 100 },
  };

  function setup() {
    const messaging = { sendSystem: jest.fn(async () => undefined) };
    const consequence = new CartographyArrivalConsequence(
      { claimArrived: jest.fn(async () => ({ claimed: true, completed: false })) } as never,
      { enhanceSpacecraft: jest.fn(async () => undefined) } as never,
      { change: jest.fn(async () => undefined) } as never,
      messaging as never,
      { initialize: () => systems } as never,
    );
    return { consequence, messaging };
  }

  it('names the ship and the sector with the system name like STU getSectorString', async () => {
    const { consequence, messaging } = setup();
    const manager = { findOneBy: jest.fn(async () => ({ id: 42, name: 'Kessel' })) };
    await consequence.onEnterField(
      { id: 1, userId: 11, name: 'Ebon Hawk' } as never,
      { id: 7, starSystemId: 42, sx: 1, sy: 3 } as never,
      [],
      { manager } as never,
    );
    expect(messaging.sendSystem).toHaveBeenCalledWith(
      11,
      'Die Ebon Hawk hat einen Messpunkt der Systemkartographie erreicht: 1|3 (Kessel-System).',
      'cartography-measurement:11:42:7',
      undefined,
      { kind: MessageTargetKind.SPACECRAFT, id: 1 },
      false,
      { manager },
    );
  });

  it('gives only the coordinates in open space', async () => {
    const { consequence, messaging } = setup();
    await consequence.onEnterField(
      { id: 1, userId: 11, name: 'Ebon Hawk' } as never,
      { id: 8, regionId: 5, cx: 3, cy: 1 } as never,
      [],
    );
    expect(messaging.sendSystem).toHaveBeenCalledWith(
      11,
      'Die Ebon Hawk hat einen Messpunkt der Regionskartographie erreicht: 3|1.',
      'cartography-region-measurement:11:5:8',
      undefined,
      { kind: MessageTargetKind.SPACECRAFT, id: 1 },
      false,
      undefined,
    );
  });
});
