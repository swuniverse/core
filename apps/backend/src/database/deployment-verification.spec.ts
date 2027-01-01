import { compareDeploymentState } from './deployment-verification';

describe('compareDeploymentState', () => {
  const hull = { id: 1, spacecraftId: 7, moduleType: 'Matrix-Panzerung' };
  const scanner = { id: 2, spacecraftId: 7, moduleType: 'Standard-Scanner' };
  const cargo = { id: 3, spacecraftId: 7, moduleType: 'Standard-Frachtraum' };
  const before = { spacecraft_modules: [hull, scanner, cargo] };

  it('accepts replacing and removing modules nobody could build', () => {
    expect(() => compareDeploymentState(before, {
      spacecraft_modules: [hull, { ...scanner, moduleType: 'Sensorphalanx' }],
    })).not.toThrow();
  });

  it.each([
    ['a lost buildable module', [scanner]],
    ['a changed buildable module', [{ ...hull, moduleType: 'Beskar-Panzerung' }]],
    ['an additional module', [hull, { ...hull, id: 4 }]],
  ])('still rejects %s', (_name, rows) => {
    expect(() => compareDeploymentState(before, { spacecraft_modules: rows })).toThrow('spacecraft_modules');
  });
});
