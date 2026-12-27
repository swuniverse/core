import { useState } from 'react';
import {
  SPACECRAFT_CREW_POSITION_LABELS,
  type SpacecraftCrewManagementDto,
  type SpacecraftCrewManagementMemberDto,
  type SpacecraftCrewPosition,
} from '@swuniverse/shared';
import { api } from '../../services/api';
import { useToastSetter } from '../Toast';
import { CrewmanDetails } from '../crew/CrewmanDetails';
import { localeTag, t } from '../../lib/i18n';

type Member = SpacecraftCrewManagementMemberDto;
type Position = SpacecraftCrewManagementDto['positions'][number];

const label = (position: SpacecraftCrewPosition) => t(SPACECRAFT_CREW_POSITION_LABELS[position] ?? position);
const hasSeat = (position: Position) => position.target == null || position.crew.length < position.target;

/**
 * STU ShowCrewAssignmentManagement: one section per position; drag a card onto a section with a
 * free seat to move it, or onto another card to swap. Without a mouse: select a card, then a target.
 */
export function CrewAssignmentManagement({
  shipId,
  crew,
  onChange,
  onClose,
}: {
  shipId: number;
  crew: SpacecraftCrewManagementDto;
  onChange: (crew: SpacecraftCrewManagementDto) => void;
  onClose: () => void;
}) {
  const setError = useToastSetter('error');
  const members = [...crew.positions.flatMap((position) => position.crew), ...crew.unassignedCrew];
  const [names, setNames] = useState<Record<number, string>>(
    () => Object.fromEntries(members.map((member) => [member.id, member.name])),
  );
  const [crewName, setCrewName] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selected = members.find((member) => member.id === selectedId) ?? null;

  const run = async (request: Promise<SpacecraftCrewManagementDto>, failure: string) => {
    try {
      const next = await request;
      onChange(next);
      setNames(Object.fromEntries(
        [...next.positions.flatMap((position) => position.crew), ...next.unassignedCrew].map((member) => [member.id, member.name]),
      ));
    } catch (err) {
      setError(err instanceof Error ? err.message : failure);
    }
  };

  // Rename and promotion go through the crew (STU RenameCrewman/PromoteCrew), then the ship roster reloads.
  const reload = () => api.get<SpacecraftCrewManagementDto>(`/spacecraft/${shipId}/crew`);
  const assign = (crewId: number, slot: SpacecraftCrewPosition, swapCrewId?: number) => {
    setSelectedId(null);
    void run(
      api.patch(`/spacecraft/${shipId}/crew/${crewId}/slot`, swapCrewId == null ? { slot } : { slot, swapCrewId }),
      t('Position konnte nicht geändert werden'),
    );
  };
  const moveTo = (crewId: number, position: Position) => {
    const member = members.find((candidate) => candidate.id === crewId);
    if (!member || member.position === position.slot || !hasSeat(position)) return;
    assign(crewId, position.slot);
  };
  const swapWith = (crewId: number, other: Member) => {
    if (crewId === other.id || !other.position) return;
    assign(crewId, other.position, other.id);
  };
  const releaseForeign = async (crewId: number) => {
    try {
      await api.post(`/spacecraft/${shipId}/crew/${crewId}/release`, {});
      onChange(await api.get<SpacecraftCrewManagementDto>(`/spacecraft/${shipId}/crew`));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Crew konnte nicht abgelegt werden'));
    }
  };

  const card = (member: Member) => (
    <CrewCard
      key={member.id}
      member={member}
      selected={member.id === selectedId}
      swapCandidate={selected && selected.id !== member.id && member.position ? selected : null}
      name={names[member.id] ?? member.name}
      onNameChange={(name) => setNames((current) => ({ ...current, [member.id]: name }))}
      onRename={() =>
        void run(
          api.patch(`/database/crew/${member.id}/name`, { name: names[member.id] }).then(reload),
          t('Crewmitglied konnte nicht umbenannt werden'),
        )
      }
      onPromote={() =>
        void run(api.post(`/database/crew/${member.id}/promote`, {}).then(reload), t('Crewmitglied konnte nicht befördert werden'))
      }
      onSelect={() => setSelectedId((current) => (current === member.id ? null : member.id))}
      onSwap={(crewId) => swapWith(crewId, member)}
    />
  );

  return (
    <div role="dialog" aria-modal="true" aria-label={t('Crewposten verwalten')} className="fixed inset-0 z-[60] grid place-items-center bg-black/80 p-4">
      <section className="max-h-[90vh] w-full max-w-4xl overflow-y-auto border border-swu-border bg-swu-bg p-4 text-xs shadow-xl">
        <header className="mb-3 flex items-center justify-between">
          <h3 className="font-bold text-swu-primary">{t('Crewposten verwalten')}</h3>
          <button type="button" onClick={onClose}>{t('Zur Schiffsinformation')}</button>
        </header>
        <p className="mb-3 text-swu-muted">
          {t('Crew auf einen Posten ziehen oder auf ein anderes Crewmitglied zum Tauschen. Alternativ auswählen und dann das Ziel wählen.')}
        </p>
        <div className="mb-3 flex gap-2">
          <label>
            {t('Crewname')}
            <input value={crewName} onChange={(event) => setCrewName(event.target.value)} className="ml-2 border border-swu-border bg-swu-surface px-2 py-1" />
          </label>
          <button
            type="button"
            onClick={() => void run(api.patch(`/spacecraft/${shipId}/crew/name`, { name: crewName }), t('Crew konnte nicht umbenannt werden'))}
            className="border border-swu-border px-2"
          >
            {t('Gesamte Crew umbenennen')}
          </button>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {crew.positions.map((position) => {
            const open = hasSeat(position);
            const free = position.target == null ? 0 : Math.max(0, position.target - position.crew.length);
            return (
              <section
                key={position.slot}
                aria-label={label(position.slot)}
                className="border border-swu-border p-2"
                onDragOver={(event) => {
                  if (open) event.preventDefault();
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  moveTo(Number(event.dataTransfer.getData('text/plain')), position);
                }}
              >
                <h4 className="font-bold text-swu-primary">
                  {label(position.slot)} ·{' '}
                  {position.target == null ? t('{{total}} zugewiesen', { total: position.crew.length }) : `${position.crew.length} / ${position.target}`}
                </h4>
                {position.crew.map(card)}
                {Array.from({ length: free }, (_, index) => (
                  <div key={index} className="mt-2 border border-dashed border-swu-border p-2 text-swu-muted">{t('Freier Posten')}</div>
                ))}
                {selected && selected.position !== position.slot && open && (
                  <button
                    type="button"
                    onClick={() => moveTo(selected.id, position)}
                    aria-label={t('{{name}} als {{slot}} einsetzen', { name: selected.name, slot: label(position.slot) })}
                    className="mt-2 w-full border border-swu-primary px-2 py-1 text-swu-primary"
                  >
                    {t('Crew hier zuweisen')}
                  </button>
                )}
              </section>
            );
          })}
        </div>
        {crew.unassignedCrew.length > 0 && (
          <section aria-label={t('Ohne Posten')} className="mt-3 border border-swu-border p-2">
            <h4 className="font-bold">{t('Ohne Posten')}</h4>
            {crew.unassignedCrew.map(card)}
          </section>
        )}
        {!!crew.foreignCrew?.length && (
          <section aria-label={t('Fremde Crew')} className="mt-3 border border-swu-border p-2">
            <h4 className="font-bold">{t('Gast-Crew')}</h4>
            {crew.foreignCrew.map((member) => (
              <div key={member.id}>
                {member.name}{' '}
                <button
                  type="button"
                  onClick={() => void releaseForeign(member.id)}
                  aria-label={t('{{name}} in Rettungskapsel ablegen', { name: member.name })}
                  className="ml-2 text-swu-accent"
                >
                  {t('Ablegen')}
                </button>
              </div>
            ))}
          </section>
        )}
      </section>
    </div>
  );
}

