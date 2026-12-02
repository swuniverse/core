import type { Faction } from '../auth/index.js';

export interface SaveRpgPlotDto {
  title: string;
  description: string;
}

export interface RpgPlotMemberDto {
  userId: number;
  username: string;
  avatar: string | null;
  faction: Faction | null;
  joinedAt: string;
}

export interface RpgPlotDto {
  id: number;
  title: string;
  description: string;
  creatorId: number;
  creatorName: string;
  startedAt: string;
  endedAt: string | null;
  /** Non-deleted HoloNet posts assigned to the plot. */
  postCount: number;
  members: RpgPlotMemberDto[];
}

export interface RpgPlotListDto {
  data: RpgPlotDto[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}
