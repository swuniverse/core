import { releaseTractorBeam, tractorReleaseNotice } from './tractor-beam-release';
import type { Spacecraft } from './entities/spacecraft.entity';

describe('tractor beam release (STU TractorBeamShipSystem::deactivate)', () => {
  it('clears the held ship and switches the beam off', () => {
    const puller = {
      tractoredShipId: 7,
      tractoredShip: { id: 7 },
      runtimeSystems: { TRACTOR_BEAM: { active: true, integrity: 100 }, SHIELDS: { active: true, integrity: 100 } },
    } as unknown as Spacecraft;

    releaseTractorBeam(puller);

    expect(puller.tractoredShipId).toBeNull();
    expect(puller.tractoredShip).toBeNull();
    expect(puller.runtimeSystems).toMatchObject({
      TRACTOR_BEAM: { active: false, integrity: 100 },
      SHIELDS: { active: true },
    });
  });

  it('reports the release from the puller owner to the held ship owner', () => {
    const puller = {
      userId: 1,
      location: { systemField: { sx: 3, sy: 4, starSystem: { name: 'Tatoo' } } },
    } as unknown as Spacecraft;
    const target = { userId: 2, name: 'Falke' } as Spacecraft;

    expect(tractorReleaseNotice(puller, target)).toEqual({
      senderId: 1,
      recipientId: 2,
      body: 'Der auf die Falke gerichtete Traktorstrahl wurde in Sektor 3|4 (Tatoo-System) deaktiviert',
    });
  });
});
