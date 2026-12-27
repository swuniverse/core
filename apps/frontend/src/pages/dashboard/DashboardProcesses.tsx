import { Link } from 'react-router-dom';
import { BbCodeText } from '../../components/BbCodeText';
import type { DashboardData } from './types';
import { t } from '../../lib/i18n';

const processLabels: Record<DashboardData['processes'][number]['kind'], string> = {
  get FORSCHUNG() { return t('Forschung'); },
  get BAU() { return t('Bau'); },
  get KOLONISIERUNG() { return t('Kolonisierung'); },
  get SCHIFFSBAU() { return t('Schiffsbau'); },
  get REPARATUR() { return t('Reparatur'); },
  get UMRUESTUNG() { return t('Umrüstung'); },
};

export function DashboardProcesses({ data }: { data: DashboardData }) {
  return <section className="border border-swu-border bg-swu-surface/70"><header className="border-b border-swu-border px-3 py-2 text-xs font-bold text-swu-primary">{t('Aktive Prozesse')}</header>{data.processes.length ? <div className="divide-y divide-swu-border/60">{data.processes.map((process) => <Link key={process.id} to={process.linkTo} className="flex items-center gap-3 px-3 py-2 text-xs hover:bg-white/5"><span className="w-24 text-swu-muted">{processLabels[process.kind]}</span><strong className="min-w-0 flex-1 truncate text-swu-text"><BbCodeText text={process.label} as="span" inlineOnly /></strong><span className="text-swu-muted"><BbCodeText text={process.detail} as="span" inlineOnly /></span>{process.progress != null && <span className="font-mono text-swu-accent">{process.progress}%</span>}</Link>)}</div> : <p className="px-3 py-3 text-xs text-swu-muted">{t('Keine aktiven Prozesse.')}</p>}</section>;
}
