import type { Repository } from 'typeorm';
import { TradePost } from '../trade/entities/trade-post.entity';

/** Neutral ports (e.g. The Roost): no automatic combat takes place on their field. */
export async function isNeutralPortLocation(
  tradePostRepo: Repository<TradePost>,
  locationId: number | null | undefined,
): Promise<boolean> {
  if (locationId == null) return false;
  return tradePostRepo.existsBy({ locationId, isActive: true, isNeutralPort: true });
}
