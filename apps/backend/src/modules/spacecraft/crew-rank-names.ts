import { In, type EntityManager } from 'typeorm';
import { CrewRank, crewRankDefinition } from './crew-expertise';
import { UserCrewRank } from './entities/user-crew-rank.entity';

export type CrewRankName = (userId: number, rank: CrewRank) => string;

/** STU `UserCrewRankRepository::getRankName`: the owner's own name for a rank, else the default label. */
export async function loadCrewRankNames(manager: EntityManager, userIds: number[]): Promise<CrewRankName> {
  const rows = userIds.length
    ? await manager.find(UserCrewRank, { where: { userId: In([...new Set(userIds)]) } })
    : [];
  const names = new Map(rows.map((row) => [`${row.userId}:${row.rank}`, row.name]));
  return (userId, rank) => names.get(`${userId}:${rank}`) ?? crewRankDefinition(rank).label;
}
