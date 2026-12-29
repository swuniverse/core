import { loadRealGameData } from '../game-data/testing/real-game-data';
import { CombatAction, CombatEngine } from './combat.engine';

type Engine = CombatEngine & { random: { next(): number } };

const system = () => ({ active: true, integrity: 100, cooldown: 0 });
const ship = (id: number, key: string, category: string, extra = {}) => ({
  id, shipClassId: id, shipClass: { key, category }, hull: 10000, hullMax: 10000, shields: 0, shieldsMax: 10000,
  energy: 100, evadeChance: 0, status: 'IDLE', alertState: 'GREEN',
  runtimeSystems: { SHORT_RANGE_SENSORS: system(), WEAPONS: system(), TORPEDO_BANK: system(), SHIELDS: system() },
  ...extra,
});
const gun = (moduleType: string) => ({
  id: 1, moduleType, category: 'ENERGY_WEAPON', level: 1, integrity: 100, cooldown: 0, isActive: true,
});

/** One round of a single gun against an unarmed target, with a fixed random value. */
async function shoot(moduleType: string, shooterCategory: string, targetCategory: string, roll: number, target = {}) {
  const engine = new CombatEngine(loadRealGameData() as never, { consumeForAttack: async () => null } as never) as Engine;
  engine.random = { next: () => roll } as never;
  const defender = ship(2, 'B', targetCategory, target);
  const { rounds } = await engine.resolveCombat(
    ship(1, 'A', shooterCategory) as never, defender as never, [gun(moduleType)] as never,
    [{ ...gun('Schild'), id: 2, category: 'SHIELDS' }] as never,
  );
  return { log: rounds[0].log, defender };
}
const hits = async (...args: Parameters<typeof shoot>) =>
  (await shoot(...args)).log.some((entry) => entry.action === CombatAction.ENERGY_HIT);

describe('weapons by target size', () => {
  // Normal chance of a corvette against a fighter: 70 % - 3 % for the speed difference.
  it('makes heavy guns of large ships miss fighters and light guns hit them', async () => {
    expect(await hits('Schwerer Turbolaser', 'CORVETTE', 'FIGHTER', 0.4)).toBe(false);
    expect(await hits('Leichter Turbolaser', 'CORVETTE', 'FIGHTER', 0.8)).toBe(true);
    expect(await hits('Ionenkanone', 'CORVETTE', 'FIGHTER', 0.45)).toBe(false);
  });

  it('changes nothing against large ships and for fighters themselves', async () => {
    expect(await hits('Schwerer Turbolaser', 'CORVETTE', 'CRUISER', 0.6)).toBe(true);
    expect(await hits('Leichter Turbolaser', 'CORVETTE', 'CRUISER', 0.8)).toBe(false);
    expect(await hits('Schwerer Turbolaser', 'FIGHTER', 'FIGHTER', 0.6)).toBe(true);
  });

  it('lets fighters shoot each other down faster than their damage against large ships suggests', async () => {
    const against = async (category: string) => 10000 - (await shoot('Leichter Turbolaser', 'FIGHTER', category, 0.5)).defender.hull;
    const large = await against('CORVETTE');
    expect(large).toBe(4); // 15 x 0.26
    expect(await against('FIGHTER')).toBe(10);
  });

  it('gives the ion cannon more damage on shields and little on the hull', async () => {
    const shielded = (await shoot('Ionenkanone', 'CRUISER', 'CRUISER', 0.5, { shields: 10000 })).defender;
    const bare = (await shoot('Ionenkanone', 'CRUISER', 'CRUISER', 0.5)).defender;
    // 18 x 14 = 252 damage, rounded down to 453 on shields (180 %) and to 88 on the hull (35 %).
    expect(10000 - shielded.shields).toBe(453);
    expect(shielded.hull).toBe(10000);
    expect(10000 - bare.hull).toBe(88);
  });

  it('knocks out a system only with an ion hit', async () => {
    const disabled = async (moduleType: string) =>
      (await shoot(moduleType, 'CRUISER', 'CRUISER', 0.2)).log.some((entry) => entry.action === CombatAction.SYSTEM_DISABLED);
    expect(await disabled('Ionenkanone')).toBe(true);
    expect(await disabled('Schwerer Turbolaser')).toBe(false);
  });
});
