import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AdminGuard } from '../auth/admin.guard';
import { Monitor } from './monitor';
import type { Rules } from './analysis';

type Session = { user: { sub: number } };
const invalid = () => new BadRequestException('Ungültige Eingabe');
function note(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.length > 1000)
    throw invalid();
  return value.trim();
}
@Controller('multi')
@UseGuards(AuthGuard('jwt'))
export class MultiController {
  constructor(private monitor: Monitor) {}
  @Get('household')
  mine(@Request() r: Session) {
    return this.monitor.db.query(
      `SELECT CASE WHEN a=$1 THEN b ELSE a END player,household FROM ma_review WHERE $1 IN(a,b) AND household<>'Kein'`,
      [r.user.sub],
    );
  }
  @Post('household')
  async apply(
    @Request() r: Session,
    @Body() body: { player: number; note: string },
  ) {
    const me = r.user.sub,
      other = body?.player;
    if (!Number.isSafeInteger(other) || other <= 0 || other === me)
      throw invalid();
    const a = Math.min(me, other),
      b = Math.max(me, other);
    await this.monitor.db.transaction(async (db) => {
      await db.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [me]);
      const [recent] = await db.query(
        "SELECT count(*)::int attempts FROM ma_log WHERE actor=$1 AND action='Antrag' AND at>now()-interval '24 hours'",
        [me],
      );
      if (recent.attempts >= 5)
        throw new BadRequestException('Höchstens fünf Anträge pro Tag');
      const rows = await db.query(
        `INSERT INTO ma_review(a,b,household) SELECT $1,$2,'Beantragt' FROM users WHERE id=$3 AND NOT "isNpc"
 ON CONFLICT(a,b) DO UPDATE SET household='Beantragt' WHERE ma_review.household='Kein' RETURNING a`,
        [a, b, other],
      );
      if (!rows.length) throw invalid();
      await db.query(
        "INSERT INTO ma_log(a,b,actor,action,note) VALUES($1,$2,$3,'Antrag',$4)",
        [a, b, me, note(body.note)],
      );
    });
    return { ok: true };
  }
  @Get('admin')
  @UseGuards(AdminGuard)
  report() {
    return this.monitor.report();
  }
  @Get('admin/log')
  @UseGuards(AdminGuard)
  log() {
    return this.monitor.db.query(
      'SELECT * FROM ma_log ORDER BY id DESC LIMIT 200',
    );
  }
  @Get('admin/:a/:b')
  @UseGuards(AdminGuard)
  async details(
    @Param('a', ParseIntPipe) a: number,
    @Param('b', ParseIntPipe) b: number,
  ) {
    if (a >= b) throw invalid();
    const db = this.monitor.db,
      ids = [a, b];
    const events = await db.query(
      `SELECT player,kind,at,round,dense_rank() over(order by browser) AS device, browser IS NULL missing FROM ma_access WHERE player IN ($1,$2) ORDER BY at DESC LIMIT 100`,
      ids,
    );
    const flows = await db.query(
      'SELECT * FROM ma_flow WHERE least(sender,recipient)=$1 AND greatest(sender,recipient)=$2 ORDER BY at DESC LIMIT 100',
      ids,
    );
    const trades = await db.query(
      `SELECT "buyerId","sellerId","wantedAmount","wantedCommodityId","offeredAmount","offeredCommodityId","createdAt" FROM trade_transactions WHERE least("buyerId","sellerId")=$1 AND greatest("buyerId","sellerId")=$2 ORDER BY "createdAt" DESC LIMIT 100`,
      ids,
    );
    const log = await db.query(
      'SELECT * FROM ma_log WHERE a=$1 AND b=$2 ORDER BY id DESC LIMIT 100',
      ids,
    );
    const profiles = await db.query(
      `SELECT u.id,u.username,u.faction,u."createdAt",u."lastActiveAt",g.name alliance FROM users u LEFT JOIN alliance_memberships m ON m."userId"=u.id LEFT JOIN alliances g ON g.id=m."allianceId" WHERE u.id IN ($1,$2) ORDER BY u.id`,
      ids,
    );
    return { events, flows, trades, log, profiles };
  }
  @Post('admin/review')
  @UseGuards(AdminGuard)
  async review(
    @Request() r: Session,
    @Body() body: { a: number; b: number; action: string; note: string },
  ) {
    const { a, b, action } = body ?? {};
    if (
      !Number.isSafeInteger(a) ||
      !Number.isSafeInteger(b) ||
      a <= 0 ||
      a >= b
    )
      throw invalid();
    const household = ['Bestätigt', 'Abgelehnt', 'Kein'].includes(action);
    if (
      !household &&
      ![
        'Offen',
        'Beobachten',
        'Unbedenklich',
        'Abgeschlossen',
        'Notiz',
      ].includes(action)
    )
      throw invalid();
    await this.monitor.db.transaction(async (db) => {
      await db.query(
        'INSERT INTO ma_review(a,b) VALUES($1,$2) ON CONFLICT DO NOTHING',
        [a, b],
      );
      if (action !== 'Notiz')
        await db.query(
          household
            ? 'UPDATE ma_review SET household=$3 WHERE a=$1 AND b=$2'
            : 'UPDATE ma_review SET status=$3 WHERE a=$1 AND b=$2',
          [a, b, action],
        );
      await db.query(
        'INSERT INTO ma_log(a,b,actor,action,note) VALUES($1,$2,$3,$4,$5)',
        [a, b, r.user.sub, action, note(body.note)],
      );
    });
    return { ok: true };
  }
  @Post('admin/settings')
  @UseGuards(AdminGuard)
  async settings(@Request() r: Session, @Body() body: Rules) {
    const {
      enabled,
      days,
      seconds,
      switches,
      alert,
      critical,
      devices,
      economy,
    } = body ?? {};
    if (
      typeof enabled !== 'boolean' ||
      typeof devices !== 'boolean' ||
      typeof economy !== 'boolean' ||
      ![days, seconds, switches, alert, critical].every(
        (n) => Number.isInteger(n) && n >= 1,
      ) ||
      days > 30 ||
      seconds > 3600 ||
      switches > 100 ||
      alert < 16 ||
      critical < 66 ||
      critical <= alert ||
      critical > 100
    )
      throw invalid();
    const rules = {
      enabled,
      days,
      seconds,
      switches,
      alert,
      critical,
      devices,
      economy,
    };
    await this.monitor.db.transaction(async (db) => {
      await db.query(
        'UPDATE ma_config SET enabled=$1,days=$2,seconds=$3,switches=$4,alert=$5,critical=$6,devices=$7,economy=$8',
        Object.values(rules),
      );
      await db.query(
        "INSERT INTO ma_log(actor,action,note) VALUES($1,'Regeln',$2)",
        [r.user.sub, JSON.stringify(rules)],
      );
    });
    this.monitor.setActive(enabled, devices);
    return rules;
  }
}
