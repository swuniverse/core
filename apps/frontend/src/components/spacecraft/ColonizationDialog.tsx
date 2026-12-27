import { useEffect, useRef, useState } from 'react';
import { api } from '../../services/api';
import { colonyFieldTileImage } from '../../lib/assets';
import { SettlementBadge, SOLAR_OUTPUT_HINT, type SwuSettlementAssessment } from '../../lib/settlement-rating';
import { FIELD_TYPE_NAMES } from '../../pages/colonies/constants';
import { BONUS_MARKER_FRAME_CLASS, BonusMarkerBadge } from '../../lib/bonus-markers';
import { useToastSetter } from '../Toast';
import { localeTag, t } from '../../lib/i18n';

type SwuZoneSlot = 1 | 2 | 3;

type SwuColonizationProposal = {
  zoneSlot: SwuZoneSlot;
  label: string;
  primaryBiome: string | null;
  secondaryBiome: string | null;
  temperatureRangeK: [number, number] | null;
  seedQuality: 'JA' | 'OPT' | 'GAP';
  colonizable: boolean;
  previewSurface: string[][] | null;
  /** Pro Oberflaechenfeld: darf die Koloniezentrale hier stehen? */
  startable?: boolean[][] | null;
  bonusMarkers?: Array<{
    type: string;
    layer: 'SURFACE' | 'UNDERGROUND';
    x: number;
    y: number;
    emoji: string;
    label: string;
    effect: string;
  }>;
  solarOutputTJ: number | null;
  settlement?: SwuSettlementAssessment | null;
  ores?: Array<{
    commodityId: number;
    name: string;
    tier: 'rich' | 'trace';
    sources: number;
  }>;
};

type Check = {
  canColonize: boolean;
  ship?: { consumesModule?: boolean } | null;
  reasons: string[];
  target: { reclaimed?: boolean } | null;
  surface: {
    width: number;
    /** Vom Backend vorgegebene erlaubte Feldtypen; null bei Asteroiden. */
    allowedFieldTypes?: number[] | null;
    fields: Array<{
      fieldIndex: number;
      fieldType: number;
      terrainTileId: number | string | null;
      layer: string | null;
      selectable: boolean;
    }>;
  } | null;
  ruins?: {
    needsHeadquarters: boolean;
    replacesForeignHeadquarters: boolean;
    surface: {
      width: number;
      fields: Array<{
        fieldIndex: number;
        terrainTileId: string | null;
        selectable: boolean;
      }>;
    } | null;
  } | null;
  swu?: {
    archetype: string;
    rotation: 'rotating' | 'tidal-locked';
    tidalLocked: boolean;
    dayNightSwitchMinutes: number | null;
    terminatorShiftHours?: number | null;
    aurodiumDeposit?: { min: number; max: number };
    proposals: SwuColonizationProposal[];
  } | null;
};

const SEED_QUALITY_LABEL: Record<SwuColonizationProposal['seedQuality'], string> = {
  get JA() { return t('Seed: gesichert'); },
  get OPT() { return t('Seed: eingeschränkt'); },
  get GAP() { return t('Kein Seed-Feld'); },
};

/** Zonenkarten: ab 780px nebeneinander (feste Breite 520px, horizontal scrollbar/mit
 * Pfeilen falls nicht alle passen), darunter ein reines Links-Rechts-Karussell (1 Karte,
 * volle Breite). Beides ist dieselbe scrollende Leiste - nur die Kartenbreite ändert sich. */
