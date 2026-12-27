import { t } from './i18n';

/** SWU planetare Bonus-Marker (Emoji-Fallback, siehe backend swu-bonus-markers.ts). */
export const BONUS_MARKER_META: Record<
  string,
  { emoji: string; label: string; effect: string }
> = {
  KYBER: {
    emoji: '💎',
    get label() { return t('Kyber-Vorkommen'); },
    get effect() { return t('+1 Kyber-Vorkommen pro Tick, kein höherer Ertrag je Mine'); },
  },
  PHRIK: {
    emoji: '⛏️',
    get label() { return t('Ergiebiges Phrik-Vorkommen'); },
    get effect() { return t('Ein Bergbau-Gebäude auf diesem Feld produziert doppelt so viel'); },
  },
  FERTILE: {
    emoji: '🌾',
    get label() { return t('Fruchtbar'); },
    get effect() { return t('Ein Nahrungsgebäude auf diesem Feld produziert doppelt so viel Nahrung'); },
  },
  FERTILE_WATER: {
    emoji: '🪼',
    get label() { return t('Fruchtbar'); },
    get effect() { return t('Ein Nahrungsgebäude auf diesem Feld produziert doppelt so viel Nahrung'); },
  },
  ENERGY: {
    emoji: '⚡',
    get label() { return t('Energiereich'); },
    get effect() { return t('Ein Kraftwerk auf diesem Feld erzeugt doppelt so viel Energie'); },
  },
  ATTRACTIVE: {
    emoji: '✨',
    get label() { return t('Anziehend'); },
    get effect() { return t('Ein Wohngebäude auf diesem Feld bietet doppelt so viel Wohnraum'); },
  },
};

/** Gemeinsamer Erklaertext fuer Mouseover und Dialog. */
export function bonusMarkerDescription(
  meta: { label: string; effect: string },
  active: boolean,
): string {
  const text = t('Bonusfeld: {{label}} – {{effect}}', { label: meta.label, effect: meta.effect });
  return active ? text : `${text} ${t('(auf diesem Tile nicht nutzbar)')}`;
}

export function BonusMarkerBadge({
  emoji,
  title,
  inactive = false,
}: {
  emoji: string;
  title?: string;
  /** Marker passt nicht zum aktuellen Tile: grau statt farbig. */
  inactive?: boolean;
}) {
  return (
    <span
      title={title}
      className={`pointer-events-none absolute right-0.5 top-0.5 z-10 flex h-[34%] max-h-6 min-h-3.5 aspect-square items-center justify-center rounded-full bg-black/70 text-[clamp(9px,1.1vw,14px)] leading-none ring-1 ring-yellow-400/80 ${inactive ? 'opacity-50 grayscale' : ''}`}
    >
      {emoji}
    </span>
  );
}

/** Goldener Rahmen um unbebaute Felder mit nutzbarem Marker (damit er auffaellt). */
export const BONUS_MARKER_FRAME_CLASS =
  'ring-2 ring-inset ring-yellow-400 shadow-[0_0_4px_rgba(250,204,21,0.8)]';
