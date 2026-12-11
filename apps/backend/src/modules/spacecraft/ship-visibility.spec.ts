import { isHiddenByCloak, isHiddenFromViewer } from './ship-visibility';

const VIEWER = 1;
const FOREIGN = 2;
const CLOAK = { runtimeSystems: { CLOAK: { active: true } } };
const ship = (values: object = {}) => ({ userId: FOREIGN, runtimeSystems: {}, ...values }) as never;

describe('ship visibility', () => {
  it.each([
    ['plain foreign', {}, false, false],
    ['cloaked foreign', CLOAK, true, false],
    ['own cloaked', { ...CLOAK, userId: VIEWER }, false, false],
    ['RPG hidden', { rpgHidden: true }, true, true],
    ['own RPG hidden', { rpgHidden: true, userId: VIEWER }, true, true],
    ['carried', { carriedById: 9 }, true, true],
    ['own carried', { carriedById: 9, userId: VIEWER }, true, true],
    ["another player's private", { privateToUserId: 3 }, true, true],
    ['own private', { privateToUserId: VIEWER }, false, false],
    ["another player's cloaked private", { ...CLOAK, privateToUserId: 3 }, true, true],
    ['cloaked carried', { ...CLOAK, carriedById: 9 }, true, true],
  ])('%s ship: hidden %s, seeing cloaks %s', (_label, values, hidden, hiddenSeeingCloaks) => {
    expect(isHiddenFromViewer(ship(values), VIEWER)).toBe(hidden);
    expect(isHiddenFromViewer(ship(values), VIEWER, { seesCloaks: true })).toBe(hiddenSeeingCloaks);
    expect(isHiddenByCloak(ship(values), VIEWER)).toBe(hidden && !hiddenSeeingCloaks);
  });
});
