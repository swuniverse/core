import type { SpacecraftCrewManagementMemberDto, SpacecraftCrewPosition } from '@swuniverse/shared';
import type { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { CrewRank, nextPromotableRank } from './crew-expertise';
import type { CrewRankName } from './crew-rank-names';
import { crewPortraitUrl } from './crew-species';

/** A crew card (STU crew assignment): needs `crew.species` and `crew.skills` loaded. */
export function crewManagementMember(assignment: CrewAssignment, rankName: CrewRankName, userId: number): SpacecraftCrewManagementMemberDto {
  const rank = assignment.crew.rank ?? CrewRank.CADET;
  const expertise = (assignment.crew.skills ?? []).map((skill) => ({
    position: skill.position as SpacecraftCrewPosition,
    amount: skill.expertise,
  }));
  const promotion = nextPromotableRank(rank, Math.max(0, ...expertise.map((skill) => skill.amount)));
  return {
    id: assignment.crewId,
    name: assignment.crew.name,
    type: assignment.crew.type as SpacecraftCrewPosition,
    gender: assignment.crew.gender as SpacecraftCrewManagementMemberDto['gender'],
    position: assignment.slot as SpacecraftCrewPosition | null,
    rank,
    rankLabel: rankName(userId, rank),
    speciesLabel: assignment.crew.species?.name ?? '',
    portraitUrl: crewPortraitUrl(assignment.crew, assignment.slot),
    expertise,
    promotion: promotion ? { rank: promotion.rank, label: rankName(userId, promotion.rank) } : null,
  };
}
