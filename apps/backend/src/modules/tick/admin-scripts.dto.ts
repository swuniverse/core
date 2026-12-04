import { Type } from 'class-transformer';
import { IsIn, IsInt, Max, Min } from 'class-validator';
import type {
  AdminCommodityTarget,
  AdminCreateCrewRequestDto,
  AdminCreditCommodityRequestDto,
} from '@swuniverse/shared';

export class AdminCreateCrewRequest implements AdminCreateCrewRequestDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  colonyId!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  amount!: number;
}

export class AdminCreditCommodityRequest implements AdminCreditCommodityRequestDto {
  @IsIn(['COLONY', 'SPACECRAFT'])
  target!: AdminCommodityTarget;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  targetId!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  commodityId!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  amount!: number;
}
