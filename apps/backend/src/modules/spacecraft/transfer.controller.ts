import { Body, Controller, Get, Post, Query, Request, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, Max, Min, ValidateIf, ValidateNested } from 'class-validator';
import { SPACECRAFT_CREW_POSITIONS, type SpacecraftCrewPosition, type TransferEntityType, type TransferType } from '@swuniverse/shared';
import { RequiresGameAccess } from '../game-status/game-status.guard';
import { CrewTransferService } from './crew-transfer.service';

const ENTITY_TYPES = ['SHIP', 'COLONY'] as const;
const TRANSFER_TYPES = ['CREW'] as const;
const toBoolean = ({ value }: { value: unknown }) => value === true || value === 'true';

class TransferEntityRef {
  @IsIn(ENTITY_TYPES) type: TransferEntityType;
  @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) id: number;
}

class SelectedCrewman {
  @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) crewId: number;
  @ValidateIf((_, value) => value !== null) @IsIn(SPACECRAFT_CREW_POSITIONS) slot: SpacecraftCrewPosition | null;
}

class TransferRequest {
  @ValidateNested() @Type(() => TransferEntityRef) source: TransferEntityRef;
  @ValidateNested() @Type(() => TransferEntityRef) target: TransferEntityRef;
  @IsBoolean() isUnload: boolean;
  @IsIn(TRANSFER_TYPES) transferType: TransferType;
  @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) amount: number;
  @IsOptional() @IsArray() @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => SelectedCrewman)
  crew?: SelectedCrewman[];
}

class TransferQuoteQuery {
  @IsIn(ENTITY_TYPES) sourceType: TransferEntityType;
  @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) sourceId: number;
  @IsIn(ENTITY_TYPES) targetType: TransferEntityType;
  @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) targetId: number;
  @Transform(toBoolean) @IsBoolean() isUnload: boolean;
  @IsIn(TRANSFER_TYPES) transferType: TransferType;
}

/** STU `B_TRANSFER` / `SHOW_TRANSFER`: one transfer action for every source, target and type. */
@Controller('transfer')
@RequiresGameAccess()
@UseGuards(AuthGuard('jwt'))
export class TransferController {
  constructor(private readonly crew: CrewTransferService) {}

  @Get('quote')
  quote(@Request() req: { user: { sub: number } }, @Query() query: TransferQuoteQuery) {
    return this.crew.quote(req.user.sub, {
      source: { type: query.sourceType, id: query.sourceId },
      target: { type: query.targetType, id: query.targetId },
      isUnload: query.isUnload,
      transferType: query.transferType,
    });
  }

  @Post()
  transfer(@Request() req: { user: { sub: number } }, @Body() body: TransferRequest) {
    return this.crew.transfer(req.user.sub, body);
  }
}
