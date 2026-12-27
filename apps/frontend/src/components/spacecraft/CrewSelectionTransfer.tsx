import { useCallback, useState } from 'react';
import {
  SPACECRAFT_CREW_POSITION_LABELS,
  stripShipNameBbCode,
  type CrewTransferQuoteDto,
  type CrewTransferSideDto,
  type SpacecraftCrewManagementMemberDto,
  type SpacecraftCrewPosition,
  type TransferEntityRefDto,
  type TransferResultDto,
} from '@swuniverse/shared';
import { api } from '../../services/api';
import { shipImage } from '../../lib/assets';
import { PlanetImg } from '../PlanetImg';
import { useToastSetter } from '../Toast';
import { CrewRankPips } from '../crew/CrewRankPips';
import { useLiveEffect } from '../../hooks/use-live-effect';
import { localeTag, t } from '../../lib/i18n';
import { serverText } from '../../lib/server-text';

type SideKey = 'source' | 'target';
type Placement = { side: SideKey; slot: SpacecraftCrewPosition | null };
type Member = SpacecraftCrewManagementMemberDto;

export const NO_CREW_TRANSFERRED = 'Es konnten keine Crewman transferiert werden';
const label = (slot: SpacecraftCrewPosition) => t(SPACECRAFT_CREW_POSITION_LABELS[slot] ?? slot);
/** Unpositioned crew aboard counts as crewman, like the ship's crew list. */
const group = (slot: SpacecraftCrewPosition | null) => slot ?? 'CREWMAN';

/**
 * STU "Einzelne Crewman transferieren": crew cards of both sides; drag (or select, then "Crew hier zuweisen")
 * onto the other side's positions, then send everything as one transfer.
 */
