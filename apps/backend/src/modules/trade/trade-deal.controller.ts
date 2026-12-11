import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post, Put, Request, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { AdminTradeDealInput, LotteryWinnerBuildplanDto } from '@swuniverse/shared';
import { AdminGuard } from '../auth/admin.guard';
import { RequiresGameAccess } from '../game-status/game-status.guard';
import { TradeDealAdminService } from './trade-deal-admin.service';
import { TradeDealService } from './trade-deal.service';
import { TradeLotteryService } from './trade-lottery.service';
import { TradeAuctionService } from './trade-auction.service';
import { TradeFactionShopService } from './trade-faction-shop.service';
import { DroidMarketService } from './droid-market.service';
import { PrisonerOfferService } from './prisoner-offer.service';

@Controller('trade/deals')
@RequiresGameAccess()
@UseGuards(AuthGuard('jwt'))
export class TradeDealController {
  constructor(
    private readonly deals: TradeDealService,
    private readonly auctions: TradeAuctionService,
  ) {}

  @Get()
  list(@Request() req: { user: { sub: number } }) {
    return this.deals.list(req.user.sub);
  }

  @Post(':id/take')
  take(
    @Param('id', ParseIntPipe) id: number,
    @Request() req: { user: { sub: number } },
    @Body('amount') amount: number,
    @Body('payWith') payWith?: string,
  ) {
    return this.deals.take(id, req.user.sub, amount, new Date(), payWith === 'CREDITS' ? 'CREDITS' : 'PRESTIGE');
  }

  @Post(':id/bid')
  bid(
    @Param('id', ParseIntPipe) id: number,
    @Request() req: { user: { sub: number } },
    @Body('maxAmount') maxAmount: number,
  ) {
    return this.auctions.bid(id, req.user.sub, maxAmount);
  }

  @Post(':id/claim')
  claim(@Param('id', ParseIntPipe) id: number, @Request() req: { user: { sub: number } }) {
    return this.auctions.claim(id, req.user.sub);
  }
}

@Controller('admin/trade/deals')
@UseGuards(AuthGuard('jwt'), AdminGuard)
export class AdminTradeDealController {
  constructor(private readonly deals: TradeDealAdminService) {}

  @Get()
  list() {
    return this.deals.list();
  }

  @Post()
  create(@Body() input: AdminTradeDealInput) {
    return this.deals.create(input);
  }

  @Put(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() input: AdminTradeDealInput) {
    return this.deals.update(id, input);
  }

  @Post(':id/end')
  end(@Param('id', ParseIntPipe) id: number) {
    return this.deals.end(id);
  }
}

@Controller('trade/lottery')
@RequiresGameAccess()
@UseGuards(AuthGuard('jwt'))
export class TradeLotteryController {
  constructor(private readonly lottery: TradeLotteryService) {}

  @Get()
  overview(@Request() req: { user: { sub: number } }) {
    return this.lottery.overview(req.user.sub);
  }

  @Post('tickets')
  buy(@Request() req: { user: { sub: number } }, @Body('amount') amount: number) {
    return this.lottery.buy(req.user.sub, amount);
  }
}

@Controller('admin/trade/lottery-buildplans')
@UseGuards(AuthGuard('jwt'), AdminGuard)
export class AdminTradeLotteryController {
  constructor(private readonly lottery: TradeLotteryService) {}

  @Get()
  list() {
    return this.lottery.listWinnerBuildplans();
  }

  @Post()
  add(@Body() input: Omit<LotteryWinnerBuildplanDto, 'id'>) {
    return this.lottery.addWinnerBuildplan(input);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.lottery.removeWinnerBuildplan(id);
  }
}

@Controller('trade/prisoner-offers')
@RequiresGameAccess()
@UseGuards(AuthGuard('jwt'))
export class PrisonerOfferController {
  constructor(private readonly offers: PrisonerOfferService) {}

  @Get()
  list(@Request() req: { user: { sub: number } }) {
    return this.offers.list(req.user.sub);
  }

  @Post(':postId/redeem')
  redeem(@Param('postId', ParseIntPipe) postId: number, @Request() req: { user: { sub: number } }) {
    return this.offers.redeem(req.user.sub, postId);
  }
}

@Controller('trade/droid-market')
@RequiresGameAccess()
@UseGuards(AuthGuard('jwt'))
export class DroidMarketController {
  constructor(private readonly market: DroidMarketService) {}

  @Get()
  overview(@Request() req: { user: { sub: number } }) {
    return this.market.overview(req.user.sub);
  }

  @Post(':id/bid')
  bid(@Param('id', ParseIntPipe) id: number, @Request() req: { user: { sub: number } }, @Body('amount') amount: number) {
    return this.market.bid(id, req.user.sub, amount);
  }
}

@Controller('trade/faction-shop')
@RequiresGameAccess()
@UseGuards(AuthGuard('jwt'))
export class TradeFactionShopController {
  constructor(private readonly shop: TradeFactionShopService) {}

  @Get()
  list(@Request() req: { user: { sub: number } }) {
    return this.shop.list(req.user.sub);
  }

  @Post(':postId/ships/:key/buy')
  buy(
    @Param('postId', ParseIntPipe) postId: number,
    @Param('key') key: string,
    @Request() req: { user: { sub: number } },
    @Body('payWith') payWith?: string,
  ) {
    return this.shop.buy(req.user.sub, postId, key, new Date(), payWith === 'CREDITS' ? 'CREDITS' : 'PRESTIGE');
  }
}
