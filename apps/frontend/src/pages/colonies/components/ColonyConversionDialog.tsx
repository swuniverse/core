import { useEffect, useState } from 'react';
import type {
  ColonyConversionDto,
  ColonyConversionPreviewDto,
} from '@swuniverse/shared';
import { api } from '../../../services/api';
import { buildingImage, colonyFieldTileImage } from '../../../lib/assets';
import {
  BONUS_MARKER_FRAME_CLASS,
  BONUS_MARKER_META,
  BonusMarkerBadge,
} from '../../../lib/bonus-markers';
import { useToastSetter } from '../../../components/Toast';
import { localeTag, t } from '../../../lib/i18n';

type ZoneSlot = 1 | 2 | 3;
const url = (colonyId: number) => `/colonization/colonies/${colonyId}/conversion`;

/** Hinweis in alten STU-Kolonien; nichts bei SWU-Kolonien und Asteroiden. */
export function ColonyConversionNotice({ colonyId }: { colonyId: number }) {
  const [info, setInfo] = useState<ColonyConversionDto | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setInfo(null);
    api
      .get<ColonyConversionDto>(url(colonyId))
      .then((result) => !cancelled && setInfo(result))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [colonyId]);
  if (!info?.archetype) return null;
  return (
    <section className="border border-amber-500/40 bg-amber-950/20 px-3 py-2 text-xs text-amber-100">
      <p>
        {t('Alte STU-Kolonie: ohne Ökosystem, Solarertrag und SWU-Bonusmarker. Du kannst sie in eine SWU-Kolonie ({{archetype}}) umwandeln.', { archetype: info.archetype })}
      </p>
      {info.reason && <p className="mt-1 text-amber-300">{info.reason}</p>}
      <button
        type="button"
        disabled={!info.eligible}
        onClick={() => setOpen(true)}
        className="mt-2 border border-swu-accent px-2 py-1 text-swu-primary disabled:opacity-40"
      >
        {t('In SWU-Kolonie umwandeln')}
      </button>
      {open && (
        <ColonyConversionDialog
          colonyId={colonyId}
          info={info}
          onClose={() => setOpen(false)}
          // shortcut: volle Neuladung statt gezieltem Refresh von Karte, Detail und Ökosystem; einmalige Aktion.
          onConverted={() => window.location.reload()}
        />
      )}
    </section>
  );
}

