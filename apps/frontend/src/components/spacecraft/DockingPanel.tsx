import { useState } from 'react';
import { Link } from 'react-router-dom';
import type {
  SpacecraftDetailDto,
  SpacecraftDockResultDto,
} from '@swuniverse/shared';
import { api } from '../../services/api';
import { dockResultText } from './DockResult';
import { TransferDialog } from './TransferDialog';
import { TradePostEntry } from '../trade/TradePostEntry';
import { ShipName } from '../ShipName';
import { HoverIcon } from '../HoverIcon';
import { stripShipNameBbCode } from '@swuniverse/shared';
import { useToastSetter } from '../Toast';

type DockingPanelProps = {
  ship: SpacecraftDetailDto;
  onChanged: () => Promise<void> | void;
};

/** Undocking controls: a docked ship leaves its station, a station releases its ships. */
export function DockingPanel({ ship, onChanged }: DockingPanelProps) {
  const showResult = useToastSetter('info');
  const setError = useToastSetter('error');
  const [busy, setBusy] = useState(false);
  const [transfer, setTransfer] = useState<{
    target: { id: number; name: string };
    direction: 'TO_TARGET' | 'FROM_TARGET';
  } | null>(null);

  async function run(path: string) {
    setBusy(true);
    setError(null);
    try {
      showResult(dockResultText(await api.post<SpacecraftDockResultDto>(path, {})));
      await onChanged();
    } catch (reason: unknown) {
      setError(
        reason instanceof Error ? reason.message : 'Abdocken fehlgeschlagen',
      );
    } finally {
      setBusy(false);
    }
  }

  const isStation = ship.kind === 'STATION';
  const docked = ship.dockedShips ?? [];
  if (!isStation && ship.dockedAtId == null) return null;

  return (
    <section className="mt-2 border border-swu-border bg-swu-surface text-xs">
      <header className="flex items-center justify-between border-b border-swu-border bg-black/30 px-3 py-2">
        <h2 className="font-bold text-swu-primary">
          {isStation ? 'Angedockte Schiffe' : 'Angedockt'}
          {isStation && (
            <span className="ml-2 font-normal text-swu-muted">
              {docked.length}/{ship.dockCapacity ?? 0}
            </span>
          )}
        </h2>
        {isStation && docked.length > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(`/spacecraft/${ship.id}/docked/undock-all`)}
            className="border border-swu-border px-2 py-0.5 font-normal disabled:opacity-40"
          >
            Alle abdocken
          </button>
        )}
      </header>
      {isStation ? (
        docked.length > 0 ? (
          <ul>
            {docked.map((entry) => (
              <li
                key={entry.id}
                className="flex items-center justify-between gap-2 border-b border-swu-border/50 px-3 py-2 last:border-0"
              >
                <Link
                  to={`/spacecraft/${entry.id}`}
                  className="text-swu-primary"
                >
                  <ShipName name={entry.name} />
                </Link>
                <span className="flex items-center gap-2">
                  {entry.shipClassName} · Hülle {entry.hull}/{entry.hullMax}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        `/spacecraft/${ship.id}/docked/${entry.id}/undock`,
                      )
                    }
                    title={`${stripShipNameBbCode(entry.name)} abdocken`}
                    aria-label={`${stripShipNameBbCode(entry.name)} abdocken`}
                    className="group disabled:opacity-40"
                  >
                    <HoverIcon
                      src="/assets/buttons/dock2.png"
                      hoverSrc="/assets/buttons/dock1.png"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setTransfer({ target: entry, direction: 'TO_TARGET' })
                    }
                    title={`Fracht an ${stripShipNameBbCode(entry.name)} beamen`}
                  >
                    <img
                      src="/assets/buttons/b_down1.png"
                      alt={`Fracht an ${stripShipNameBbCode(entry.name)} beamen`}
                      className="inline size-4"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setTransfer({ target: entry, direction: 'FROM_TARGET' })
                    }
                    title={`Fracht von ${stripShipNameBbCode(entry.name)} beamen`}
                  >
                    <img
                      src="/assets/buttons/b_up1.png"
                      alt={`Fracht von ${stripShipNameBbCode(entry.name)} beamen`}
                      className="inline size-4"
                    />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-3 py-2 text-swu-muted">Keine Schiffe angedockt</p>
        )
      ) : (
        <div className="flex items-center gap-1 px-3 py-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(`/spacecraft/${ship.id}/undock`)}
            title="Abdocken"
            aria-label="Abdocken"
            className="group disabled:opacity-40"
          >
            <HoverIcon
              src="/assets/buttons/dock2.png"
              hoverSrc="/assets/buttons/dock1.png"
              className="size-5"
            />
          </button>
          {ship.dockedAtOwned && (
            <Link
              to={`/spacecraft/${ship.dockedAtId}`}
              title="Zu Station wechseln"
              aria-label="Zu Station wechseln"
              className="group"
            >
              <HoverIcon
                src="/assets/buttons/pmnavlet_7_0.png"
                hoverSrc="/assets/buttons/pmnavlet_7_1.png"
                className="h-5 w-auto"
              />
            </Link>
          )}
          {ship.dockedAtId != null && (
            <TradePostEntry
              key={ship.dockedAtId}
              shipId={ship.id}
              onTransfer={() => void onChanged()}
            />
          )}
        </div>
      )}
      {transfer && (
        <TransferDialog
          shipId={ship.id}
          targetShipId={transfer.target.id}
          targetName={stripShipNameBbCode(transfer.target.name)}
          direction={transfer.direction}
          onClose={() => setTransfer(null)}
          onTransfer={() => void onChanged()}
        />
      )}
    </section>
  );
}
