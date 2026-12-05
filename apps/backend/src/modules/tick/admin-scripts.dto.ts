import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import type {
  AdminChargeRequestDto,
  AdminChargeTarget,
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

export class AdminChargeRequest implements AdminChargeRequestDto {
  @IsIn(['EPS', 'WARPDRIVE', 'SHIELDS', 'REACTOR', 'BATTERY'])
  target!: AdminChargeTarget;

  @ValidateIf((input: AdminChargeRequest) => input.value !== 'max')
  @IsInt()
  @Min(0)
  @Max(2147483647)
  value!: number | 'max';

  @IsArray()
  @ArrayMaxSize(1000)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(2147483647, { each: true })
  spacecraftIds!: number[];

  @IsArray()
  @ArrayMaxSize(1000)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(2147483647, { each: true })
  userIds!: number[];

  @IsBoolean()
  ships!: boolean;

  @IsBoolean()
  stations!: boolean;
}
