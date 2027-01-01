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

export function MapFavorites(props: Props) {
  const account = useAuthStore((state) => state.user?.id);
  const storageKey = `swu-map-stars:${account}:${props.layerId}`;
  if (!account) return null;
  return <FavoritesMenu key={storageKey} {...props} storageKey={storageKey} />;
}

function FavoritesMenu({
  fields,
  selected,
  onChoose,
  storageKey,
}: Props & { storageKey: string }) {
  const [favorites, setFavorites] = useState(() => readFavorites(storageKey));
  const [failed, setFailed] = useState(false);
  const known = fields.filter((field) => favorites.includes(field.id));
  const starred = !!selected && favorites.includes(selected.id);
  return (
    <div className="flex items-center rounded border border-swu-border bg-swu-bg text-xs text-swu-primary">
      <select
        aria-label={t('Favoriten')}
        className="max-w-32 bg-swu-bg px-2 py-1"
        value=""
        onChange={(event) => {
          const field = known.find(
            (entry) => String(entry.id) === event.target.value,
          );
          if (field) onChoose(field);
        }}
      >
        <option value="" disabled>
          {t('Favoriten')}
        </option>
        {!known.length && <option disabled>{t('Keine Favoriten')}</option>}
        {known.map((field) => (
          <option key={field.id} value={field.id}>
            {field.starSystem?.name ??
              field.details?.tradePost?.name ??
              field.fieldType.name}{' '}
            · {field.cx}|{field.cy}
          </option>
        ))}
      </select>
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
      {failed && <span role="alert">{t('Speichern fehlgeschlagen')}</span>}
    </div>
  );
}
