import { Type } from 'class-transformer';
import { IsIn, IsInt, Max, Min } from 'class-validator';
import type {
  AdminScriptTarget,
  AdminCreateCrewRequestDto,
  AdminCreditCommodityRequestDto,
} from '@swuniverse/shared';

export class AdminCreateCrewRequest implements AdminCreateCrewRequestDto {
  @IsIn(['COLONY', 'SPACECRAFT'])
  target!: AdminScriptTarget;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  targetId!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  amount!: number;
}

export class AdminCreditCommodityRequest implements AdminCreditCommodityRequestDto {
  @IsIn(['COLONY', 'SPACECRAFT'])
  target!: AdminScriptTarget;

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
