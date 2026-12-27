import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import type { SpacecraftDetailDto, StationTradePostDto } from '@swuniverse/shared';
import { formatNumber } from '../../lib/format';
import { api } from '../../services/api';
import { useToast } from '../Toast';
import { NumberInput } from '../NumberInput';
import { Dialog } from './FieldContextPanel';
import { useLiveEffect } from '../../hooks/use-live-effect';
import { t } from '../../lib/i18n';

const inputClass = 'border border-swu-border bg-swu-bg px-1 py-0.5';
const buttonClass = 'border border-swu-border px-2 py-0.5 disabled:opacity-40';


function errorText(reason: unknown, fallback: string): string {
  return reason instanceof Error ? reason.message : fallback;
}

/** Station control row of the own trade post (STU control_mid 77–88); opens data, renaming and license condition. */
export function StationTradePostPanel({ ship }: { ship: SpacecraftDetailDto }) {
  const [post, setPost] = useState<StationTradePostDto | null>(null);
  const [open, setOpen] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const toast = useToast();
  const relevant = ship.kind === 'STATION';

  const load = useCallback(async () => {
    setPost(await api.get<StationTradePostDto | null>(`/trade/stations/${ship.id}/post`));
  }, [ship.id]);

  useLiveEffect(() => {
    if (!relevant) return;
    load().catch((reason: unknown) => setLoadError(errorText(reason, t('Handelsposten nicht ladbar'))));
  }, [relevant, load]);

  if (!relevant || !post) {
    return loadError ? (
      <p role="alert" className="mt-2 px-3 py-1 text-xs text-red-300">
        {loadError}
      </p>
    ) : null;
  }

  async function run(action: () => Promise<unknown>, success: string, fallback: string) {
    try {
      await action();
      await load();
      toast.info(success);
    } catch (reason: unknown) {
      toast.error(errorText(reason, fallback));
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-2 border-b border-swu-border px-2 py-1.5 text-left text-swu-primary hover:bg-white/5"
      >
        <img src="/assets/buttons/menu_trade0.png" alt="" className="size-5" />
        {t('Warenkontotransfer')}
      </button>
      {open && (
        <Dialog title={t('Handelsposten')} label={t('Handelsposten')} onClose={() => setOpen(false)}>
        <section aria-label={t('Handelsposten')} className="border border-swu-border bg-swu-surface text-xs">
          <header className="flex items-center justify-between border-b border-swu-border bg-black/30 px-3 py-2">
            <h2 className="font-bold text-swu-primary">{t('Handelsposten')}</h2>
            <Link to={`/trade?post=${post.tradePostId}`} className="text-swu-accent hover:underline">
              {t('Zum Handel')}
            </Link>
          </header>
          <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 border-b border-swu-border/50 px-3 py-2">
            <dt className="text-swu-muted">{t('Name')}</dt>
            <dd>{post.name}</dd>
            <dt className="text-swu-muted">{t('Netz')}</dt>
            <dd>{post.networkName}</dd>
            <dt className="text-swu-muted">{t('Lager')}</dt>
            <dd className="font-mono">
              {formatNumber(post.storage.used)} / {formatNumber(post.storage.capacity)}
            </dd>
            <dt className="text-swu-muted">{t('Lizenz')}</dt>
            <dd>
              {post.condition
                ? t('{{amount}} {{commodityName}} für {{durationDays}} Tage', { amount: formatNumber(post.condition.amount), commodityName: post.condition.commodityName, durationDays: post.condition.durationDays })
                : t('Keine Lizenzvergabe')}
            </dd>
            <dt className="text-swu-muted">{t('Lizenznehmer')}</dt>
            <dd>{formatNumber(post.licenseeCount)}</dd>
          </dl>
          <RenameForm
            key={`${post.name}\u0000${post.description}`}
            post={post}
            onSubmit={(input) =>
              run(() => api.patch(`/trade/posts/${post.tradePostId}`, input), t('Der Name des Handelspostens wurde geändert'), t('Umbenennen fehlgeschlagen'))
            }
          />
          <ConditionForm
            post={post}
            onSubmit={(input) =>
              run(() => api.put(`/trade/posts/${post.tradePostId}/license-info`, input), t('Lizenzbedingung gespeichert'), t('Speichern fehlgeschlagen'))
            }
          />
        </section>
        </Dialog>
      )}
    </>
  );
}

function RenameForm({
  post,
  onSubmit,
}: {
  post: StationTradePostDto;
  onSubmit: (input: { name: string; description: string }) => Promise<void>;
}) {
  const [name, setName] = useState(post.name);
  const [description, setDescription] = useState(post.description);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      await onSubmit({ name, description });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-1 border-b border-swu-border/50 px-3 py-2">
      <label className="flex flex-col">
        <span className="text-swu-muted">{t('Name')}</span>
        <input value={name} maxLength={40} onChange={(event) => setName(event.target.value)} className={inputClass} />
      </label>
      <label className="flex flex-col">
        <span className="text-swu-muted">{t('Beschreibung')}</span>
        <textarea
          value={description}
          maxLength={1000}
          rows={2}
          onChange={(event) => setDescription(event.target.value)}
          className={inputClass}
        />
      </label>
      <button type="button" disabled={busy} onClick={() => void submit()} className={buttonClass}>
        {t('Umbenennen')}
      </button>
    </div>
  );
}

function ConditionForm({
  post,
  onSubmit,
}: {
  post: StationTradePostDto;
  onSubmit: (input: { commodityId: number; amount: number; durationDays: number }) => Promise<void>;
}) {
  const [commodityId, setCommodityId] = useState(post.condition?.commodityId ?? post.tradeableCommodities[0]?.id ?? 0);
  const [amount, setAmount] = useState(post.condition?.amount ?? 10);
  const [durationDays, setDurationDays] = useState(post.condition?.durationDays ?? 30);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      await onSubmit({ commodityId, amount, durationDays });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-end gap-2 px-3 py-2">
      <label className="flex flex-col">
        <span className="text-swu-muted">{t('Ware')}</span>
        <select value={commodityId} onChange={(event) => setCommodityId(Number(event.target.value))} className={inputClass}>
          {post.tradeableCommodities.map((commodity) => (
            <option key={commodity.id} value={commodity.id}>
              {commodity.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col">
        <span className="text-swu-muted">{t('Menge')}</span>
        <NumberInput
          min={1}
          value={amount || ''}
          onChange={(event) => setAmount(Number(event.target.value))}
          className={`w-20 ${inputClass}`}
        />
      </label>
      <label className="flex flex-col">
        <span className="text-swu-muted">{t('Tage')}</span>
        <NumberInput
          min={1}
          max={365}
          value={durationDays}
          onChange={(event) => setDurationDays(Number(event.target.value))}
          className={`w-20 ${inputClass}`}
        />
      </label>
      <button type="button" disabled={busy} onClick={() => void submit()} className={buttonClass}>
        {t('Bedingung speichern')}
      </button>
    </div>
  );
}
