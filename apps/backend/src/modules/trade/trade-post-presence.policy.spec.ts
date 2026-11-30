import { TradePostPresencePolicy } from './trade-post-presence.policy';

const IDLE = 'IDLE';

describe('TradePostPresencePolicy', () => {
  const policy = new TradePostPresencePolicy();
  const post = { locationId: 12, stationId: 40 };
  const ship = {
    userId: 7,
    locationId: 12,
    status: IDLE,
    runtimeSystems: {},
    dockedAtId: 40,
  };

  it('accepts an owned ship docked at the post station', () => {
    expect(policy.isAt(ship, post, 7)).toBe(true);
  });

  it.each<[Parameters<TradePostPresencePolicy['isAt']>[0], string]>([
    [{ ...ship, userId: 8 }, 'foreign ship'],
    [{ ...ship, locationId: 13 }, 'different location'],
    [{ ...ship, dockedAtId: null }, 'undocked ship'],
    [{ ...ship, dockedAtId: 41 }, 'ship docked elsewhere'],
    [
      { ...ship, runtimeSystems: { WARPDRIVE: { active: true, cooldown: 0, integrity: 100 } } },
      'ship in hyperspace',
    ],
    [{ ...ship, runtimeSystems: { CLOAK: { active: true, cooldown: 0, integrity: 100 } } }, 'cloaked ship'],
  ])('rejects a %s', (candidate) => {
    expect(policy.isAt(candidate, post, 7)).toBe(false);
  });

  it.each<[Parameters<TradePostPresencePolicy['reason']>[0], string]>([
    [{ ...ship, userId: 8 }, 'Das Schiff gehört nicht dir'],
    [{ ...ship, locationId: 13 }, 'Das Schiff befindet sich nicht am Handelsposten'],
    [{ ...ship, dockedAtId: null }, 'Das Schiff muss am Handelsposten angedockt sein'],
    [{ ...ship, dockedAtId: 41 }, 'Das Schiff muss am Handelsposten angedockt sein'],
    [
      { ...ship, runtimeSystems: { WARPDRIVE: { active: true, cooldown: 0, integrity: 100 } } },
      'Der Hyperantrieb ist aktiv',
    ],
    [{ ...ship, runtimeSystems: { CLOAK: { active: true, cooldown: 0, integrity: 100 } } }, 'Die Tarnung ist aktiv'],
  ])('explains the rejection of %#', (candidate, reason) => {
    expect(policy.reason(candidate, post, 7)).toBe(reason);
    expect(policy.reason(ship, post, 7)).toBeNull();
  });

  it('accepts an undocked ship at an abandoned post without station', () => {
    expect(policy.isAt({ ...ship, dockedAtId: null }, { locationId: 12, stationId: null }, 7)).toBe(true);
  });
});