function SwuZoneProposals({
  proposals,
  aurodiumDeposit,
  selected,
  onSelect,
  fieldIndex,
  onSelectField,
}: {
  proposals: SwuColonizationProposal[];
  aurodiumDeposit?: { min: number; max: number };
  selected: SwuZoneSlot | null;
  onSelect: (slot: SwuZoneSlot) => void;
  fieldIndex: number | null;
  onSelectField: (slot: SwuZoneSlot, index: number) => void;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);

  function scrollByCard(direction: 1 | -1) {
    const track = trackRef.current;
    if (!track) return;
    const card = track.querySelector<HTMLElement>('[data-zone-card]');
    const step = (card?.offsetWidth ?? track.clientWidth) + 12;
    track.scrollBy({ left: direction * step, behavior: 'smooth' });
  }

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={t('Vorherige Zone')}
        onClick={() => scrollByCard(-1)}
        className="absolute left-0 top-1/2 z-10 -translate-y-1/2 border border-swu-border bg-swu-bg/90 px-1.5 py-3 text-swu-primary hover:border-swu-accent"
      >
        ‹
      </button>
      <div
        ref={trackRef}
        className="flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth px-7 py-1"
      >
        {proposals.map((proposal) => {
          const isSelected = selected === proposal.zoneSlot;
          return (
            <article
              key={proposal.zoneSlot}
              data-zone-card
              className={`w-full shrink-0 snap-start border min-[780px]:w-[520px] ${
                proposal.colonizable
                  ? isSelected
                    ? 'border-swu-accent bg-swu-surface'
                    : 'border-swu-border bg-swu-surface/60'
                  : 'border-swu-border/50 bg-black/30 opacity-50'
              }`}
            >
              <button
                type="button"
                disabled={!proposal.colonizable}
                onClick={() => onSelect(proposal.zoneSlot)}
                className="w-full p-3 text-left disabled:cursor-not-allowed"
              >
                <header className="mb-2 flex items-center justify-between gap-2 border-b border-swu-border/50 pb-1">
                  <span className="text-sm font-bold text-swu-primary">
                    {proposal.label}
                  </span>
                  <span className="flex items-center gap-2">
                    {proposal.settlement && (
                      <SettlementBadge settlement={proposal.settlement} />
                    )}
                    {isSelected && <span className="text-swu-accent">{t('✓ gewählt')}</span>}
                  </span>
                </header>
                <dl className="grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-1">
                  <dt className="text-swu-muted">{t('Oberfläche')}</dt>
                  <dd className="text-swu-primary">
                    {proposal.primaryBiome ?? t('Unbekannt')}
                    {proposal.secondaryBiome ? ` · ${proposal.secondaryBiome}` : ''}
                  </dd>
                  {proposal.settlement && (
                    <>
                      <dt className="text-swu-muted">{t('Bedingungen')}</dt>
                      <dd className="text-swu-primary">
                        {t('Besiedlung: {{label}}', { label: proposal.settlement.label })}
                        <span className="text-swu-muted">
                          {' '}
                          {t('· Ressourcen {{points}}/2 · Atmosphäre {{value}} · Solar {{points2}}/2 · Hypermaterie {{points3}}/2', { points: proposal.settlement.factors.resources.points, value: proposal.settlement.factors.atmosphere.present ? t('ja') : t('nein'), points2: proposal.settlement.factors.solar.points, points3: proposal.settlement.factors.deuterium.points })}
                        </span>
                      </dd>
                    </>
                  )}
                  <dt className="text-swu-muted">{t('Temperatur')}</dt>
                  <dd className="text-swu-primary">
                    {proposal.temperatureRangeK
                      ? `${Math.round(proposal.temperatureRangeK[0])} – ${Math.round(proposal.temperatureRangeK[1])} K`
                      : t('Unbekannt')}
                  </dd>
                  {proposal.solarOutputTJ != null && (
                    <>
                      <dt className="text-swu-muted" title={SOLAR_OUTPUT_HINT}>{t('Solarertrag')}</dt>
                      <dd className="text-swu-accent" title={SOLAR_OUTPUT_HINT}>
                        {t('{{solarOutputTJ}} TJ', { solarOutputTJ: proposal.solarOutputTJ.toLocaleString(localeTag()) })}
                        {proposal.solarOutputTJ === 0 && (
                          <span className="block text-[11px] text-swu-muted">{SOLAR_OUTPUT_HINT}</span>
                        )}
                      </dd>
                    </>
                  )}
                  {proposal.bonusMarkers && proposal.bonusMarkers.length > 0 && (
                    <>
                      <dt className="text-swu-muted">{t('Planetarer Bonus')}</dt>
                      <dd className="text-swu-primary">
                        <ul className="space-y-0.5">
                          {proposal.bonusMarkers.map((marker) => (
                            <li key={`${marker.layer}-${marker.x}-${marker.y}`}>
                              {marker.emoji} {marker.label}
                              {marker.layer === 'UNDERGROUND' ? ` ${t('(Untergrund)')}` : ''}
                              <span className="text-swu-muted">
                                {' '}
                                – {marker.effect}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </dd>
                    </>
                  )}
                  {aurodiumDeposit && (
                    <>
                      <dt className="text-swu-muted">{t('Aurodium')}</dt>
                      <dd className="text-swu-primary">
                        {t('Erwarteter Ertrag {{min}} – {{max}}', { min: aurodiumDeposit.min.toLocaleString(localeTag()), max: aurodiumDeposit.max.toLocaleString(localeTag()) })}
                      </dd>
                    </>
                  )}
                  {proposal.ores && proposal.ores.length > 0 && (
                    <>
                      <dt className="text-swu-muted">{t('Mineralien')}</dt>
                      <dd>
                        <ul className="space-y-0.5">
                          {proposal.ores.map((ore) => (
                            <li
                              key={ore.commodityId}
                              className={
                                ore.tier === 'rich'
                                  ? 'text-swu-primary'
                                  : 'text-swu-muted'
                              }
                            >
                              {ore.tier === 'rich' ? t('Reich an') : t('Spuren von')}{' '}
                              {ore.name}{' '}
                              <span className="text-swu-muted">
                                [{ore.sources}{' '}
                                {ore.sources === 1 ? t('Quelle') : t('Quellen')}]
                              </span>
                            </li>
                          ))}
                        </ul>
                      </dd>
                    </>
                  )}
                </dl>
                {!proposal.colonizable && (
                  <p className="mt-2 text-red-300">
                    {SEED_QUALITY_LABEL[proposal.seedQuality]}
                  </p>
                )}
                {proposal.previewSurface && (
                  <div
                    className="mt-2 grid gap-px overflow-hidden border border-swu-border/40 bg-swu-border/40"
                    style={{
                      gridTemplateColumns: `repeat(${proposal.previewSurface[0]?.length ?? 1}, minmax(0, 1fr))`,
                    }}
                  >
                    {proposal.previewSurface.flatMap((row, y) =>
                      row.map((code, x) => {
                        const marker = proposal.bonusMarkers?.find(
                          (entry) =>
                            entry.layer === 'SURFACE' &&
                            entry.x === x &&
                            entry.y === y,
                        );
                        const width = proposal.previewSurface?.[0]?.length ?? 1;
                        const index = y * width + x;
                        const startable = proposal.startable?.[y]?.[x] ?? false;
                        const chosen = isSelected && fieldIndex === index;
                        return (
                          <div
                            key={`${y}-${x}`}
                            role={startable ? 'button' : undefined}
                            title={startable ? t('Kommandozentrale hier bauen') : undefined}
                            onClick={
                              startable
                                ? (event) => {
                                    event.stopPropagation();
                                    onSelectField(proposal.zoneSlot, index);
                                  }
                                : undefined
                            }
                            className={`relative ${marker ? BONUS_MARKER_FRAME_CLASS : ''} ${
                              startable ? 'cursor-pointer hover:outline hover:outline-1 hover:outline-swu-accent' : ''
                            } ${chosen ? 'outline outline-2 outline-swu-accent' : ''}`}
                          >
                            <img
                              src={colonyFieldTileImage(code)}
                              alt=""
                              loading="lazy"
                              className="aspect-square w-full object-cover"
                              onError={(event) => {
                                event.currentTarget.style.visibility = 'hidden';
                              }}
                            />
                            {marker && (
                              <BonusMarkerBadge
                                emoji={marker.emoji}
                                title={`${marker.label} – ${marker.effect}`}
                              />
                            )}
                          </div>
                        );
                      }),
                    )}
                  </div>
                )}
              </button>
            </article>
          );
        })}
      </div>
      <button
        type="button"
        aria-label={t('Nächste Zone')}
        onClick={() => scrollByCard(1)}
        className="absolute right-0 top-1/2 z-10 -translate-y-1/2 border border-swu-border bg-swu-bg/90 px-1.5 py-3 text-swu-primary hover:border-swu-accent"
      >
        ›
      </button>
    </div>
  );
}

export function ColonizationDialog({
  shipId,
  celestialObjectId,
  planetName,
  isRuins,
  onClose,
  onColonized,
}: {
  shipId: number;
  celestialObjectId: number;
  planetName: string | null;
  isRuins: boolean;
  onClose: () => void;
  onColonized: (colonyId: number) => void;
}) {
  const [check, setCheck] = useState<Check | null>(null);
  const consumed = check?.ship?.consumesModule
    ? t('Die Kolonisierungssphäre wird verbraucht, das Schiff bleibt erhalten.')
    : t('Das Kolonieschiff wird verbraucht.');
  const [fieldIndex, setFieldIndex] = useState<number | null>(null);
  const [zoneSlot, setZoneSlot] = useState<SwuZoneSlot | null>(null);
  const setError = useToastSetter('error');
  const [pending, setPending] = useState(false);

  useEffect(() => {
    api
      .get<Check>(`/colonization/targets/${celestialObjectId}?shipId=${shipId}`)
      .then(setCheck)
      .catch((err: unknown) =>
        setError(
          err instanceof Error
            ? err.message
            : t('Kolonisierungsprüfung fehlgeschlagen'),
        ),
      );
  }, [celestialObjectId, shipId, setError]);

  const isSwu = !!check?.swu;
  const ruinsNeedHq = isRuins && !!check?.ruins?.needsHeadquarters;
  const canSubmit =
    check?.canColonize &&
    ((isRuins && (!ruinsNeedHq || fieldIndex != null)) || (!isRuins && isSwu ? zoneSlot != null && fieldIndex != null : fieldIndex != null));

  async function colonize() {
    if (!canSubmit) return;
    setPending(true);
    setError(null);
    try {
      const result = await api.post<{ colonyId: number }>(
        `/spacecraft/${shipId}/colonize`,
        {
          celestialObjectId,
          ...(fieldIndex != null ? { initialFieldIndex: fieldIndex } : {}),
          ...(zoneSlot != null ? { zoneSlot } : {}),
        },
      );
      onColonized(result.colonyId);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : t('Kolonisierung fehlgeschlagen'),
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isRuins ? t('Ruinen übernehmen') : t('Kolonie gründen')}
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"
    >
      <section
        className={`w-full border border-swu-border bg-swu-bg text-xs ${
          isSwu ? 'max-w-[1200px]' : 'max-w-lg'
        }`}
      >
        <header className="flex justify-between border-b border-swu-border px-3 py-2">
          <h3 className="font-bold text-swu-primary">
            {isRuins ? t('Ruinenkolonie übernehmen') : t('Kolonie gründen')}
          </h3>
          <button type="button" onClick={onClose} disabled={pending}>
            {t('Schließen')}
          </button>
        </header>
        <div className="space-y-3 p-3">
          <p className="text-swu-primary">
            {planetName ?? t('Unbenannter Himmelskörper')}
          </p>
          <p className="text-swu-muted">
            {isRuins
              ? ruinsNeedHq
                ? t('Bestehende Gebäude und Lager werden übernommen. Es ist keine Kommandozentrale vorhanden – wähle das Feld, auf dem sie errichtet wird. {{consumed}}', { consumed })
                : check?.ruins?.replacesForeignHeadquarters
                  ? t('Bestehende Gebäude und Lager werden übernommen. Die fremde Kommandozentrale wird durch die deiner Fraktion ersetzt. {{consumed}}', { consumed })
                  : t('Bestehende Gebäude und Lager werden übernommen. {{consumed}}', { consumed })
              : isSwu
                ? t('Wähle eine Zone und das Feld für die Kommandozentrale. {{consumed}}', { consumed })
                : t('Wähle das Feld für das Startgebäude. {{consumed}}', { consumed })}
          </p>
          {check?.reasons.length ? (
            <ul className="list-disc pl-4 text-red-300">
              {check.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          ) : null}
          {!isRuins && check?.swu && (
            <p className="text-swu-muted">
              {t('Tagesdauer:')}{' '}
              <span className="text-swu-primary">
                {check.swu.tidalLocked
                  ? t('Gebundene Rotation, Terminator pendelt alle {{terminatorShiftHours}} Stunden', { terminatorShiftHours: check.swu.terminatorShiftHours ?? '?' })
                  : t('{{dayNightSwitchMinutes}} Stunden', { dayNightSwitchMinutes: check.swu.dayNightSwitchMinutes ?? '?' })}
              </span>
            </p>
          )}
          {!isRuins && check?.swu && (
            <SwuZoneProposals
              proposals={check.swu.proposals}
              aurodiumDeposit={check.swu.aurodiumDeposit}
              selected={zoneSlot}
              onSelect={(slot) => {
                if (slot !== zoneSlot) setFieldIndex(null);
                setZoneSlot(slot);
              }}
              fieldIndex={fieldIndex}
              onSelectField={(slot, index) => {
                setZoneSlot(slot);
                setFieldIndex(index);
              }}
            />
          )}
          {(() => {
            const grid = isRuins
              ? ruinsNeedHq
                ? check?.ruins?.surface
                : null
              : !check?.swu
                ? check?.surface
                : null;
            if (!grid) return null;
            const allowed = 'allowedFieldTypes' in grid ? grid.allowedFieldTypes : null;
            return (
            <>
            {allowed && allowed.length > 0 && (
              <p className="text-swu-muted">
                {t('Erlaubte Feldtypen:')}{' '}
                <span className="text-swu-primary">
                  {allowed.map((type) => t(FIELD_TYPE_NAMES[type] ?? `Typ ${type}`)).join(', ')}
                </span>
              </p>
            )}
            <div
              className="grid gap-px bg-swu-border"
              style={{
                gridTemplateColumns: `repeat(${grid.width}, minmax(0, 1fr))`,
              }}
            >
              {grid.fields.map((field) => (
                <button
                  key={field.fieldIndex}
                  type="button"
                  disabled={!field.selectable}
                  onClick={() => setFieldIndex(field.fieldIndex)}
                  className={`aspect-square border bg-cover bg-center text-[9px] ${
                    typeof field.terrainTileId === 'string'
                      ? field.selectable
                        ? 'border-swu-accent/60 hover:border-swu-accent'
                        : 'border-transparent opacity-70'
                      : field.selectable
                        ? 'bg-swu-surface hover:border-swu-accent'
                        : 'bg-black/40 opacity-50'
                  } ${fieldIndex === field.fieldIndex ? 'ring-2 ring-swu-accent' : ''}`}
                  style={
                    typeof field.terrainTileId === 'string'
                      ? {
                          backgroundImage: `url(${colonyFieldTileImage(field.terrainTileId)})`,
                        }
                      : undefined
                  }
                  title={t('Feld {{fieldIndex}}', { fieldIndex: field.fieldIndex })}
                >
                  {field.selectable ? field.fieldIndex : ''}
                </button>
              ))}
            </div>
            </>
            );
          })()}
          <button
            type="button"
            disabled={!canSubmit || pending}
            onClick={() => void colonize()}
            className="border border-swu-accent px-3 py-1 text-swu-primary disabled:opacity-40"
          >
            {pending
              ? t('Gründe…')
              : isRuins
                ? t('Ruinen übernehmen')
                : t('Kolonie gründen')}
          </button>
        </div>
      </section>
    </div>
  );
}
