import { localeTag, t } from './i18n';
export type SwuSettlementAssessment = {
  rating: 'PERFECT' | 'GOOD' | 'DIFFICULT' | 'CHALLENGING';
  label: string;
  score: number;
  factors: {
    resources: {
      points: number;
      oreSources: number;
      mining: { x: number; y: number; z: number };
      ratio: number;
    };
    atmosphere: { points: number; present: boolean };
    solar: { points: number; outputTJ: number | null };
    deuterium: { points: number; sources: number };
  };
};

/** Why solar output varies, shown next to every solar yield (atmosphere is the main damper, see swu-solar.ts). */
export const SOLAR_OUTPUT_HINT =
  'Die Atmosphäre dämpft den Solarertrag: Je dichter sie ist, desto weniger Sonnenlicht kommt am Boden an. Die dichte Atmosphäre eines Gasriesen schluckt es ganz, deshalb liefert er keinen Solarertrag. Den höchsten Ertrag bringen mondartige Welten ohne Atmosphäre nah an der Sonne.';

const RATING_CLASS: Record<SwuSettlementAssessment['rating'], string> = {
  PERFECT: 'text-emerald-400 border-emerald-400/60',
  GOOD: 'text-swu-accent border-swu-accent/60',
  DIFFICULT: 'text-amber-400 border-amber-400/60',
  CHALLENGING: 'text-red-400 border-red-400/60',
};

export function settlementTooltip(s: SwuSettlementAssessment): string {
  const { resources, atmosphere, solar, deuterium } = s.factors;
  return [
    t('Ressourcen-Zugang {{points}}/2: Bergbaufelder {{x}}/{{y}}/{{z}} (Oberfläche/geoengineerbar/Wasser+Untergrund) für {{oreSources}} Erzquellen', { points: resources.points, x: resources.mining.x, y: resources.mining.y, z: resources.mining.z, oreSources: resources.oreSources }),
    t('Atmosphäre {{points}}/2: {{value}}', { points: atmosphere.points, value: atmosphere.present ? t('vorhanden') : t('keine nutzbare') }),
    t('Solareintrag {{points}}/2: {{value}} TJ', { points: solar.points, value: (solar.outputTJ ?? 0).toLocaleString(localeTag()) }),
    t('Hypermaterie {{points}}/2: {{sources}} {{value}}', { points: deuterium.points, sources: deuterium.sources, value: deuterium.sources === 1 ? t('Quelle') : t('Quellen') }),
  ].join('\n');
}

export function SettlementBadge({ settlement }: { settlement: SwuSettlementAssessment }) {
  return (
    <span
      title={settlementTooltip(settlement)}
      className={`border px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${RATING_CLASS[settlement.rating]}`}
    >
      {settlement.label}
    </span>
  );
}
