import { useState } from 'react';
import type { StarmapGalaxyFieldDto as Field } from '@swuniverse/shared';
import { useAuthStore } from '../../stores/auth.store';
import { t } from '../../lib/i18n';

type Props = {
  layerId: number;
  fields: Field[];
  selected: Field | null;
  onChoose: (field: Field) => void;
};

function readFavorites(key: string): number[] {
  try {
    const ids = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(ids) ? ids.filter(Number.isSafeInteger) : [];
  } catch {
    return [];
  }
}

export function MapSearch(props: Props) {
  const account = useAuthStore((state) => state.user?.id);
  const storageKey = `swu-map-stars:${account}:${props.layerId}`;
  return (
    <SearchBox
      key={storageKey}
      {...props}
      storageKey={account ? storageKey : null}
    />
  );
}

function SearchBox({
  fields,
  selected,
  onChoose,
  storageKey,
}: Props & { storageKey: string | null }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [favorites, setFavorites] = useState(() =>
    storageKey ? readFavorites(storageKey) : [],
  );
  const [failed, setFailed] = useState(false);
  const text = query.trim().toLowerCase();
  const point = text.match(/^(\d+)\s*[,|:;\s]\s*(\d+)$/);
  const results = open
    ? fields
        .filter((field) => {
          if (!text) return favorites.includes(field.id);
          if (point)
            return (
              field.cx === Number(point[1]) && field.cy === Number(point[2])
            );
          return (
            field.starSystem?.name.toLowerCase().includes(text) ||
            field.details?.tradePost?.name.toLowerCase().includes(text)
          );
        })
        .sort(
          (a, b) =>
            Number(b.starSystem?.name.toLowerCase() === text) -
            Number(a.starSystem?.name.toLowerCase() === text),
        )
    : [];
  function choose(field: Field) {
    onChoose(field);
    setOpen(false);
    setQuery('');
  }
  const starred = !!selected && favorites.includes(selected.id);
  return (
    <div
      className="relative flex min-w-40 flex-1 items-center rounded-md border border-swu-border bg-swu-surface focus-within:border-swu-accent max-sm:order-last max-sm:basis-full"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <input
        type="search"
        className="min-w-0 flex-1 bg-transparent px-3 py-2 text-xs text-swu-primary outline-none"
        aria-label={t('Kartensuche')}
        placeholder={t('System, Handelsposten oder X|Y')}
        value={query}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && results.length) {
            event.preventDefault();
            choose(results[0]);
          }
        }}
      />
      {storageKey && (
        <button
          className="px-3 text-swu-accent disabled:opacity-40"
          disabled={!selected}
          aria-label={t('Favorit')}
          aria-pressed={starred}
          onClick={() => {
            if (!selected) return;
            const next = starred
              ? favorites.filter((id) => id !== selected.id)
              : [...favorites, selected.id];
            try {
              localStorage.setItem(storageKey, JSON.stringify(next));
              setFavorites(next);
              setFailed(false);
            } catch {
              setFailed(true);
            }
          }}
        >
          {starred ? '★' : '☆'}
        </button>
      )}
      {failed && <span role="alert">{t('Speichern fehlgeschlagen')}</span>}
      {open && (
        <div className="absolute inset-x-0 top-full z-40 mt-1 max-h-60 overflow-auto rounded-md border border-swu-border bg-swu-bg p-2 text-xs shadow-xl">
          {!text && <div className="p-1 text-swu-accent">{t('Favoriten')}</div>}
          {!results.length && (
            <div className="p-1 text-swu-muted">
              {text ? t('Keine bekannten Ziele') : t('Keine Favoriten')}
            </div>
          )}
          {results.map((field) => (
            <button
              key={field.id}
              className="flex w-full justify-between gap-2 rounded p-2 text-left text-swu-primary hover:bg-swu-accent/10"
              onClick={() => choose(field)}
            >
              <span>
                {field.starSystem?.name ??
                  field.details?.tradePost?.name ??
                  field.fieldType.name}
              </span>
              <span className="font-mono text-swu-muted">
                {field.cx}|{field.cy}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
