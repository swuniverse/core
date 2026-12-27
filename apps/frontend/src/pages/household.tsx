import { NumberInput } from '../components/NumberInput';
import { useState } from 'react';
import { api } from '../services/api';
import { useLiveEffect } from '../hooks/use-live-effect';
export function Household() {
  const [rows, set] = useState<{ player: number; household: string }[]>([]);
  const [message, show] = useState('');
  function load() {
    api
      .get<typeof rows>('/multi/household')
      .then(set)
      .catch(() => show('Anträge konnten nicht geladen werden.'));
  }
  useLiveEffect(load, []);
  return (
    <section className="space-y-3">
      <h2 className="text-swu-primary">Gemeinsamer Haushalt</h2>
      <p>
        Ihr teilt einen Internetanschluss? Beantrage eine Ausnahme für die
        gemeinsame IP-Adresse. Gib keine Anschrift oder privaten Dokumente an.
      </p>
      {rows.map((r) => (
        <p key={r.player}>
          Spieler #{r.player} · {r.household}
        </p>
      ))}
      <form
        className="grid gap-3 max-w-md"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const data = new FormData(form);
          try {
            await api.post('/multi/household', {
              player: Number(data.get('player')),
              note: data.get('note'),
            });
            form.reset();
            show('Antrag übermittelt.');
            load();
          } catch {
            show(
              'Antrag nicht möglich. Prüfe Spieler-ID und bestehende Anträge.',
            );
          }
        }}
      >
        <NumberInput
          className="bg-swu-bg border border-swu-border p-2"
          required
          name="player"
          aria-label="Mitspieler-ID"
          placeholder="Mitspieler-ID"
          min={1}
        />
        <textarea
          className="bg-swu-bg border border-swu-border p-2"
          required
          name="note"
          aria-label="Begründung"
          placeholder="Kurze Begründung"
          maxLength={1000}
        />
        <button className="text-swu-accent">Haushalt anmelden</button>
        <p role="status">{message}</p>
      </form>
    </section>
  );
}
