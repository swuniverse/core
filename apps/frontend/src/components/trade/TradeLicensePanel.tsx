import { PmLink } from '../PmLink';
import { PlayerName } from '../PlayerName';
import { useCallback, useEffect, useState } from 'react';
import type {
  IssuedTradeLicenseDto,
  TradeLicenseMenuDto,
} from '@swuniverse/shared';
import { formatDateTime, formatNumber } from '../../lib/format';
import { api } from '../../services/api';
import { stripShipNameBbCode } from '@swuniverse/shared';
import { NumberInput } from '../NumberInput';
import { useLiveEffect } from '../../hooks/use-live-effect';
import { t } from '../../lib/i18n';

type PaymentChoice = `ship:${number}` | `account:${number}`;

interface LicenseCondition {
  commodityId: number;
  amount: number;
  durationDays: number;
}

const sectionClass = 'border-t border-swu-border p-2 space-y-2';
const headingClass = 'font-bold text-swu-primary';
const buttonClass =
  'border border-swu-accent px-2 py-0.5 text-swu-accent hover:bg-swu-accent/10 disabled:cursor-not-allowed disabled:opacity-40';

function errorText(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

/**
 * License purchase, renewal and owner management for one trade post. Only
 * renders options the server authorized; the actions stay validated there.
 */
export function TradeLicensePanel({
  tradePostId,
  shipId,
  onChanged,
}: {
  tradePostId: number;
  shipId: number | null;
  /** Called after a successful purchase or renewal. */
  onChanged?: () => void;
}) {
  const [menu, setMenu] = useState<TradeLicenseMenuDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setMenu(
        await api.get<TradeLicenseMenuDto>(
          `/trade/posts/${tradePostId}/license-menu${shipId ? `?shipId=${shipId}` : ''}`,
        ),
      );
      setError(null);
    } catch (err) {
      setError(errorText(err, t('Lizenzdaten konnten nicht geladen werden')));
    }
  }, [tradePostId, shipId]);

  useLiveEffect(() => {
    void load();
  }, [load]);

  const done = async (message: string) => {
    setNotice(message);
    await load();
    onChanged?.();
  };

  if (error && !menu) {
    return (
      <section className={sectionClass}>
        <h3 className={headingClass}>{t('Handelslizenz')}</h3>
        <p role="alert" className="text-red-300">
          {error}
        </p>
      </section>
    );
  }
  if (!menu) {
    return (
      <section className={sectionClass}>
        <p className="text-swu-muted">{t('Lizenzdaten werden geladen...')}</p>
      </section>
    );
  }

  return (
    <>
      <section className={sectionClass} aria-label={t('Handelslizenz')}>
        <h3 className={headingClass}>{t('Handelslizenz')}</h3>
        <p>
          {menu.condition
            ? t('{{amount}} {{commodityName}} für {{durationDays}} Tage', { amount: formatNumber(menu.condition.amount), commodityName: menu.condition.commodityName, durationDays: menu.condition.durationDays })
            : t('Dieser Handelsposten vergibt keine Lizenzen.')}
        </p>
        {menu.license && (
          <p>
            {t('Deine Lizenz ist gültig bis {{expiresAt}} ({{remainingFullDays}} übrig).', { expiresAt: formatDateTime(menu.license.expiresAt), remainingFullDays: menu.license.remainingFullDays })}
          </p>
        )}
        {menu.condition && (
          <p className="text-swu-muted">{t('Lizenzgebühr zuletzt geändert: {{changedAt}}', { changedAt: formatDateTime(menu.condition.changedAt) })}</p>
        )}
        {notice && (
          <p role="status" className="text-emerald-300">
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" className="text-red-300">
            {error}
          </p>
        )}
        {menu.renewalExpiresAt && (
          <RenewalForm menu={menu} onError={setError} onDone={done} />
        )}
        {!menu.license && (
          <PurchaseForm menu={menu} onError={setError} onDone={done} />
        )}
      </section>
      {menu.isOwner && <OwnerLicenseAdmin menu={menu} />}
      {menu.license && <IssuedLicenses tradePostId={menu.tradePostId} />}
    </>
  );
}

