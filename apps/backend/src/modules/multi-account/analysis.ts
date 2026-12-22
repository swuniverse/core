export interface Rules {
  enabled: boolean;
  devices: boolean;
  economy: boolean;
  days: number;
  seconds: number;
  switches: number;
  alert: number;
  critical: number;
}
export interface Signals {
  days: number;
  devices: number;
  changes: number;
  deliveries: number;
  registrations: number;
  household: string;
  recipient: number | null;
  suppliers: number;
}
export function assess(s: Signals, c: Rules) {
  const reasons: Record<string, number> = {};
  if (s.days && s.household !== 'Bestätigt')
    reasons['Gemeinsame IP'] = s.days >= 3 ? 15 : 5;
  if (s.devices) reasons['Gemeinsamer Browser'] = 35;
  if (s.changes >= c.switches) reasons['Schnelle Wechsel'] = 20;
  if (s.registrations)
    reasons['Registrierung im selben Browser innerhalb einer Stunde'] = 10;
  if (s.deliveries >= 3)
    reasons['Einseitige Lieferungen an mindestens drei Tagen'] = 20;
  if (s.deliveries >= 3 && s.suppliers >= 3)
    reasons['Mindestens drei regelmäßige einseitige Zulieferer'] = 20;
  // A browser plus timing alone must never trigger the critical badge.
  const domains =
    Number(Boolean(reasons['Gemeinsame IP'])) +
    Number(Boolean(s.devices || s.changes || s.registrations)) +
    Number(s.deliveries >= 3);
  const score = Math.min(
    domains >= 2 ? 100 : c.critical - 1,
    Object.values(reasons).reduce((a, b) => a + b, 0),
  );
  return { score, reasons };
}

// Collapse repeated logins before joining. Large public networks produce no IP-only pairs.
export const candidates = `
WITH events AS (SELECT id,player,kind,at,network,CASE WHEN $3::boolean THEN browser END browser FROM ma_access WHERE at>now()-$1::int*interval '1 day'),
 logins AS (SELECT *, (at AT TIME ZONE 'UTC')::date AS day FROM events WHERE kind='Login'),
 nets AS (SELECT DISTINCT network,player,day FROM logins WHERE network IS NOT NULL),
 small AS (SELECT network FROM nets GROUP BY network HAVING count(distinct player)<=20),
 devices AS (SELECT DISTINCT browser,player FROM logins WHERE browser IS NOT NULL),
 ordered AS (SELECT player,at,lag(player) over w AS prev, lag(at) over w AS last FROM logins WHERE browser IS NOT NULL WINDOW w AS (PARTITION BY browser ORDER BY at,id)),
 supply AS (
 SELECT least(sender,recipient) a,greatest(sender,recipient) b,min(recipient) recipient,
 count(distinct (f.at AT TIME ZONE 'UTC')::date) deliveries
 FROM ma_flow f JOIN users src ON src.id=f.sender AND NOT src."isNpc" JOIN users dst ON dst.id=f.recipient AND NOT dst."isNpc"
 WHERE $4::boolean AND f.at>now()-$1::int*interval '1 day' GROUP BY 1,2 HAVING count(distinct sender)=1
 ),
 suppliers AS (SELECT recipient,count(*)::int suppliers FROM supply WHERE deliveries>=3 GROUP BY recipient),
 pairs AS (
 SELECT x.player a,y.player b,count(distinct x.day) days,0 devices,0 changes,0 deliveries,0 registrations FROM nets x JOIN small USING(network) JOIN nets y ON x.network=y.network AND x.day=y.day AND x.player<y.player GROUP BY 1,2
 UNION ALL SELECT x.player,y.player,0,count(*),0,0,0 FROM devices x JOIN devices y ON x.browser=y.browser AND x.player<y.player GROUP BY 1,2
 UNION ALL SELECT least(player,prev),greatest(player,prev),0,0,count(*),0,0 FROM ordered WHERE player<>prev AND at-last<=$2::int*interval '1 second' GROUP BY 1,2
 UNION ALL SELECT a,b,0,0,0,deliveries,0 FROM supply
 UNION ALL SELECT x.player,y.player,0,0,0,0,1 FROM events x JOIN events y ON x.browser=y.browser AND x.player<y.player WHERE x.kind='Registrierung' AND y.kind='Registrierung' AND abs(extract(epoch from x.at-y.at))<=3600
 UNION ALL SELECT a,b,0,0,0,0,0 FROM ma_review
 )
 , summary AS (SELECT a,b,u.username AS first,v.username AS second,coalesce(status,'Offen') status,coalesce(household,'Kein') household,
 sum(days)::int days,sum(devices)::int devices,sum(changes)::int changes,sum(deliveries)::int deliveries,sum(registrations)::int registrations
 FROM pairs LEFT JOIN ma_review USING(a,b) JOIN users u ON u.id=a JOIN users v ON v.id=b
 WHERE NOT u."isNpc" AND NOT v."isNpc" GROUP BY a,b,u.username,v.username,status,household)
 SELECT summary.*,supply.recipient,coalesce(suppliers.suppliers,0) suppliers FROM summary LEFT JOIN supply USING(a,b) LEFT JOIN suppliers USING(recipient)`;
