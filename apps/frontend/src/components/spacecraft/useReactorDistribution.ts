import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  calculateSpacecraftResourceFlow,
  stripShipNameBbCode,
  type SpacecraftEnergyFlowDto,
} from '@swuniverse/shared';
import { api } from '../../services/api';
import { useToastSetter } from '../Toast';
import { t } from '../../lib/i18n';

type Distribution = Pick<
  SpacecraftEnergyFlowDto,
  'reactorWarpSplit' | 'reactorAutoCarryOver'
>;

type FleetMember = { id: number; name: string };

export interface ReactorDistributionControls {
  value: Distribution;
  flow: SpacecraftEnergyFlowDto | null;
  preview: (value: Distribution) => void;
  cancelPreview: () => void;
  commit: (value: Distribution, fleetMembers: FleetMember[] | null) => void;
}

export const ReactorDistributionContext =
  createContext<ReactorDistributionControls | null>(null);

export function useReactorControls(): ReactorDistributionControls {
  const controls = useContext(ReactorDistributionContext);
  if (!controls) throw new Error(t('Missing reactor distribution context'));
  return controls;
}

function projectFlow(flow: SpacecraftEnergyFlowDto, value: Distribution) {
  const inputs = { ...flow, ...value };
  return { ...inputs, ...calculateSpacecraftResourceFlow(inputs) };
}

/** One energy snapshot feeds both the header and the slider on this ship's page. */
export function useReactorDistribution(
  ship: Distribution & { id: number },
): ReactorDistributionControls {
  const {
    id: shipId,
    reactorWarpSplit: initialSplit,
    reactorAutoCarryOver: initialCarryOver,
  } = ship;
  const [flow, setFlow] = useState<SpacecraftEnergyFlowDto | null>(null);
  const [confirmed, setConfirmed] = useState<Distribution | null>(null);
  const confirmedRef = useRef<Distribution | null>(null);
  const [editing, setEditing] = useState<Distribution | null>(null);
  const [pending, setPending] = useState<Distribution | null>(null);
  const latestCommit = useRef<Distribution | null>(null);
  const saveQueue = useRef(Promise.resolve());
  const needsRefresh = useRef(false);
  const uncertain = useRef(false);
  const readVersion = useRef(0);
  const mounted = useRef(false);
  const showError = useToastSetter('error');

  const confirm = useCallback((value: Distribution) => {
    confirmedRef.current = value;
    setConfirmed(value);
  }, []);

  const refreshFlow = useCallback(async () => {
    if (!mounted.current) return;
    const version = ++readVersion.current;
    try {
      const snapshot = await api.get<SpacecraftEnergyFlowDto>(
        `/spacecraft/${shipId}/energy-flow`,
        { cache: 'no-store' },
      );
      if (!mounted.current || version !== readVersion.current) return;
      uncertain.current = false;
      setFlow(snapshot);
      confirm({
        reactorWarpSplit: snapshot.reactorWarpSplit,
        reactorAutoCarryOver: snapshot.reactorAutoCarryOver,
      });
    } catch {
      // Keep the last known snapshot if refreshing after an action fails.
    }
  }, [confirm, shipId]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Each refreshed ship object can contain changed stocks, fuel, or active systems.
  useEffect(() => {
    void refreshFlow();
  }, [refreshFlow, ship]);

  const cancelPreview = useCallback(() => setEditing(null), []);

  const commit = useCallback(
    (value: Distribution, fleetMembers: FleetMember[] | null) => {
      const intent = { ...value };
      latestCommit.current = intent;
      setEditing(null);
      setPending(intent);
      saveQueue.current = saveQueue.current.then(async () => {
        const previous = confirmedRef.current;
        const unchanged =
          !uncertain.current &&
          intent.reactorWarpSplit ===
            (previous?.reactorWarpSplit ?? initialSplit) &&
          intent.reactorAutoCarryOver ===
            (previous?.reactorAutoCarryOver ?? initialCarryOver);
        const body = {
          warpSplit: intent.reactorWarpSplit,
          autoCarryOver: intent.reactorAutoCarryOver,
        };
        const failures: string[] = [];
        const failureReason = (err: unknown) =>
          err instanceof Error
            ? err.message
            : t('Reaktorverteilung fehlgeschlagen');

        if (!unchanged || fleetMembers) {
          needsRefresh.current = true;
          try {
            const result = await api.patch<Distribution>(
              `/spacecraft/${shipId}/reactor-distribution`,
              body,
            );
            // Invalidate reads started before the write was acknowledged.
            ++readVersion.current;
            uncertain.current = false;
            confirmedRef.current = result;
            if (mounted.current) {
              setConfirmed(result);
              setFlow((current) => current && projectFlow(current, result));
            }
          } catch (err) {
            ++readVersion.current;
            uncertain.current = true;
            const leader = fleetMembers?.find((member) => member.id === shipId);
            failures.push(
              leader
                ? `${stripShipNameBbCode(leader.name)}: ${failureReason(err)}`
                : failureReason(err),
            );
          }
        }

        for (const member of fleetMembers ?? []) {
          if (member.id === shipId) continue;
          try {
            await api.patch(
              `/spacecraft/${member.id}/reactor-distribution`,
              body,
            );
          } catch (err) {
            failures.push(
              `${stripShipNameBbCode(member.name)}: ${failureReason(err)}`,
            );
          }
        }

        if (!mounted.current) return;
        const isLatest = latestCommit.current === intent;
        if (failures.length && (isLatest || fleetMembers)) {
          showError(failures.join('\n'));
        }
        if (isLatest) {
          setPending(null);
          if (needsRefresh.current) {
            needsRefresh.current = false;
            void refreshFlow();
          }
        }
      });
    },
    [initialCarryOver, initialSplit, refreshFlow, shipId, showError],
  );

  const draft = editing ?? pending;
  return {
    value: draft ??
      confirmed ?? {
        reactorWarpSplit: initialSplit,
        reactorAutoCarryOver: initialCarryOver,
      },
    flow: draft && flow ? projectFlow(flow, draft) : flow,
    preview: setEditing,
    cancelPreview,
    commit,
  };
}
