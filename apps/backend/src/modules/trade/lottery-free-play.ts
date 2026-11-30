import { type EntityManager } from 'typeorm';
import { User } from '../auth/user.entity';
import { DEFAULT_GAME_TIMEZONE } from '../tick/maintenance.service';
import { LotteryFreePlay } from './entities/lottery-free-play.entity';
import { LotteryTicket } from './entities/lottery-ticket.entity';
import { huttPost } from './trade-deal.service';

/** Order 66 of the Hutt Cartel, sent with the first free Sabacc card. */
export const HUTT_FREE_PLAY_MESSAGE =
  'Willst du nicht dein Glück beim Sabacc versuchen? Oder hast du etwa Angst, ein paar Credits zu verlieren? Sei kein feiger Gungan und zeig ein bisschen Mut! Setz dich zu uns an den Tisch und misch die Karten. Wer weiß, vielleicht ist das Glück ja auf deiner Seite! Die erste Runde geht auf mich!';

/** Calendar month `YYYY.MM` in the game time zone. */
export function lotteryPeriod(date: Date, timezone = process.env.GAME_TIMEZONE?.trim() || DEFAULT_GAME_TIMEZONE): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit' }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value;
  return `${value('year')}.${value('month')}`;
}

/**
 * Hands out the free Sabacc card once per player when they get their first
 * license at the Hutt post. Returns whether a card was granted.
 */
export async function grantHuttFreePlay(manager: EntityManager, userId: number, tradePostId: number, now: Date): Promise<boolean> {
  const post = await huttPost(manager);
  if (!post || post.id !== tradePostId) return false;
  const user = await manager.findOneBy(User, { id: userId });
  if (!user || user.isNpc) return false;
  const period = lotteryPeriod(now);
  const inserted = await manager
    .createQueryBuilder()
    .insert()
    .into(LotteryFreePlay)
    .values({ userId, period })
    .orIgnore()
    .returning('"userId"')
    .execute();
  if (!(inserted.raw as unknown[]).length) return false;
  await manager.insert(LotteryTicket, { userId, period, isWinner: null });
  return true;
}
