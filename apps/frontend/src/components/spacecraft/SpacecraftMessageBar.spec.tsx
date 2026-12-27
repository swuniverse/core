import { render } from '@testing-library/react';
import { vi } from 'vitest';
import { SpacecraftMessageBar, spacecraftEventToast } from './SpacecraftMessageBar';

vi.mock('../../hooks/use-socket', () => ({ useSocket: vi.fn() }));
vi.mock('../Toast', () => ({ useToast: () => ({ info: vi.fn(), warning: vi.fn() }) }));

describe('SpacecraftMessageBar', () => {
  it('maps field effect severity to the visible toast style', () => {
    const toast = { info: vi.fn(), warning: vi.fn(), error: vi.fn() };
    spacecraftEventToast(toast, { shipId: 4, type: 'FIELD_EFFECT', severity: 'WARNING', detail: 'Energieleck' }, 4);
    expect(toast.warning).toHaveBeenCalledWith('Energieleck');
    spacecraftEventToast(toast, { shipId: 4, type: 'FIELD_EFFECT', severity: 'SUCCESS', detail: 'Regeneration' }, 4);
    expect(toast.info).toHaveBeenCalledWith('Regeneration');
  });

  it('does not show an info toast for a saved reactor distribution', () => {
    const toast = { info: vi.fn(), warning: vi.fn(), error: vi.fn() };
    spacecraftEventToast(toast, { shipId: 4, type: 'REACTOR_ADJUSTED', detail: 'Verteilung gespeichert' }, 4);
    expect(toast.info).not.toHaveBeenCalled();
  });

  it('mounts the ship message listener', () => {
    render(<SpacecraftMessageBar shipId={4} />);
  });
});
