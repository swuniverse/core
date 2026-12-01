import { hangarStartLockReason } from './hangar-start-lock';

describe('hangarStartLockReason', () => {
  it('locks the start while the colony has less crew than the hull needs', () => {
    expect(hangarStartLockReason({ crewAvailable: 0, crewRequired: 1 })).toBe('Nicht genug ausgebildete Crew: benötigt 1, vorhanden 0');
    expect(hangarStartLockReason({ crewAvailable: 4, crewRequired: 5 })).toContain('benötigt 5, vorhanden 4');
  });

  it('allows the start with exactly enough crew and for hulls without crew', () => {
    expect(hangarStartLockReason({ crewAvailable: 1, crewRequired: 1 })).toBeNull();
    expect(hangarStartLockReason({ crewAvailable: 0, crewRequired: 0 })).toBeNull();
  });

  it('keeps the colony ship reason first', () => {
    expect(hangarStartLockReason({ colonizerLockReason: 'Es gibt schon ein Kolonieschiff', crewAvailable: 0, crewRequired: 1 })).toBe(
      'Es gibt schon ein Kolonieschiff',
    );
  });
});
