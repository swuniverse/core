import { PlayerName } from '../PlayerName';
import { ShipName } from '../ShipName';
import { shipImage } from '../../lib/assets';
import { Link } from 'react-router-dom';
import type {
  SpacecraftAlertState,
  StarmapContactDto,
} from '@swuniverse/shared';
import {
  CONTACT_REASON_LABELS,
  CONTACT_STANCE_LABELS,
} from './starmap-contact-labels';
import type { StarmapContactBundle } from './StarmapShipOverlay';
import { t } from '../../lib/i18n';

const ALERT_LABELS: Record<SpacecraftAlertState, string> = {
  get GREEN() { return t('Grün'); },
  get YELLOW() { return t('Gelb'); },
  get RED() { return t('Rot'); },
};

const STATUS_LABELS: Record<string, string> = {
  get IDLE() { return t('Bereit'); },
  get IN_COMBAT() { return t('Im Kampf'); },
};

interface StarmapContactPanelProps {
  bundle: StarmapContactBundle;
  systemName: (systemId: number) => string | null;
  onClose: () => void;
}

function locationText(
  contact: StarmapContactDto,
  systemName: (systemId: number) => string | null,
) {
  const { location } = contact;
  if (location.scope === 'GALAXY') return `${location.x}|${location.y}`;
  const name = systemName(location.systemId) ?? t('System {{systemId}}', { systemId: location.systemId });
  return `${name} · ${location.x}|${location.y}`;
}

/** Shows exactly the data the server delivered for the selected marker. */
export function StarmapContactPanel({
  bundle,
  systemName,
  onClose,
}: StarmapContactPanelProps) {
  const title = t('Schiffe auf Feld {{label}}', { label: bundle.label });
  return (
    <section
      aria-label={title}
      className="rounded-lg border border-swu-border bg-swu-surface p-3 space-y-2"
    >
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-bold text-swu-muted">{title}</h4>
        <button
          type="button"
          onClick={onClose}
          className="text-xs text-swu-muted hover:text-swu-primary"
          aria-label={t('Auswahl schließen')}
        >
          ×
        </button>
      </div>
      <ul className="space-y-2">
        {bundle.contacts.map((contact) => (
          <li
            key={contact.spacecraftId}
            className="border-t border-swu-border pt-2 first:border-t-0 first:pt-0 space-y-0.5"
          >
            <p className="text-xs font-bold text-swu-primary">
              {contact.reason === 'OWN' ? (
                <Link
                  to={`/spacecraft/${contact.spacecraftId}`}
                  className="text-swu-accent hover:underline"
                >
                  <ShipName name={contact.spacecraftName} />
                </Link>
              ) : (
                <ShipName name={contact.spacecraftName} />
              )}
            </p>
            <p className="text-xs text-swu-muted">
              {CONTACT_REASON_LABELS[contact.reason]}
              {contact.stance && ` · ${CONTACT_STANCE_LABELS[contact.stance]}`}
            </p>
            {contact.ownerName && (
              <p className="text-xs text-swu-muted"><PlayerName name={contact.ownerName} /></p>
            )}
            {contact.alliance && (
              <p className="text-xs text-swu-muted">{contact.alliance.name}</p>
            )}
            <p className="text-xs text-swu-muted">
              {locationText(contact, systemName)}
            </p>
            {contact.management && (
              <>
                <div className="flex items-center gap-2">
                  <img
                    src={shipImage(
                      contact.shipClassId,
                      contact.management.shipClassKey,
                    )}
                    alt={contact.management.shipClassName}
                    className="h-8 w-12 object-contain"
                  />
                  <span className="text-xs text-swu-muted">
                    {contact.management.shipClassName}
                  </span>
                </div>
                <p className="text-xs text-swu-muted">
                  {STATUS_LABELS[contact.management.status] ??
                    contact.management.status}
                </p>
                <p className="text-xs text-swu-muted">
                  {t('Alarmstufe {{value}}', { value: ALERT_LABELS[contact.management.alertState] })}
                </p>
                <p className="text-xs text-swu-muted">
                  {t('Hülle {{hull}}/{{hullMax}}', { hull: contact.management.hull, hullMax: contact.management.hullMax })}
                </p>
                <p className="text-xs text-swu-muted">
                  {t('Schilde {{shields}}/{{shieldsMax}}', { shields: contact.management.shields, shieldsMax: contact.management.shieldsMax })}
                </p>
                <p className="text-xs text-swu-muted">
                  {t('Energie {{energy}}/{{energyMax}}', { energy: contact.management.energy, energyMax: contact.management.energyMax })}
                </p>
                <p className="text-xs text-swu-muted">
                  {t('Hyperantrieb {{warpdrive}}/{{warpdriveMax}}', { warpdrive: contact.management.warpdrive, warpdriveMax: contact.management.warpdriveMax })}
                </p>
                <p className="text-xs text-swu-muted">
                  {t('Crew {{crew}}/{{crewMax}}', { crew: contact.management.crew, crewMax: contact.management.crewMax })}
                </p>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