function CrewCard({
  member,
  selected,
  swapCandidate,
  name,
  onNameChange,
  onRename,
  onPromote,
  onSelect,
  onSwap,
}: {
  member: Member;
  selected: boolean;
  swapCandidate: Member | null;
  name: string;
  onNameChange: (name: string) => void;
  onRename: () => void;
  onPromote: () => void;
  onSelect: () => void;
  onSwap: (crewId: number) => void;
}) {
  const [showDetails, setShowDetails] = useState(false);
  return (
    <div
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData('text/plain', String(member.id));
        event.dataTransfer.effectAllowed = 'move';
      }}
      onDragOver={(event) => {
        if (member.position) event.preventDefault();
      }}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onSwap(Number(event.dataTransfer.getData('text/plain')));
      }}
      className={`mt-2 grid cursor-grab gap-1 border p-2 ${selected ? 'border-swu-primary' : 'border-swu-border'}`}
    >
      <div className="flex items-start gap-2">
        {member.portraitUrl && <img src={member.portraitUrl} width={51} height={52} alt={`${member.speciesLabel} ${member.name}`} />}
        <div className="grid gap-0.5">
          <strong>{member.name}</strong>
          <span>
            {member.speciesLabel}
          </span>
          <span>
            {member.rankLabel} ·{' '}
            {member.expertise.map((skill) => `${label(skill.position)}: ${t('{{amount}} Expertise', { amount: skill.amount.toLocaleString(localeTag()) })}`).join(', ') ||
              t('Noch keine Erfahrung')}
          </span>
        </div>
      </div>
      <div className="flex flex-wrap gap-1">
        <button type="button" aria-pressed={selected} aria-label={t('{{name}} auswählen', { name: member.name })} onClick={onSelect} className="border border-swu-border px-2">
          {selected ? t('Ausgewählt') : t('Auswählen')}
        </button>
        {swapCandidate && (
          <button
            type="button"
            aria-label={t('{{name}} mit {{name2}} tauschen', { name: swapCandidate.name, name2: member.name })}
            onClick={() => onSwap(swapCandidate.id)}
            className="border border-swu-primary px-2 text-swu-primary"
          >
            {t('Tauschen')}
          </button>
        )}
        {member.promotion && (
          <button type="button" aria-label={t('{{name}} zum {{label}} befördern', { name: member.name, label: member.promotion.label })} onClick={onPromote} className="border border-swu-border px-2">
            {t('Zum {{label}} befördern', { label: member.promotion.label })}
          </button>
        )}
        <button
          type="button"
          aria-expanded={showDetails}
          aria-label={t('Details zu {{name}}', { name: member.name })}
          onClick={() => setShowDetails((open) => !open)}
          className="border border-swu-border px-2"
        >
          {t('Details')}
        </button>
      </div>
      {showDetails && (
        <CrewmanDetails crewId={member.id} version={`${member.rank}:${member.expertise.map((skill) => skill.amount).join(',')}`} />
      )}
      <div className="flex gap-1">
        <input
          aria-label={t('Name von {{name}}', { name: member.name })}
          value={name}
          onChange={(event) => onNameChange(event.target.value)}
          className="min-w-0 flex-1 border border-swu-border bg-swu-surface px-1"
        />
        <button type="button" aria-label={t('{{name}} umbenennen', { name: member.name })} onClick={onRename} className="border border-swu-border px-2">
          {t('Umbenennen')}
        </button>
      </div>
    </div>
  );
}
