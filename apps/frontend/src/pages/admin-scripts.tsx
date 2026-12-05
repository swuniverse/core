import { useEffect, useState, type ReactNode } from 'react';
import type {
  AdminBbCodeFindingDto,
  AdminChargeTarget,
  AdminScriptTarget,
  AdminCrewUsageFindingDto,
  AdminScriptPreviewDto,
  AdminScriptResultDto,
} from '@swuniverse/shared';
import { ActionResult, useActionResult } from '../components/ActionResult';
import { PageHeader } from '../components/PageHeader';
import { getErrorMessage } from '../lib/errors';
import { api } from '../services/api';

type Option = { id: number; name: string };

const inputClass = 'mt-1 w-full border border-swu-border bg-swu-bg p-1 text-swu-text';
const buttonClass = 'border border-swu-primary px-3 py-1 text-xs text-swu-primary disabled:opacity-50';

const BB_TARGETS: Record<AdminBbCodeFindingDto['target'], string> = {
  SPACECRAFT: 'Schiff',
  FLEET: 'Flotte',
  PLAYER_NAME: 'Spielername',
};

function Panel({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-2 border border-swu-border bg-swu-surface/70 p-4 text-xs">
      <h3 className="font-bold text-swu-primary">{title}</h3>
      <p className="text-swu-muted">{description}</p>
      {children}
    </section>
  );
}

/** STU scripts.twig groups its tools under headings (Korrekturen, Crew, Spacecraft laden …). */
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <h2 className="text-sm font-bold uppercase tracking-wider text-swu-muted">{title}</h2>
      <div className="grid gap-4 lg:grid-cols-2">{children}</div>
    </div>
  );
}

const CHARGE_TARGETS: Record<AdminChargeTarget, string> = {
  EPS: 'EPS',
  WARPDRIVE: 'Warpantrieb',
  SHIELDS: 'Schilde',
  REACTOR: 'Reaktor',
  BATTERY: 'Ersatzbatterie',
};

/** Comma or space separated positive ids; `null` when any entry is invalid. */
export function parseIdList(value: string): number[] | null {
  const parts = value.split(/[\s,;]+/).filter(Boolean);
  const ids = parts.map(Number);
  return ids.every((id) => Number.isSafeInteger(id) && id > 0) ? [...new Set(ids)] : null;
}

function ChargePanel({ busy, post }: { busy: boolean; post: (path: string, body: object) => Promise<boolean> }) {
  const [form, setForm] = useState({
    target: 'EPS' as AdminChargeTarget,
    value: 'max',
    spacecraftIds: '',
    userIds: '',
    ships: true,
    stations: false,
  });
  const spacecraftIds = parseIdList(form.spacecraftIds);
  const userIds = parseIdList(form.userIds);
  const value = form.value.trim().toLowerCase() === 'max' ? 'max' : Number(form.value);
  const validValue = value === 'max' || (Number.isSafeInteger(value) && value >= 0);
  const valid =
    validValue &&
    spacecraftIds !== null &&
    userIds !== null &&
    spacecraftIds.length + userIds.length > 0 &&
    (form.ships || form.stations);

  return (
    <Panel title="Spacecraft aufladen" description="EPS, Warpantrieb, Schilde, Reaktor oder Ersatzbatterie auf das Maximum oder einen Wert setzen (höchstens das jeweilige Maximum).">
      <label className="block">
        Ladeziel
        <select className={inputClass} value={form.target} onChange={(event) => setForm({ ...form, target: event.target.value as AdminChargeTarget })}>
          {(Object.keys(CHARGE_TARGETS) as AdminChargeTarget[]).map((key) => (
            <option key={key} value={key}>{CHARGE_TARGETS[key]}</option>
          ))}
        </select>
      </label>
      <label className="block">
        Wert (max oder Zahl)
        <input className={inputClass} value={form.value} onChange={(event) => setForm({ ...form, value: event.target.value })} />
      </label>
      <label className="block">
        Spacecraft-IDs
        <input className={inputClass} placeholder="z. B. 12, 15" value={form.spacecraftIds} onChange={(event) => setForm({ ...form, spacecraftIds: event.target.value })} />
      </label>
      <label className="block">
        Spieler-IDs (alle Spacecraft)
        <input className={inputClass} value={form.userIds} onChange={(event) => setForm({ ...form, userIds: event.target.value })} />
      </label>
      <div className="flex gap-4">
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={form.ships} onChange={(event) => setForm({ ...form, ships: event.target.checked })} />
          Schiffe
        </label>
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={form.stations} onChange={(event) => setForm({ ...form, stations: event.target.checked })} />
          Stationen
        </label>
      </div>
      <button
        type="button"
        className={buttonClass}
        disabled={busy || !valid}
        onClick={() =>
          void post('charge', {
            target: form.target,
            value,
            spacecraftIds: spacecraftIds ?? [],
            userIds: userIds ?? [],
            ships: form.ships,
            stations: form.stations,
          })
        }
      >
        Aufladen
      </button>
    </Panel>
  );
}

