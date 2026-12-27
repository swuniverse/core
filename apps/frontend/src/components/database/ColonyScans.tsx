import { stripShipNameBbCode } from '@swuniverse/shared';
import { PlayerName } from '../PlayerName';
import { BbCodeText } from '../BbCodeText';
import { Link } from 'react-router-dom';
import type { ColonyScanProjectionDto } from '@swuniverse/shared';
import { localeTag, t } from '../../lib/i18n';

export type ColonyScanProjection = ColonyScanProjectionDto & {
  system?: { id: number | null; discovered: boolean; name: string | null };
};

export function ColonyScans({
  scans,
  onOpen,
  onDelete,
}: {
  scans: ColonyScanProjection[];
  onOpen: (scan: ColonyScanProjection) => void;
  onDelete: (scanId: number) => void;
}) {
  return (
    <section className="border border-swu-border bg-black/30">
      <h2 className="border-b border-swu-border px-3 py-2 font-bold text-swu-primary">
        {t('Neueste zugängliche Kolonie-Scans')}
      </h2>
      {scans.length === 0 ? (
        <p className="p-3 text-sm text-swu-muted">
          {t('Keine zugänglichen Kolonie-Scans.')}
        </p>
      ) : (
        <ul className="divide-y divide-swu-border/60">
          {scans.map((scan) => {
            const current = scan.current.colony;
            const ownerChanged =
              current?.owner != null &&
              !current.isAbandoned &&
              (current.owner.id !== scan.snapshot.owner.id ||
                current.owner.username !== scan.snapshot.owner.username);
            return (
              <li key={scan.id} className="space-y-1 px-3 py-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">
                    <BbCodeText text={scan.snapshot.colonyName ?? t('Unbenannte Kolonie')} as="span" inlineOnly />
                  </span>
                  <span className="text-xs text-swu-muted">
                    <span>
                      {scan.provenance === 'OWN'
                        ? t('eigener Scan')
                        : t('Allianz-Scan')}
                    </span>{' '}
                    {t('· Scanner:')}{' '}<PlayerName name={scan.scanner.username ?? `#${scan.scanner.id}`} />
                  </span>
                  {scan.canDelete && (
                    <button
                      type="button"
                      aria-label={t('Scan {{id}} löschen', { id: scan.id })}
                      onClick={() => onDelete(scan.id)}
                      className="ml-auto text-xs text-red-300 hover:text-red-200"
                    >
                      {t('Löschen')}
                    </button>
                  )}
                </div>
                <p className="text-xs text-swu-muted">
                  {t('Snapshot vom {{value}} · damaliger Besitzer:', { value: new Date(scan.snapshot.scannedAt).toLocaleString(localeTag()) })}{' '}
                  <PlayerName name={scan.snapshot.owner.username ?? 'unbekannt'} />
                </p>
                {scan.system?.discovered && scan.system.id != null && (
                  <p className="text-xs text-swu-muted">
                    {t('System:')}{' '}
                    <Link
                      to={`/database/systems/${scan.system.id}`}
                      className="text-swu-accent hover:underline"
                    >
                      {scan.system.name}
                    </Link>
                  </p>
                )}
                {current ? (
                  <p className="text-xs">
                    {t('Aktuell:')}{' '}<span>{current.name}</span>{' '}{t('auf Feld {{posX}}:{{posY}}', { posX: current.posX, posY: current.posY })}
                    {current.owner ? <>{' '}{t('· Besitzer:')}{' '}<PlayerName name={current.owner.username ?? 'unbekannt'} /></> : ` ${t('· aufgegeben')}`}
                    {ownerChanged && (
                      <span className="ml-2 text-amber-200">
                        {t('Besitzerwechsel seit dem Scan')}
                      </span>
                    )}
                    {current.isAbandoned && (
                      <span className="ml-2 text-amber-200">
                        {t('Kolonie aufgegeben')}
                      </span>
                    )}
                  </p>
                ) : (
                  <p className="text-xs text-amber-200">
                    {t('Kolonie existiert heute nicht mehr.')}
                  </p>
                )}
                <button
                  type="button"
                  aria-label={t('Gespeicherte Oberfläche von {{value}} öffnen', { value: stripShipNameBbCode(scan.snapshot.colonyName ?? t('dieser Kolonie')) })}
                  onClick={() => onOpen(scan)}
                  className="text-xs text-swu-accent hover:underline"
                >
                  {t('Gespeicherte Oberfläche untersuchen')}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function ColonySurfaceDialog({
  scan,
  onClose,
}: {
  scan: ColonyScanProjection;
  onClose: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('Gespeicherte Oberfläche')}
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="max-h-[90vh] w-full max-w-2xl overflow-auto border border-swu-border bg-swu-bg p-3">
        <header className="mb-3 flex items-center justify-between border-b border-swu-border pb-2">
          <h2 className="font-bold text-swu-primary">
            {t('Gespeicherte Oberfläche:')}{' '}
            <BbCodeText text={scan.snapshot.colonyName ?? t('Unbenannte Kolonie')} as="span" inlineOnly />
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-swu-muted"
          >
            {t('Schließen')}
          </button>
        </header>
        <p className="mb-3 text-xs text-swu-muted">
          {t('Informationsansicht der beim Scan gespeicherten Oberfläche; keine taktischen Aktionen verfügbar.')}
        </p>
        <p className="mb-2 text-xs text-swu-muted">
          {t('Größe: {{width}} × {{height}} · {{total}} gespeicherte Felder', { width: scan.snapshot.surface.width ?? '?', height: scan.snapshot.surface.height ?? '?', total: scan.snapshot.surface.fields.length })}
        </p>
        <ul className="grid gap-1 sm:grid-cols-2">
          {scan.snapshot.surface.fields.map((field) => (
            <li
              key={field.fieldIndex}
              className="border border-swu-border/60 p-2 text-xs"
            >
              {t('Feld {{fieldIndex}} · Typ {{fieldType}}{{value}}', { fieldIndex: field.fieldIndex, fieldType: field.fieldType, value: field.buildingName ? ` · ${field.buildingName}` : '' })}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
