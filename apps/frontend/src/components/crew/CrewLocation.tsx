import { Link } from 'react-router-dom';
import type { DatabaseCrewMemberDto, SpaceLocationDto } from '@swuniverse/shared';
import { shipImage } from '../../lib/assets';
import { PlanetImg } from '../PlanetImg';
import { t } from '../../lib/i18n';

type LocatedMember = Pick<DatabaseCrewMemberDto, 'location' | 'onForeignStation' | 'positionLabel'>;

export function sectorText(sector: SpaceLocationDto | null | undefined) {
  if (!sector) return null;
  return sector.scope === 'SYSTEM' ? t('System {{systemId}} · {{x}}|{{y}}', { systemId: sector.systemId, x: sector.x, y: sector.y }) : `${sector.x}|${sector.y}`;
}

/** STU crew card location line. */
export function locationLabel(member: LocatedMember) {
  switch (member.location?.type) {
    case 'COLONY':
      return t('Auf der Kolonie stationiert');
    case 'ESCAPE_POD':
      return t('In Rettungskapsel');
    case 'TRADE_POST':
      return t('Am Handelsposten stationiert');
    case 'STATION':
    case 'SHIP': {
      const service = member.positionLabel ? t('Dient als {{positionLabel}}', { positionLabel: member.positionLabel }) : t('Ohne Position im Dienst');
      return member.onForeignStation ? t('Auf fremder Station · {{service}}', { service }) : service;
    }
    default:
      return t('Keinem Schiff zugeteilt');
  }
}

/** STU `crew-management-assignment`: hull or planet image, label, the name (linked for own ships and stations) and sector. */
export function CrewLocation({ member }: { member: LocatedMember }) {
  const place = member.location;
  if (!place) return <div className="text-xs italic text-swu-muted">{locationLabel(member)}</div>;
  const sector = sectorText(place.sector);
  return (
    <div className="flex min-h-[42px] items-center gap-2 border border-swu-border bg-black/40 p-1 text-xs">
      {place.planet ? (
        <PlanetImg
          classId={place.planet.classId}
          name={place.planet.name}
          objectType={place.planet.objectType}
          thumbnail
          className="h-9 w-[52px] object-contain"
          emojiClassName="text-xl"
        />
      ) : (
        place.shipClassId != null && <img src={shipImage(place.shipClassId, place.shipClassKey)} alt="" className="h-9 w-[52px] object-contain" />
      )}
      <div className="min-w-0">
        <div className="text-[0.7rem] text-swu-muted">{locationLabel(member)}</div>
        <div className="font-bold break-words text-swu-accent">
          {(place.type === 'SHIP' || place.type === 'STATION') && place.own ? (
            <Link to={`/spacecraft/${place.id}`} className="hover:text-swu-primary">
              {place.name}
            </Link>
          ) : (
            place.name
          )}
          {sector && <span className="ml-2 font-mono font-normal text-swu-muted">{sector}</span>}
        </div>
      </div>
    </div>
  );
}