export function AdminScriptsPage() {
  const result = useActionResult();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [commodities, setCommodities] = useState<Option[]>([]);
  const [bbFindings, setBbFindings] = useState<AdminBbCodeFindingDto[] | null>(null);
  const [crewFindings, setCrewFindings] = useState<AdminCrewUsageFindingDto[] | null>(null);
  const [crew, setCrew] = useState<{ target: AdminScriptTarget; targetId: string; amount: string }>({
    target: 'COLONY',
    targetId: '',
    amount: '10',
  });
  const [credit, setCredit] = useState<{ target: AdminScriptTarget; targetId: string; commodityId: string; amount: string }>({
    target: 'COLONY',
    targetId: '',
    commodityId: '',
    amount: '100',
  });

  useEffect(() => {
    api
      .get<Option[]>('/database/commodities')
      .then(setCommodities)
      .catch((reason) => setError(getErrorMessage(reason, 'Waren konnten nicht geladen werden.')));
  }, []);

  async function run(key: string, action: () => Promise<string | null>) {
    setBusy(key);
    setError(null);
    try {
      const message = await action();
      if (message) result.show([message]);
      return true;
    } catch (reason) {
      setError(getErrorMessage(reason, 'Die Aktion ist fehlgeschlagen.'));
      return false;
    } finally {
      setBusy(null);
    }
  }

  const post = (path: string, body?: object) =>
    run(path, async () => (await api.post<AdminScriptResultDto>(`/admin/scripts/${path}`, body ?? {})).message);

  const positive = (value: string) => Number.isSafeInteger(Number(value)) && Number(value) > 0;

  return (
    <main className="space-y-4 p-4 sm:p-6">
      <PageHeader segments={[{ label: 'Admin', to: '/admin' }, { label: 'Skripte' }]} />
      <ActionResult messages={result.messages} onClose={result.clear} />
      {error && (
        <p role="alert" className="border border-swu-negative px-3 py-2 text-sm text-swu-negative">
          {error}
        </p>
      )}
      <Section title="Crew & Waren">
        <Panel title="Waren gutschreiben" description="Waren in das Lager einer Kolonie oder den Frachtraum eines Spacecraft legen; begrenzt durch den freien Platz.">
          <label className="block">
            Ziel
            <select
              className={inputClass}
              value={credit.target}
              onChange={(event) => setCredit({ ...credit, target: event.target.value as AdminScriptTarget })}
            >
              <option value="COLONY">Kolonie</option>
              <option value="SPACECRAFT">Spacecraft</option>
            </select>
          </label>
          <label className="block">
            {credit.target === 'COLONY' ? 'Kolonie-ID' : 'Spacecraft-ID'}
            <input
              type="number"
              min={1}
              className={inputClass}
              value={credit.targetId}
              onChange={(event) => setCredit({ ...credit, targetId: event.target.value })}
            />
          </label>
          <label className="block">
            Ware
            <select
              className={inputClass}
              value={credit.commodityId}
              onChange={(event) => setCredit({ ...credit, commodityId: event.target.value })}
            >
              <option value="">– Ware wählen –</option>
              {commodities.map((commodity) => (
                <option key={commodity.id} value={commodity.id}>
                  {commodity.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            Menge
            <input
              type="number"
              min={1}
              max={1000000}
              className={inputClass}
              value={credit.amount}
              onChange={(event) => setCredit({ ...credit, amount: event.target.value })}
            />
          </label>
          <button
            type="button"
            className={buttonClass}
            disabled={busy !== null || !positive(credit.targetId) || !positive(credit.commodityId) || !positive(credit.amount)}
            onClick={() =>
              void post('commodities', {
                target: credit.target,
                targetId: Number(credit.targetId),
                commodityId: Number(credit.commodityId),
                amount: Number(credit.amount),
              })
            }
          >
            Waren gutschreiben
          </button>
        </Panel>

        <Panel title="Crew erstellen" description="Crewmitglieder einer Spielerkolonie oder direkt an Bord eines Spacecraft erstellen (Spezies nach Fraktion, an Bord begrenzt durch freie Quartiere).">
          <label className="block">
            Ziel
            <select
              className={inputClass}
              value={crew.target}
              onChange={(event) => setCrew({ ...crew, target: event.target.value as AdminScriptTarget })}
            >
              <option value="COLONY">Kolonie</option>
              <option value="SPACECRAFT">Spacecraft</option>
            </select>
          </label>
          <label className="block">
            {crew.target === 'COLONY' ? 'Kolonie-ID' : 'Spacecraft-ID'}
            <input
              type="number"
              min={1}
              className={inputClass}
              value={crew.targetId}
              onChange={(event) => setCrew({ ...crew, targetId: event.target.value })}
            />
          </label>
          <label className="block">
            Anzahl
            <input
              type="number"
              min={1}
              max={1000}
              className={inputClass}
              value={crew.amount}
              onChange={(event) => setCrew({ ...crew, amount: event.target.value })}
            />
          </label>
          <button
            type="button"
            className={buttonClass}
            disabled={busy !== null || !positive(crew.targetId) || !positive(crew.amount) || Number(crew.amount) > 1000}
            onClick={() =>
              void post('crew', { target: crew.target, targetId: Number(crew.targetId), amount: Number(crew.amount) })
            }
          >
            Crew erstellen
          </button>
        </Panel>
      </Section>

      <Section title="Spacecraft laden">
        <ChargePanel busy={busy !== null} post={post} />
      </Section>

      <Section title="Korrekturen">
        <Panel title="Kolonie-Korrektur" description="Führt die Kolonie-Korrektur der Wartung sofort aus.">
          <button type="button" className={buttonClass} disabled={busy !== null} onClick={() => void post('colony-correction')}>
            Kolonien korrigieren
          </button>
        </Panel>

        <Panel title="Fehlende Awards" description="Vergibt fehlende Datenbank- und Testpilot-Awards wie die Wartung.">
          <button type="button" className={buttonClass} disabled={busy !== null} onClick={() => void post('missing-awards')}>
            Fehlende Awards vergeben
          </button>
        </Panel>

        <Panel title="BB-Code-Bereinigung" description="Schiffs-, Flotten- und Spielernamen mit fehlerhaftem BB-Code finden und bereinigen.">
          <button
            type="button"
            className={buttonClass}
            disabled={busy !== null}
            onClick={() =>
              void run('bbcode-preview', async () => {
                setBbFindings((await api.get<AdminScriptPreviewDto<AdminBbCodeFindingDto>>('/admin/scripts/bbcode')).findings);
                return null;
              })
            }
          >
            Vorschau
          </button>
          {bbFindings && (
            <>
              <p>{bbFindings.length} Treffer</p>
              {bbFindings.length > 0 && (
                <table className="w-full">
                  <tbody>
                    {bbFindings.map((finding) => (
                      <tr key={`${finding.target}-${finding.id}`}>
                        <td>{BB_TARGETS[finding.target]} {finding.id}</td>
                        <td className="break-all">{finding.before}</td>
                        <td>→ {finding.after ?? 'Formatierung entfernt'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <button
                type="button"
                className={buttonClass}
                disabled={busy !== null || bbFindings.length === 0}
                onClick={() => void post('bbcode').then((ok) => ok && setBbFindings(null))}
              >
                Bereinigen
              </button>
            </>
          )}
        </Panel>

        <Panel title="Crewbedarf neu berechnen" description="Crewbedarf gebauter Spielerschiffe aus Rumpf und installierten Modulen neu berechnen.">
          <button
            type="button"
            className={buttonClass}
            disabled={busy !== null}
            onClick={() =>
              void run('crew-preview', async () => {
                setCrewFindings((await api.get<AdminScriptPreviewDto<AdminCrewUsageFindingDto>>('/admin/scripts/crew-usage')).findings);
                return null;
              })
            }
          >
            Vorschau
          </button>
          {crewFindings && (
            <>
              <p>{crewFindings.length} Abweichungen</p>
              {crewFindings.length > 0 && (
                <table className="w-full">
                  <tbody>
                    {crewFindings.map((finding) => (
                      <tr key={finding.spacecraftId}>
                        <td>{finding.spacecraftId}</td>
                        <td>{finding.name}</td>
                        <td>{finding.before} → {finding.after}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <button
                type="button"
                className={buttonClass}
                disabled={busy !== null || crewFindings.length === 0}
                onClick={() => void post('crew-usage').then((ok) => ok && setCrewFindings(null))}
              >
                Neu berechnen
              </button>
            </>
          )}
        </Panel>
      </Section>

      <Section title="Testhilfen">
        <Panel title="Alle Bauten abschließen" description="Schließt sofort alle laufenden Gebäude-, Fabrikations-, Schiffbau- und Crew-Queues ab.">
          <button
            type="button"
            className={buttonClass}
            disabled={busy !== null}
            onClick={() =>
              void run('complete-all-builds', async () => {
                const { completed } = await api.post<{ completed: string }>('/admin/colony/complete-all-builds', {});
                return `Abgeschlossen: ${completed}`;
              })
            }
          >
            Alle Bauten abschließen
          </button>
        </Panel>
      </Section>
    </main>
  );
}
