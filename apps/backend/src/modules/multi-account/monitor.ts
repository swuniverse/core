import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { createHmac, randomBytes } from 'node:crypto';
import type { Request } from 'express';
import { assess, candidates, Rules, Signals } from './analysis';

const warn = () =>
  Logger.warn(
    'Multi-Account-Erfassung fehlgeschlagen. Migration und Datenbank prüfen.',
    'MultiAccount',
  );
export function recordFlow(
  db: DataSource,
  sender: number | null,
  recipient: number | null,
  commodity: number,
  amount: number,
  kind = 'Fracht',
) {
  if (!sender || !recipient || sender === recipient) return;
  void Promise.resolve()
    .then(() =>
      db.query(
        'INSERT INTO ma_flow(sender,recipient,commodity,amount,kind) SELECT $1,$2,$3,$4,$5 FROM ma_config WHERE enabled AND economy',
        [sender, recipient, commodity, amount, kind],
      ),
    )
    .catch(warn);
}

@Injectable()
export class Monitor {
  constructor(readonly db: DataSource) {}
  private timer?: ReturnType<typeof setInterval>;
  private active = false;
  private devices = false;
  private key =
    process.env.MULTI_ACCOUNT_SECRET ||
    process.env.JWT_SECRET ||
    randomBytes(32);
  async refresh() {
    try {
      const rules = await this.rules();
      this.setActive(rules.enabled, rules.devices);
      await this.db
        .query(`DELETE FROM ma_access WHERE at<now()-interval '30 days';
 DELETE FROM ma_flow WHERE at<now()-interval '90 days';
 DELETE FROM ma_review r WHERE status='Abgeschlossen' AND household IN ('Kein','Abgelehnt') AND NOT EXISTS(SELECT FROM ma_log l WHERE l.a=r.a AND l.b=r.b AND l.at>now()-interval '180 days');
 DELETE FROM ma_log WHERE at<now()-interval '180 days'`);
    } catch {
      this.active = false;
      warn();
    }
  }
  async onModuleInit() {
    await this.refresh();
    this.timer = setInterval(() => void this.refresh(), 3600000);
    this.timer.unref?.();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  async rules(): Promise<Rules> {
    return (
      await this.db.query(
        'SELECT enabled,devices,economy,days,seconds,switches,alert,critical FROM ma_config',
      )
    )[0];
  }
  setActive(enabled: boolean, devices = true) {
    this.devices = devices;
    this.active = enabled;
  }
  record(req: Request, player: number, kind: string) {
    if (!this.active || !req) return;
    try {
      const hash = (v: string) =>
        createHmac('sha256', this.key)
          .update('ma:' + v)
          .digest('hex');
      const token =
        this.devices &&
        req.headers.cookie?.match(
          /(?:^|;\s*)swu_device=([0-9a-f]{64})\.([0-9a-f]{64})(?:;|$)/,
        );
      let browser =
        token && hash('sign:' + token[1]) === token[2] ? token[1] : null;
      if (this.devices && !browser && kind !== 'Logout') {
        browser = randomBytes(32).toString('hex');
        req.res?.cookie('swu_device', browser + '.' + hash('sign:' + browser), {
          httpOnly: true,
          secure: req.secure || process.env.NODE_ENV === 'production',
          sameSite: 'lax',
          path: '/api/auth',
          maxAge: 90 * 86400000,
        });
      }
      // Only use Express-resolved addresses with an explicitly configured proxy boundary.
      const network =
        process.env.MULTI_ACCOUNT_IP === 'true' && req.ip &&
        (!process.env.MULTI_ACCOUNT_TRUSTED_PROXIES || req.ips?.length === 1)
          ? hash('ip:' + req.ip)
          : null;
      void this.db
        .query(
          'INSERT INTO ma_access(player,kind,browser,network,round) SELECT $1,$2,CASE WHEN devices THEN $3::text END,$4,(SELECT max(number) FROM game_rounds) FROM ma_config WHERE enabled',
          [player, kind, browser ? hash('browser:' + browser) : null, network],
        )
        .catch(warn);
    } catch {
      warn();
    }
  }
  async report() {
    const rules = await this.rules();
    const rows: (Signals & {
      a: number;
      b: number;
      first: string;
      second: string;
      status: string;
    })[] = await this.db.query(candidates, [
      rules.days,
      rules.seconds,
      rules.devices,
      rules.economy,
    ]);
    const cases = rows
      .map((s) => ({ ...s, ...assess(s, rules) }))
      .filter((s) => s.score || s.status !== 'Offen' || s.household !== 'Kein')
      .sort((x, y) => y.score - x.score);
    return { rules, cases, ipEnabled: process.env.MULTI_ACCOUNT_IP === 'true' };
  }
}
