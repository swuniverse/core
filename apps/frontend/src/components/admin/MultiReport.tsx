import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
} from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../services/api';

export type Rules = {
  enabled: boolean;
  devices: boolean;
  economy: boolean;
  days: number;
  seconds: number;
  switches: number;
  alert: number;
  critical: number;
};
export type Pair = {
  a: number;
  b: number;
  first: string;
  second: string;
  score: number;
  status: string;
  household: string;
  reasons: Record<string, number>;
  devices: number;
  days: number;
  changes: number;
  deliveries: number;
  recipient: number | null;
  suppliers: number;
};
type Report = { ipEnabled: boolean; rules: Rules; cases: Pair[] };
export const open = (p: Pair) => ['Offen', 'Beobachten'].includes(p.status);
export function useReport(admin: boolean) {
  const [report, set] = useState<Report>();
  const [failed, error] = useState(false);
  const version = useRef(0);
  const reload = useCallback(async () => {
    if (!admin) return;
    const current = ++version.current;
    try {
      const data = await api.get<Report>('/multi/admin');
      if (current === version.current) {
        set(data);
        error(false);
      }
    } catch {
      if (current === version.current) error(true);
    }
  }, [admin]);
  useEffect(() => {
    void reload();
    const timer = setInterval(reload, 300000);
    return () => {
      version.current++;
      clearInterval(timer);
    };
  }, [reload]);
  return { report: admin ? report : undefined, failed, reload };
}
export const MultiContext = createContext<ReturnType<typeof useReport> | null>(
  null,
);
export function MultiBadge({ id }: { id: number }) {
  const result = useContext(MultiContext);
  if (!result?.report) return <>—</>;
  const pairs = result.report.cases.filter((p) => p.a === id || p.b === id);
  return (
    <Link className="text-swu-accent" to={'/admin/multi-accounts?player=' + id}>
      {pairs.length ? pairs[0].score + ' · ' + pairs.length + ' Paare' : '0'}
    </Link>
  );
}