export function ColonyConversionDialog({
  colonyId,
  info,
  onClose,
  onConverted,
}: {
  colonyId: number;
  info: ColonyConversionDto;
  onClose: () => void;
  onConverted: () => void;
}) {
  const [zoneSlot, setZoneSlot] = useState<ZoneSlot | null>(null);
  const [preview, setPreview] = useState<ColonyConversionPreviewDto | null>(null);
  const [pending, setPending] = useState(false);
  const setError = useToastSetter('error');

  async function selectZone(slot: ZoneSlot) {
    setZoneSlot(slot);
    setPreview(null);
    try {
      const result = await api.get<ColonyConversionDto>(`${url(colonyId)}?zoneSlot=${slot}`);
      setPreview(result.preview);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('Vorschau fehlgeschlagen'));
    }
  }

  async function convert() {
    if (!preview?.possible || zoneSlot == null) return;
    setPending(true);
    try {
      await api.post(url(colonyId), { zoneSlot });
      onConverted();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('Umwandlung fehlgeschlagen'));
    } finally {
      setPending(false);
    }
  }

  const surface = preview?.fields.filter((field) => field.layer === 'SURFACE') ?? [];
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('Kolonie umwandeln')}
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"
    >
      <section className="max-h-full w-full max-w-3xl overflow-y-auto border border-swu-border bg-swu-bg text-xs">
        <header className="flex justify-between border-b border-swu-border px-3 py-2">
          <h3 className="font-bold text-swu-primary">{t('In SWU-Kolonie umwandeln')}</h3>
          <button type="button" onClick={onClose} disabled={pending}>
            {t('Schließen')}
          </button>
        </header>
        <div className="space-y-3 p-3">
          <p className="text-swu-muted">
            {t('Die Kolonie bekommt eine neue Oberfläche der gewählten Zone. Gebäude werden umgesetzt; was nicht passt, wird abgerissen und mit vollen Baukosten ins Lager erstattet. Lager, Crew und Schiffe bleiben. Die Umwandlung ist nicht umkehrbar.')}
          </p>
          <div className="grid gap-2 sm:grid-cols-3">
            {info.zones.map((zone) => (
              <button
                key={zone.zoneSlot}
                type="button"
                disabled={!zone.colonizable || pending}
                onClick={() => void selectZone(zone.zoneSlot)}
                className={`border p-2 text-left disabled:opacity-40 ${
                  zoneSlot === zone.zoneSlot ? 'border-swu-accent bg-swu-surface' : 'border-swu-border'
                }`}
              >
                <span className="block font-bold text-swu-primary">{zone.label}</span>
                <span className="block text-swu-muted">
                  {zone.primaryBiome ?? t('Unbekannt')}
                  {zone.secondaryBiome ? ` · ${zone.secondaryBiome}` : ''}
                </span>
                {zone.temperatureRangeK && (
                  <span className="block text-swu-muted">
                    {Math.round(zone.temperatureRangeK[0])} – {Math.round(zone.temperatureRangeK[1])} K
                  </span>
                )}
                {zone.solarOutputTJ != null && (
                  <span className="block text-swu-accent">
                    {t('Solar {{solarOutputTJ}} TJ', { solarOutputTJ: zone.solarOutputTJ.toLocaleString(localeTag()) })}
                  </span>
                )}
                {zone.ores.map((ore) => (
                  <span key={ore.name} className="block text-swu-muted">
                    {ore.name} [{ore.sources} {ore.sources === 1 ? t('Quelle') : t('Quellen')}]
                  </span>
                ))}
              </button>
            ))}
          </div>

          {zoneSlot != null && !preview && <p className="text-swu-muted">{t('Lade Vorschau…')}</p>}
          {preview && (
            <>
              <div
                className="grid gap-px border border-swu-border/40 bg-swu-border/40"
                style={{ gridTemplateColumns: `repeat(${preview.surfaceWidth}, minmax(0, 1fr))` }}
              >
                {surface.map((field) => {
                  const marker = field.bonusMarker ? BONUS_MARKER_META[field.bonusMarker] : null;
                  return (
                    <div
                      key={field.fieldIndex}
                      title={field.buildingName ?? undefined}
                      className={`relative ${marker ? BONUS_MARKER_FRAME_CLASS : ''}`}
                    >
                      <img
                        src={colonyFieldTileImage(field.terrainTileId)}
                        alt=""
                        className="aspect-square w-full object-cover"
                      />
                      {field.buildingId != null && (
                        <img
                          src={buildingImage(field.buildingId)}
                          alt={field.buildingName ?? ''}
                          className="absolute inset-0 h-full w-full object-contain"
                        />
                      )}
                      {marker && (
                        <BonusMarkerBadge emoji={marker.emoji} title={`${marker.label} – ${marker.effect}`} />
                      )}
                    </div>
                  );
                })}
              </div>
              <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1">
                <dt className="text-swu-muted">{t('Umgesetzt')}</dt>
                <dd className="text-swu-primary">
                  {preview.kept.map((entry) => `${entry.count}× ${entry.name}`).join(', ') || '–'}
                </dd>
                <dt className="text-swu-muted">{t('Abgerissen')}</dt>
                <dd className="text-swu-primary">
                  {preview.refunded.map((entry) => `${entry.count}× ${entry.name}`).join(', ') || '–'}
                </dd>
                {preview.refunds.length > 0 && (
                  <>
                    <dt className="text-swu-muted">{t('Erstattung')}</dt>
                    <dd className="text-swu-primary">
                      {preview.refunds
                        .map((refund) => `${refund.amount.toLocaleString(localeTag())} ${refund.name}`)
                        .join(', ')}
                    </dd>
                  </>
                )}
                <dt className="text-swu-muted">{t('Energie')}</dt>
                <dd className="text-swu-primary">
                  {preview.energy.before} → {preview.energy.after}
                </dd>
                <dt className="text-swu-muted">{t('Wohnraum')}</dt>
                <dd className="text-swu-primary">
                  {preview.housing.before} → {preview.housing.after}
                </dd>
              </dl>
              {!preview.possible && (
                <p className="text-red-300">{t('In dieser Zone findet die Kommandozentrale kein Feld.')}</p>
              )}
            </>
          )}

          <button
            type="button"
            disabled={!preview?.possible || pending}
            onClick={() => void convert()}
            className="border border-swu-accent px-3 py-1 text-swu-primary disabled:opacity-40"
          >
            {pending ? t('Wandle um…') : t('Endgültig umwandeln')}
          </button>
        </div>
      </section>
    </div>
  );
}
