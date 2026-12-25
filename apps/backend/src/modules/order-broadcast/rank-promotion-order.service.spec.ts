import { RankPromotionOrderService, rankPromotionMessage } from './rank-promotion-order.service';

describe('RankPromotionOrderService', () => {
  it('sends Order 66 to the promoted player', async () => {
    let listener: (info: { userId: number; rank: { name: string }; manager: unknown }) => Promise<void> = async () => undefined;
    const prestige = { registerPromotionListener: jest.fn((fn) => { listener = fn; }) };
    const orders = { send: jest.fn().mockResolvedValue({}) };
    new RankPromotionOrderService(prestige as never, orders as never).onModuleInit();

    const manager = {};
    await listener({ userId: 7, rank: { name: 'Commander' }, manager });

    expect(orders.send).toHaveBeenCalledWith(
      'Ihre Leistungen sind beeindruckend. Sie wurden daher zum Commander befördert.',
      7,
      null,
      null,
      manager,
    );
    expect(rankPromotionMessage('Regent')).toContain('zum Regent befördert');
  });
});