export function CrewSelectionTransfer({
  source,
  target,
  onTransfer,
}: {
  source: TransferEntityRefDto;
  target: TransferEntityRefDto;
  onTransfer: () => void;
}) {
  const [quote, setQuote] = useState<CrewTransferQuoteDto | null>(null);
  const [staged, setStaged] = useState<Map<number, Placement>>(new Map());
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const setError = useToastSetter('error');
  const setNotice = useToastSetter('info');

  const refresh = useCallback(async (background = false) => {
    const next = await api.get<CrewTransferQuoteDto>(
      `/transfer/quote?transferType=CREW&sourceType=${source.type}&sourceId=${source.id}&targetType=${target.type}&targetId=${target.id}&isUnload=true`,
    );
    setQuote(next);
    if (background) return;
    setStaged(new Map());
    setSelectedId(null);
  }, [source, target]);

  useLiveEffect((background) => {
    void refresh(background).catch((err: unknown) => setError(err instanceof Error ? err.message : t('Transferdaten fehlen')));
  }, [refresh, setError]);

  if (!quote) return <p className="p-3 text-xs text-swu-muted">{t('Lade Crewdaten…')}</p>;

  const origin = new Map<number, Placement>();
  for (const key of ['source', 'target'] as const) {
    for (const member of quote[key].members) origin.set(member.id, { side: key, slot: member.position });
  }
  const members = [...quote.source.members, ...quote.target.members];
  const placement = (id: number) => staged.get(id) ?? origin.get(id)!;
  const on = (side: SideKey) => members.filter((member) => placement(member.id).side === side);
  const crewCount = (side: SideKey) => quote[side].crew - quote[side].members.length + on(side).length;
  const changes = members.filter((member) => placement(member.id).side !== origin.get(member.id)!.side);
  // "Nothing transferable" only concerns the count transfer in one direction; real blockers stop the dialog.
  const blocked = !quote.available && quote.reason && quote.reason !== serverText(NO_CREW_TRANSFERRED) ? quote.reason : null;

  const accepts = (side: SideKey, slot: SpacecraftCrewPosition | null, id: number) => {
    if (blocked) return false;
    const member = members.find((candidate) => candidate.id === id);
    if (!member) return false;
    const from = origin.get(id)!;
    // Back to its own side: it simply returns to where it was.
    if (from.side === side) return placement(id).side !== side;
    if (placement(id).side !== side && crewCount(side) >= quote[side].capacity) return false;
    const position = quote[side].positions.find((entry) => entry.slot === slot);
    if (!position || position.target == null) return true;
    return on(side).filter((other) => other.id !== id && group(placement(other.id).slot) === slot).length < position.target;
  };

  const place = (side: SideKey, slot: SpacecraftCrewPosition | null, id: number) => {
    if (!accepts(side, slot, id)) return;
    setSelectedId(null);
    setStaged((current) => {
      const next = new Map(current);
      if (origin.get(id)!.side === side) next.delete(id);
      else next.set(id, { side, slot: quote[side].type === 'SHIP' ? slot : null });
      return next;
    });
  };

  const transfer = async () => {
    if (!changes.length) return;
    setPending(true);
    try {
      const result = await api.post<TransferResultDto>('/transfer', {
        source,
        target,
        isUnload: true,
        transferType: 'CREW',
        amount: changes.length,
        crew: changes.map((member) => ({ crewId: member.id, slot: placement(member.id).slot })),
      });
      setNotice(result.message);
      await refresh();
      onTransfer();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Crewtransfer fehlgeschlagen'));
    } finally {
      setPending(false);
    }
  };

  const selected = members.find((member) => member.id === selectedId) ?? null;

  const card = (member: Member) => {
    const best = [...member.expertise].sort((a, b) => b.amount - a.amount)[0];
    const moved = staged.has(member.id);
    return (
      <div
        key={member.id}
        draggable={!blocked}
        onDragStart={(event) => event.dataTransfer.setData('text/plain', String(member.id))}
        className={`flex items-center gap-2 border p-1 ${member.id === selectedId ? 'border-swu-accent' : moved ? 'border-swu-primary' : 'border-swu-border'} bg-black/30`}
      >
        {member.portraitUrl && <img src={member.portraitUrl} width={32} height={32} alt="" className="size-8 object-contain" />}
        <button
          type="button"
          aria-pressed={member.id === selectedId}
          aria-label={t('{{name}} auswählen', { name: member.name })}
          disabled={!!blocked}
          onClick={() => setSelectedId((current) => (current === member.id ? null : member.id))}
          className="min-w-0 flex-1 text-left"
        >
          <span className="block font-bold text-swu-muted">{member.name}</span>
          <span className="block">{member.rankLabel}</span>
          <CrewRankPips rank={member.rank} />
          <span className="block text-[0.7rem]">
            {best ? `${label(best.position)}: ${best.amount.toLocaleString(localeTag())} XP` : <i className="text-swu-muted">{t('Noch keine Erfahrung')}</i>}
          </span>
        </button>
      </div>
    );
  };

  const dropzone = (side: SideKey, slot: SpacecraftCrewPosition | null, title: string, count: string, crew: Member[], free: number) => {
    const canTake = (id: number) => accepts(side, slot, id);
    return (
      <section
        key={`${side}-${slot ?? 'all'}`}
        aria-label={`${title} (${stripShipNameBbCode(quote[side].name)})`}
        className="border border-swu-border"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          place(side, slot, Number(event.dataTransfer.getData('text/plain')));
        }}
      >
        <h4 className="flex justify-between bg-swu-surface px-1 py-0.5 font-bold">
          <span>{title}</span>
          <span>{count}</span>
        </h4>
        <div className="grid gap-1 p-1">
          {crew.map(card)}
          {Array.from({ length: free }, (_, index) => (
            <div key={index} className="pl-4 italic text-swu-muted">{t('Freier Posten')}</div>
          ))}
          <button
            type="button"
            disabled={!selected || !canTake(selected.id)}
            onClick={() => selected && place(side, slot, selected.id)}
            aria-label={t('Crew hier zuweisen: {{title}} ({{name}})', { title, name: stripShipNameBbCode(quote[side].name) })}
            className="border border-dashed border-swu-border p-2 italic text-swu-muted enabled:hover:border-swu-accent enabled:hover:text-swu-accent disabled:opacity-60"
          >
            {t('Crew hier zuweisen')}
          </button>
        </div>
      </section>
    );
  };

  const column = (side: SideKey) => {
    const crew = on(side);
    if (quote[side].type !== 'SHIP')
      return dropzone(side, null, t('Crewman'), t('{{total}} zugewiesen', { total: crew.length }), crew, 0);
    return quote[side].positions.map(({ slot, target: seats }) => {
      const holders = crew.filter((member) => group(placement(member.id).slot) === slot);
      return dropzone(
        side,
        slot,
        label(slot),
        seats == null ? t('{{total}} zugewiesen', { total: holders.length }) : `${holders.length} / ${seats}`,
        holders,
        seats == null ? 0 : Math.max(0, seats - holders.length),
      );
    });
  };

  const info = (side: SideKey) => {
    const entity: CrewTransferSideDto = quote[side];
    return (
      <div className="grid content-start justify-items-center gap-1 text-center">
        <strong>{stripShipNameBbCode(entity.name)}</strong>
        {entity.planet ? (
          <PlanetImg classId={entity.planet.classId} name={entity.planet.name} objectType={entity.planet.objectType} thumbnail className="size-12 object-contain" />
        ) : (
          entity.shipClassId != null && <img src={shipImage(entity.shipClassId, entity.shipClassKey)} alt="" className="h-10 object-contain" />
        )}
        <span>
          {t('Crew: {{side}} / {{capacity}}', { side: crewCount(side), capacity: entity.capacity })}
        </span>
        {entity.type === 'SHIP' && <span>{t('Mindestbestand: {{minimum}}', { minimum: entity.minimum })}</span>}
      </div>
    );
  };

  return (
    <div className="space-y-2 p-3 text-xs">
      {blocked && <p role="alert" className="text-red-300">{blocked}</p>}
      <div className="grid max-h-[60vh] gap-2 overflow-y-auto md:grid-cols-[9rem_1fr_1fr_9rem]">
        {info('source')}
        <div className="grid content-start gap-1">{column('source')}</div>
        <div className="grid content-start gap-1">{column('target')}</div>
        {info('target')}
      </div>
      <div className="flex gap-2 border-t border-swu-border pt-2">
        <button
          type="button"
          disabled={pending || !changes.length}
          onClick={() => void transfer()}
          className="border border-swu-accent px-2 py-0.5 text-swu-primary disabled:opacity-40"
        >
          {t('Transferieren')}
        </button>
        <button
          type="button"
          disabled={pending || !staged.size}
          onClick={() => {
            setStaged(new Map());
            setSelectedId(null);
          }}
          className="border border-swu-border px-2 py-0.5 disabled:opacity-40"
        >
          {t('Zurücksetzen')}
        </button>
      </div>
    </div>
  );
}
