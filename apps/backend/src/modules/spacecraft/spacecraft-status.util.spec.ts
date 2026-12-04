import { MessageTargetKind } from '@swuniverse/shared';
import { spacecraftMessageTarget } from './spacecraft-status.util';

describe('spacecraftMessageTarget', () => {
  it('links the recipient to a living spacecraft', () => {
    expect(spacecraftMessageTarget({ id: 7, status: 'IDLE' })).toEqual({
      kind: MessageTargetKind.SPACECRAFT,
      id: 7,
    });
  });

  it('sets no target for a destroyed spacecraft', () => {
    expect(spacecraftMessageTarget({ id: 7, status: 'DESTROYED' })).toBeUndefined();
  });
});
