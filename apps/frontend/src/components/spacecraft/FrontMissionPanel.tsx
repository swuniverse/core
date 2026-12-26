import { useCallback, useEffect, useRef, useState } from 'react';
import {
  WsEventType,
  type FrontMissionOrder,
  type FrontMissionSighting,
  type FrontMissionTarget,
  type FrontMissionUpdate,
  type SpacecraftDetailDto,
} from '@swuniverse/shared';
import { useSocket } from '../../hooks/use-socket';
import { MISSION_TEXT } from '../../lib/front-missions';
import { api } from '../../services/api';
import { ControlBar, signed } from '../starmap/CivilWarOverlay';
import { Dialog } from './FieldContextPanel';

type Location = SpacecraftDetailDto['location'];
type Cargo = Array<{ commodityId: number; amount: number }>;
type Step = [text: string, done: boolean];

export function missionSteps(
  target: FrontMissionTarget,
  order: FrontMissionOrder,
  location: Location,
  cargo: Cargo,
  sightings: FrontMissionSighting[],
): Step[] {
  const inSystem =
    location.scope === 'SYSTEM' && location.systemId === target.systemId;
  // The position is only known while the LSS see the target.
  const seen = inSystem ? sightings.find((s) => s.id === order.id) : undefined;
  const there = seen?.x === location.x && seen?.y === location.y;
  const search: Step = ['Ziel mit den LSS suchen', !!seen];
  const approach = (name: string): Step => [
    `${name}${seen ? ` bei ${seen.x} | ${seen.y}` : ''} anfliegen`,
    there,
  ];
  const travel: Step = [
    `Nach ${target.name} fliegen (${target.cx} | ${target.cy})`,
    inSystem,
  ];
  if (order.kind === 'SCAN')
    return [
      travel,
      search,
      approach('Feld'),
      ['Sektor scannen', false],
    ];
  if (order.kind === 'IDENTIFY')
    return [
      travel,
      search,
      approach('Kontakt'),
      ['Schiff über die NBS scannen', false],
    ];
  const { supply } = order;
  const missing = (supply?.amount ?? 0) - order.progress;
  const stock =
    cargo.find((c) => c.commodityId === supply?.commodityId)?.amount ?? 0;
  return [
    [`${missing} ${supply?.name} laden`, stock >= missing],
    travel,
    search,
    approach(`Kreuzer ${order.targetName}`),
    [
      `${supply?.name} übergeben · ${order.progress} / ${supply?.amount}`,
      false,
    ],
  ];
}

/** Accepted front missions aboard: the next step, and a popup once an ordinary ship action fulfils one. */
export function FrontMissionPanel({
  shipId,
  location,
  sightings,
  refreshKey,
}: {
  shipId: number;
  location: Location;
  /** Mission targets the LSS show right now. */
  sightings: FrontMissionSighting[];
  refreshKey: number;
}) {
  const [targets, setTargets] = useState<FrontMissionTarget[]>([]);
  const [cargo, setCargo] = useState<Cargo>([]);
  const [update, setUpdate] = useState<FrontMissionUpdate | null>(null);
  const revision = useRef(0);

  const load = useCallback(async () => {
    const current = ++revision.current;
    try {
      const board = await api.get<FrontMissionTarget[]>('/front-missions');
      const supplies = board.some((t) =>
        t.orders.some((o) => o.kind === 'SUPPLY' && o.after === null),
      );
      const hold = supplies
        ? await api.get<Cargo>(`/spacecraft/${shipId}/cargo`)
        : [];
      if (current !== revision.current) return;
      setTargets(board);
      setCargo(hold);
    } catch {
      // The last known steps stay; the next ship action loads them again.
    }
  }, [shipId]);

  useEffect(() => {
    void load();
    return () => {
      revision.current++;
    };
  }, [load, refreshKey]);

  useSocket(WsEventType.FRONT_MISSION_UPDATED, (payload) => {
    const next = payload as FrontMissionUpdate;
    if (next.result || next.error) setUpdate(next);
    void load();
  });

  const open = targets.flatMap((target) =>
    target.orders
      .filter((order) => order.after === null)
      .map((order) => ({ target, order })),
  );
  const points = (target: FrontMissionTarget, order: FrontMissionOrder) =>
    target.missions.find((m) => m.kind === order.kind)?.points;

  return (
    <>
      {open.length > 0 && (
        <section className="border border-swu-accent bg-swu-surface/70 text-xs">
          <header className="flex justify-between gap-2 border-b border-swu-border px-3 py-2 font-bold text-swu-primary">
            <h2>Aufträge · Bürgerkrieg</h2>
            <span className="font-normal text-swu-muted">
              Heute {targets[0].used} / 5 Punkte
            </span>
          </header>
          <div className="divide-y divide-swu-border/60">
            {open.map(({ target, order }) => {
              const steps = missionSteps(
                target,
                order,
                location,
                cargo,
                sightings,
              );
              const next = steps.findIndex(([, done]) => !done);
              return (
                <article key={order.id} className="px-3 py-2">
                  <div className="flex justify-between gap-2">
                    <h3>
                      <strong>{MISSION_TEXT[order.kind].name}</strong>{' '}
                      <span className="text-swu-muted">· {target.name}</span>
                    </h3>
                    <span className="whitespace-nowrap text-swu-accent">
                      {points(target, order)} Punkte
                    </span>
                  </div>
                  {order.lost ? (
                    <p className="mt-1 text-swu-warning">
                      Das Ziel ist verloren. Der Auftrag verfällt um 03:00 Uhr.
                    </p>
                  ) : (
                    <ol className="mt-1 space-y-0.5">
                      {steps.map(([text, done], i) => (
                        <li
                          key={text}
                          aria-current={i === next ? 'step' : undefined}
                          className={
                            done
                              ? 'text-swu-positive'
                              : i === next
                                ? 'font-bold text-swu-text'
                                : 'text-swu-muted'
                          }
                        >
                          {done ? '✓' : i === next ? '→' : '○'} {text}
                        </li>
                      ))}
                    </ol>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}
      {update && (
        // Above the scan and transfer windows, which open at the same moment.
        <div className="relative z-[60]">
          <Dialog
            label="Galaktischer Bürgerkrieg"
            title={update.result ? '✓ Auftrag erfüllt' : 'Auftrag nicht gewertet'}
            onClose={() => setUpdate(null)}
          >
            {update.result ? (
              <MissionResult result={update.result} />
            ) : (
              <p>{update.error}</p>
            )}
          </Dialog>
        </div>
      )}
    </>
  );
}

function MissionResult({
  result: r,
}: {
  result: NonNullable<FrontMissionUpdate['result']>;
}) {
  return (
    <div className="space-y-2">
      <p>
        <strong>{MISSION_TEXT[r.kind].name}</strong> · {r.systemName}
        {r.targetName && ` · ${r.targetName}`}
      </p>
      <p className="font-bold text-swu-positive">
        {Math.abs(r.after - r.before)} Punkte für{' '}
        {r.faction === 1 ? 'die Rebellenallianz' : 'das Imperium'} · +
        {r.prestige} Ansehen
      </p>
      {r.takeoverBonus > 0 && (
        <p className="text-swu-warning">
          {r.systemName} ist jetzt unter eurer Kontrolle! Davon{' '}
          {r.takeoverBonus} Ansehen als Bonus.
        </p>
      )}
      <div>
        <p className="flex justify-between">
          <span className="text-swu-muted">Kontrolle</span>
          <span className="tabular-nums">
            {signed(r.before)} → {signed(r.after)}
          </span>
        </p>
        <ControlBar score={r.after} />
      </div>
    </div>
  );
}
