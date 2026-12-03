import { WsEventType } from '@swuniverse/shared';
import type { DatabaseCompletionService } from './database-completion.service';
import { DatabaseDiscoveryListener } from './database-discovery.listener';
import type { GameGateway } from '../websocket/game.gateway';

describe('DatabaseDiscoveryListener', () => {
  const gateway = { emitToUser: jest.fn() };
  const completion = { checkCompletion: jest.fn().mockResolvedValue([]) };
  const listener = new DatabaseDiscoveryListener(
    { notify: null },
    gateway as unknown as GameGateway,
    completion as unknown as DatabaseCompletionService,
  );
  beforeEach(() => jest.clearAllMocks());

  it('notifies RPG ship entries without an award check', async () => {
    await listener.onDiscovered({ userId: 7, category: 'RPG_SHIPS', name: 'Executor', prestige: 100 });

    expect(gateway.emitToUser).toHaveBeenCalledWith(7, WsEventType.DATABASE_ENTRY_DISCOVERED, {
      category: 'RPG_SHIPS',
      name: 'Executor',
      prestige: 100,
      text: 'Neuer Datenbankeintrag: Executor (+100 Ansehen)',
    });
    expect(completion.checkCompletion).not.toHaveBeenCalled();
  });

  it('checks the award of award categories', async () => {
    await listener.onDiscovered({ userId: 7, category: 'TRADE_POSTS', name: 'Mos Eisley', prestige: 5 });

    expect(completion.checkCompletion).toHaveBeenCalledWith(7, 'TRADE_POSTS', undefined);
  });
});
