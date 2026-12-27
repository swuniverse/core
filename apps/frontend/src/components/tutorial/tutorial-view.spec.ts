import { tutorialViewForPath } from './tutorial-view';

describe('tutorialViewForPath', () => {
  it.each([
    ['/', 'maindesk'],
    ['/colonies', 'colony'],
    ['/spacecraft', 'spacecraft'],
    ['/spacecraft/12', 'ship'],
    ['/research/tree', 'research'],
    ['/database', 'database'],
    ['/database/systems/4', null],
    ['/alliances/list', 'alliances'],
    ['/alliances/7', 'alliances'],
    ['/alliances/new', null],
    ['/alliances/7/forum', null],
    ['/missions', null],
    ['/settings', null],
  ])('%s → %s', (path, view) => expect(tutorialViewForPath(path)).toBe(view));
});