function RenewalForm({
  menu,
  onError,
  onDone,
}: {
  menu: TradeLicenseMenuDto;
  onError: (message: string | null) => void;
  onDone: (message: string) => Promise<void>;
}) {
  const [accountPostId, setAccountPostId] = useState<number | null>(
    menu.accounts[0]?.tradePostId ?? null,
  );
  const [busy, setBusy] = useState(false);
  if (!menu.accounts.length) {
    return (
      <p className="text-swu-muted">
        {t('Verlängerung: Kein eigenes Warenkonto in Netz {{networkId}} deckt den Preis.', { networkId: menu.networkId })}
      </p>
    );
  }
  const renew = async () => {
    if (accountPostId == null) return;
    setBusy(true);
    onError(null);
    try {
      await api.post(`/trade/posts/${menu.tradePostId}/licenses/renewal`, {
        accountPostId,
      });
      await onDone(t('Handelslizenz wurde verlängert'));
    } catch (err) {
      onError(errorText(err, t('Verlängerung fehlgeschlagen')));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-1">
      <label className="flex flex-wrap items-center gap-2">
        <span>{t('Verlängern aus')}</span>
        <select
          value={accountPostId ?? ''}
          onChange={(event) => setAccountPostId(Number(event.target.value))}
          className="border border-swu-border bg-swu-bg px-1 py-0.5"
        >
          {menu.accounts.map((account) => (
            <option key={account.tradePostId} value={account.tradePostId}>
              {t('Warenkonto {{tradePostName}} ({{amount}})', { tradePostName: account.tradePostName, amount: formatNumber(account.amount) })}
            </option>
          ))}
        </select>
      </label>
      <p>{t('Neuer Ablauf: {{value}}', { value: formatDateTime(menu.renewalExpiresAt as string) })}</p>
      <button
        type="button"
        disabled={busy}
        onClick={() => void renew()}
        className={buttonClass}
      >
        {t('Lizenz verlängern')}
      </button>
    </div>
  );
}

function PurchaseForm({
  menu,
  onError,
  onDone,
}: {
  menu: TradeLicenseMenuDto;
  onError: (message: string | null) => void;
  onDone: (message: string) => Promise<void>;
}) {
  const choices: Array<{ value: PaymentChoice; label: string }> = [
    ...menu.purchase.payShips.map((ship) => ({
      value: `ship:${ship.id}` as const,
      label: t('Frachtraum {{name}} ({{amount}})', { name: stripShipNameBbCode(ship.name), amount: formatNumber(ship.amount) }),
    })),
    ...menu.accounts.map((account) => ({
      value: `account:${account.tradePostId}` as const,
      label: t('Warenkonto {{tradePostName}} ({{amount}})', { tradePostName: account.tradePostName, amount: formatNumber(account.amount) }),
    })),
  ];
  const [choice, setChoice] = useState<PaymentChoice | null>(
    choices[0]?.value ?? null,
  );
  const [busy, setBusy] = useState(false);
  const shipId = menu.purchase.shipId;
  if (menu.purchase.rejection || shipId == null) {
    return (
      <p className="text-amber-200">
        {menu.purchase.rejection ?? t('Kein Kauf möglich')}
      </p>
    );
  }
  const buy = async () => {
    if (!choice) return;
    const [method, id] = choice.split(':');
    setBusy(true);
    onError(null);
    try {
      await api.post(
        `/trade/posts/${menu.tradePostId}/licenses`,
        method === 'ship'
          ? { method: 'ship', shipId, payShipId: Number(id) }
          : { method: 'account', shipId, accountPostId: Number(id) },
      );
      await onDone(t('Handelslizenz wurde erteilt'));
    } catch (err) {
      onError(errorText(err, t('Kauf fehlgeschlagen')));
    } finally {
      setBusy(false);
    }
  };
  return (
    <fieldset className="space-y-1">
      <legend>{t('Bezahlen aus')}</legend>
      {choices.map((entry) => (
        <label key={entry.value} className="flex items-center gap-2">
          <input
            type="radio"
            name="license-payment"
            value={entry.value}
            checked={choice === entry.value}
            onChange={() => setChoice(entry.value)}
          />
          {entry.label}
        </label>
      ))}
      <button
        type="button"
        disabled={busy || !choice}
        onClick={() => void buy()}
        className={buttonClass}
      >
        {t('Lizenz kaufen')}
      </button>
    </fieldset>
  );
}

function OwnerLicenseAdmin({ menu }: { menu: TradeLicenseMenuDto }) {
  const [condition, setCondition] = useState<LicenseCondition>({
    commodityId:
      menu.condition?.commodityId ?? menu.tradeableCommodities[0]?.id ?? 0,
    amount: menu.condition?.amount ?? 10,
    durationDays: menu.condition?.durationDays ?? 30,
  });
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null,
  );

  const save = async () => {
    try {
      await api.put(`/trade/posts/${menu.tradePostId}/license-info`, condition);
      setMessage({ ok: true, text: t('Lizenzbedingung gespeichert') });
    } catch (err) {
      setMessage({
        ok: false,
        text: errorText(err, t('Speichern fehlgeschlagen')),
      });
    }
  };
  const number = (key: 'amount' | 'durationDays') => (value: string) =>
    setCondition((current) => ({ ...current, [key]: Number(value) }));

  return (
    <section className={sectionClass} aria-label={t('Lizenzverwaltung')}>
      <h3 className={headingClass}>{t('Lizenzverwaltung')}</h3>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col">
          <span className="text-swu-muted">{t('Ware')}</span>
          <select
            value={condition.commodityId}
            onChange={(event) =>
              setCondition((current) => ({
                ...current,
                commodityId: Number(event.target.value),
              }))
            }
            className="border border-swu-border bg-swu-bg px-1 py-0.5"
          >
            {menu.tradeableCommodities.map((commodity) => (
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
            value={condition.amount}
            onChange={(event) => number('amount')(event.target.value)}
            className="w-20 border border-swu-border bg-swu-bg px-1 py-0.5"
          />
        </label>
        <label className="flex flex-col">
          <span className="text-swu-muted">{t('Tage')}</span>
          <NumberInput
            min={1}
            max={365}
            value={condition.durationDays}
            onChange={(event) => number('durationDays')(event.target.value)}
            className="w-20 border border-swu-border bg-swu-bg px-1 py-0.5"
          />
        </label>
        <button
          type="button"
          onClick={() => void save()}
          className={buttonClass}
        >
          {t('Bedingung speichern')}
        </button>
      </div>
      {message && (
        <p
          role={message.ok ? 'status' : 'alert'}
          className={message.ok ? 'text-emerald-300' : 'text-red-300'}
        >
          {message.text}
        </p>
      )}
    </section>
  );
}

/** STU: the list is for every holder of a valid license, the owner holds a permanent one. */
function IssuedLicenses({ tradePostId }: { tradePostId: number }) {
  const [issued, setIssued] = useState<IssuedTradeLicenseDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<IssuedTradeLicenseDto[]>(`/trade/posts/${tradePostId}/licenses`)
      .then(setIssued)
      .catch((err: unknown) => setError(errorText(err, t('Lizenzen konnten nicht geladen werden'))));
  }, [tradePostId]);

  return (
    <section className={sectionClass} aria-label={t('Ausgestellte Lizenzen')}>
      <h3 className={headingClass}>{t('Ausgestellte Lizenzen')}</h3>
      {error && (
        <p role="alert" className="text-red-300">
          {error}
        </p>
      )}
      {!issued ? null : issued.length === 0 ? (
        <p className="text-swu-muted">{t('Keine gültigen Lizenzen ausgestellt.')}</p>
      ) : (
        <table className="w-full">
          <thead>
            <tr className="text-left text-swu-muted">
              <th className="px-2 py-1 font-normal">{t('Siedler')}</th>
              <th className="px-2 py-1 text-right font-normal">{t('Kaufdatum')}</th>
              <th className="px-2 py-1 text-right font-normal">{t('Ablaufdatum')}</th>
            </tr>
          </thead>
          <tbody>
            {issued.map((license) => (
              <tr key={license.id} className="border-t border-swu-border/60">
                <td className="px-2 py-1">
                  <PlayerName name={license.username} />
                  <PmLink playerId={license.userId} playerName={license.username} className="ml-1 align-middle" />
                </td>
                <td className="px-2 py-1 text-right font-mono">{formatDateTime(license.startsAt)}</td>
                <td className="px-2 py-1 text-right font-mono">
                  {new Date(license.expiresAt).getUTCFullYear() >= 9999 ? t('unbefristet') : formatDateTime(license.expiresAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
