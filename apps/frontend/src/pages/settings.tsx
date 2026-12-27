import { Household } from './household';
import { refreshPlayerNames } from '../stores/player-names.store';
import { applyInterfaceTheme } from '../hooks/use-interface-theme';
import { useEffect, useState } from 'react';
import { AccountDeletionMark, DEFAULT_VIEWS, VACATION_DELAY_MS } from '@swuniverse/shared';
import type { CrewRankNameDto, CrewSpeciesSelectionDto, Locale, TutorialStatusDto } from '@swuniverse/shared';
import { CrewSpeciesSubmissionsSection } from './settings-crew-species-submissions';
import { useAuthStore } from '../stores/auth.store';
import { api } from '../services/api';
import { PageHeader } from '../components/PageHeader';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { getErrorMessage } from '../lib/errors';
import { formatDate } from '../lib/format';
import { applyLocale, localeTag, t } from '../lib/i18n';
import { LocaleSelect } from '../components/i18n/LocaleSelect';
import { NumberInput } from '../components/NumberInput';

type Tab =
  | 'household'
  | 'profile'
  | 'security'
  | 'notifications'
  | 'gameplay'
  | 'danger';

const TABS: { key: Tab; label: string }[] = [
  { key: 'profile', get label() { return t('Profil'); } },
  { key: 'security', get label() { return t('Sicherheit'); } },
  { key: 'household', get label() { return t('Haushalt'); } },
  { key: 'notifications', get label() { return t('Benachrichtigungen'); } },
  { key: 'gameplay', get label() { return t('Gameplay'); } },
  { key: 'danger', get label() { return t('Gefahrenzone'); } },
];

export function SettingsPage() {
  const [activeTab, setActiveTab] = useState<Tab>('profile');

  return (
    <div className="p-6 space-y-4">
      <PageHeader segments={[{ label: t('Einstellungen') }]} />

      <div className="flex gap-1 border-b border-swu-border max-lg:flex-wrap">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === tab.key
                ? 'text-swu-accent border-b-2 border-swu-accent'
                : 'text-swu-muted hover:text-swu-primary'
            }`}
          >
            {t(tab.label)}
          </button>
        ))}
      </div>

      <div className="mt-4">
        {activeTab === 'profile' && <ProfileTab />}
        {activeTab === 'security' && <SecurityTab />}
        {activeTab === 'household' && <Household />}
        {activeTab === 'notifications' && <NotificationsTab />}
        {activeTab === 'gameplay' && <GameplayTab />}
        {activeTab === 'danger' && <DangerTab />}
      </div>
    </div>
  );
}

function LanguageSection() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const select = async (language: Locale) => {
    setBusy(true);
    setError('');
    try {
      await api.patch('/user/settings', { language });
      applyLocale(language);
    } catch (error: unknown) {
      setError(getErrorMessage(error, t('Sprache konnte nicht gespeichert werden.')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title={t('Sprache')}>
      <LocaleSelect
        onSelect={(language) => void select(language)}
        disabled={busy}
        className="bg-swu-bg border border-swu-border rounded p-2 text-sm text-swu-primary w-full"
      />
      {error && <p role="alert" className="mt-2 text-xs text-red-300">{error}</p>}
    </Section>
  );
}

function ProfileTab() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const [displayName, setDisplayName] = useState('');
  const [description, setDescription] = useState('');
  const [avatar, setAvatar] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api.get<{ description: string | null; displayName: string | null; displayNameMarkup?: string | null; avatar: string | null }>('/auth/me').then((p) => {
      setDescription(p.description ?? '');
      setDisplayName(p.displayNameMarkup ?? p.displayName ?? '');
      setAvatar(p.avatar ?? null);
    });
  }, []);

  const saveProfile = async () => {
    setSaving(true);
    setMsg('');
    try {
      const result = await api.patch<{ description: string | null; displayName: string | null; displayNameMarkup?: string | null }>('/user/profile', { description, displayName });
      if (user) {
        setUser({ ...user, displayName: result.displayName, displayNameMarkup: result.displayNameMarkup });
      }
      void refreshPlayerNames().catch(() => undefined);
      setMsg(t('Gespeichert'));
    } catch (error: unknown) {
      setMsg(getErrorMessage(error, t('Fehler')));
    }
    setSaving(false);
  };

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setMsg(t('Nur Bilddateien erlaubt'));
      return;
    }
    if (file.size > 200_000) {
      setMsg(t('Max. 200 KB'));
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result as string;
      try {
        await api.patch('/user/avatar', { avatar: dataUrl });
        setAvatar(dataUrl);
        if (user) setUser({ ...user, avatar: dataUrl });
        setMsg(t('Avatar gespeichert'));
      } catch (error: unknown) {
        setMsg(getErrorMessage(error, t('Fehler beim Avatar-Upload')));
      }
    };
    reader.readAsDataURL(file);
  };

  const removeAvatar = async () => {
    try {
      await api.patch('/user/avatar', { avatar: null });
      setAvatar(null);
      if (user) setUser({ ...user, avatar: null });
      setMsg(t('Persönlicher Avatar entfernt. Der Fraktionsstandard wird wiederhergestellt.'));
    } catch (error: unknown) {
      setMsg(getErrorMessage(error, t('Fehler')));
    }
  };

  return (
    <div className="space-y-4 max-w-lg">
      <LanguageSection />
      <Section title={t('Avatar')}>
        <div className="flex items-center gap-4">
          <PlayerAvatar
            name={displayName || user?.username || '?'}
            avatar={avatar}
            faction={user?.faction}
            alt={t('Dein Avatar')}
            className="size-20 text-2xl"
          />
          <div className="flex flex-col gap-2">
            <label className="px-3 py-1.5 bg-swu-accent/20 border border-swu-accent text-swu-accent text-xs font-semibold rounded hover:bg-swu-accent/30 transition-colors cursor-pointer">
              {t('Bild hochladen')}
              <input type="file" accept="image/*" onChange={handleAvatarChange} className="hidden" />
            </label>
            {avatar && (
              <button onClick={removeAvatar} className="text-xs text-swu-muted hover:text-red-400 transition-colors">
                {t('Entfernen')}
              </button>
            )}
            <p className="text-[10px] text-swu-muted">{t('PNG/JPG, max 200 KB')}</p>
          </div>
        </div>
      </Section>

      <Section title={t('Commander-Info')}>
        <InfoRow label={t('Login-Name')} value={user?.username ?? ''} />
        <InfoRow
          label={t('Fraktion')}
          value={
            user?.faction === 'REBEL_ALLIANCE'
              ? t('Rebellenallianz')
              : user?.faction === 'GALACTIC_EMPIRE'
                ? t('Galaktisches Imperium')
                : (user?.faction ?? t('Keine'))
          }
        />
        <InfoRow label={t('Ansehen')} value={String(user?.prestige ?? 0)} />
        <InfoRow
          label={t('Mitglied seit')}
          value={
            user?.createdAt
              ? new Date(user.createdAt).toLocaleDateString(localeTag())
              : ''
          }
        />
      </Section>

      <Section title={t('Anzeigename')}>
        <p className="text-xs text-swu-muted mb-2">
          {t('Dein öffentlicher Name. Erlaubt: [color=#rrggbb], [b] und [i], jeweils mit schließendem Tag. 3–60 sichtbare Zeichen; leer verwendet den Login-Namen.')}
        </p>
        <Input
          type="text"
          placeholder={t('Anzeigename (3-60 Zeichen)')}
          value={displayName}
          onChange={setDisplayName}
        />
      </Section>

      <Section title={t('Beschreibung')}>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={4}
          maxLength={2000}
          className="w-full bg-swu-bg border border-swu-border rounded p-2 text-sm text-swu-primary resize-none"
          placeholder={t('Commander-Beschreibung...')}
        />
      </Section>

      <button
        onClick={saveProfile}
        disabled={saving}
        className="px-4 py-2 bg-swu-accent/20 border border-swu-accent text-swu-accent text-sm font-semibold rounded hover:bg-swu-accent/30 transition-colors disabled:opacity-50"
      >
        {saving ? t('Speichern...') : t('Profil speichern')}
      </button>
      {msg && <p className="text-xs text-swu-muted mt-1">{msg}</p>}
    </div>
  );
}

function SecurityTab() {
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [newPw2, setNewPw2] = useState('');
  const [pwMsg, setPwMsg] = useState('');

  const [emailPw, setEmailPw] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [emailMsg, setEmailMsg] = useState('');

  const changePassword = async () => {
    setPwMsg('');
    if (newPw !== newPw2) {
      setPwMsg(t('Passwoerter stimmen nicht ueberein'));
      return;
    }
    try {
      await api.patch('/user/password', {
        oldPassword: oldPw,
        newPassword: newPw,
      });
      setPwMsg(t('Passwort geändert'));
      setOldPw('');
      setNewPw('');
      setNewPw2('');
    } catch (error: unknown) {
      setPwMsg(getErrorMessage(error, t('Fehler')));
    }
  };

  const changeEmail = async () => {
    setEmailMsg('');
    try {
      await api.patch('/user/email', { password: emailPw, newEmail });
      setEmailMsg(t('E-Mail geändert'));
      setEmailPw('');
      setNewEmail('');
    } catch (error: unknown) {
      setEmailMsg(getErrorMessage(error, t('Fehler')));
    }
  };

  return (
    <div className="space-y-6 max-w-lg">
      <Section title={t('Passwort ändern')}>
        <Input
          type="password"
          placeholder={t('Aktuelles Passwort')}
          value={oldPw}
          onChange={setOldPw}
        />
        <Input
          type="password"
          placeholder={t('Neues Passwort (min 8 Zeichen)')}
          value={newPw}
          onChange={setNewPw}
        />
        <Input
          type="password"
          placeholder={t('Neues Passwort wiederholen')}
          value={newPw2}
          onChange={setNewPw2}
        />
        <button
          onClick={changePassword}
          className="mt-2 px-4 py-2 bg-swu-accent/20 border border-swu-accent text-swu-accent text-sm font-semibold rounded hover:bg-swu-accent/30 transition-colors"
        >
          {t('Passwort ändern')}
        </button>
        {pwMsg && <p className="text-xs text-swu-muted mt-1">{pwMsg}</p>}
      </Section>

      <Section title={t('E-Mail ändern')}>
        <Input
          type="password"
          placeholder={t('Aktuelles Passwort')}
          value={emailPw}
          onChange={setEmailPw}
        />
        <Input
          type="email"
          placeholder={t('Neue E-Mail')}
          value={newEmail}
          onChange={setNewEmail}
        />
        <button
          onClick={changeEmail}
          className="mt-2 px-4 py-2 bg-swu-accent/20 border border-swu-accent text-swu-accent text-sm font-semibold rounded hover:bg-swu-accent/30 transition-colors"
        >
          {t('E-Mail ändern')}
        </button>
        {emailMsg && <p className="text-xs text-swu-muted mt-1">{emailMsg}</p>}
      </Section>
    </div>
  );
}

function NotificationsTab() {
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .get<Record<string, string>>('/user/settings')
      .then((s) => {
        if (!active) return;
        setSettings(s);
      })
      .catch((e: Error) => {
        if (!active) return;
        setError(e.message || t('Einstellungen konnten nicht geladen werden.'));
      })
      .finally(() => {
        if (!active) return;
        setLoaded(true);
      });

    return () => {
      active = false;
    };
  }, []);

  const toggle = async (key: string) => {
    const newVal = settings[key] === '1' ? '0' : '1';
    const updated = { ...settings, [key]: newVal };
    setSettings(updated);
    await api.patch('/user/settings', { [key]: newVal });
  };

  if (!loaded) return <p className="text-swu-muted text-sm">{t('Laden...')}</p>;
  if (error) return <p className="text-red-300 text-sm">{error}</p>;

  return (
    <div className="space-y-3 max-w-lg">
      <Section title={t('Benachrichtigungen')}>
        <Toggle
          label={t('E-Mail-Benachrichtigungen')}
          description={t('Wenn aktiviert, erhältst du neue persönliche Nachrichten zusätzlich per E-Mail mit dem vollständigen Nachrichtentext. Standardmäßig ausgeschaltet.')}
          checked={settings.email_notification === '1'}
          onChange={() => toggle('email_notification')}
        />
        <Toggle
          label={t('Lager-Warnungen')}
          checked={settings.storage_notification === '1'}
          onChange={() => toggle('storage_notification')}
        />
        <Toggle
          label={t('Lesebestätigung anzeigen')}
          description={t('Wird mit Lesebestätigungen im Nachrichtenausgang wirksam.')}
          checked={settings.show_pm_read_receipt === '1'}
          onChange={() => toggle('show_pm_read_receipt')}
        />
      </Section>
    </div>
  );
}

function GameplayTab() {
  const isAdmin = useAuthStore((s) => s.user?.isAdmin === true);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [tutorialsEnabled, setTutorialsEnabled] = useState(false);
  const [tutorialsBusy, setTutorialsBusy] = useState(false);
  const [tutorialsError, setTutorialsError] = useState('');
  const [colorError, setColorError] = useState('');
  const [colorBusy, setColorBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .get<Record<string, string>>('/user/settings')
      .then((s) => {
        if (!active) return;
        setSettings(s);
      })
      .catch((e: Error) => {
        if (!active) return;
        setError(e.message || t('Einstellungen konnten nicht geladen werden.'));
      })
      .finally(() => {
        if (!active) return;
        setLoaded(true);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    void api
      .get<TutorialStatusDto | null>('/tutorial/status')
      .then((status) => {
        if (active) setTutorialsEnabled(status?.enabled === true);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const setCreationDefault = async (key: 'fleet_fixed_default' | 'reactor_auto_carryover_default') => {
    const previous = settings[key] ?? '0';
    const value = previous === '1' ? '0' : '1';
    setSettings(current => ({ ...current, [key]: value }));
    try { await api.patch('/user/settings', { [key]: value }); }
    catch (error: unknown) {
      setSettings(current => ({ ...current, [key]: previous }));
      setError(getErrorMessage(error, t('Erzeugungsstandard konnte nicht gespeichert werden.')));
    }
  };

  const setColorScheme = async (value: string) => {
    const previous = settings.css_color_sheet ?? 'default';
    const faction = useAuthStore.getState().user?.faction;
    setSettings(current => ({ ...current, css_color_sheet: value }));
    applyInterfaceTheme(value, faction);
    try { await api.patch('/user/settings', { css_color_sheet: value }); }
    catch (error: unknown) {
      setSettings(current => ({ ...current, css_color_sheet: previous }));
      applyInterfaceTheme(previous, faction);
      setError(getErrorMessage(error, t('Farbschema konnte nicht gespeichert werden.')));
    }
  };

  const setDefault = async (value: string) => {
    const updated = { ...settings, default_view: value };
    setSettings(updated);
    await api.patch('/user/settings', { default_view: value });
  };

  const setOnlineStatus = async (enabled: boolean) => {
    const value = enabled ? '1' : '0';
    const previous = settings.show_online_status ?? '1';
    setSettings(current => ({ ...current, show_online_status: value }));
    try { await api.patch('/user/settings', { show_online_status: value }); }
    catch (error: unknown) {
      setSettings(current => ({ ...current, show_online_status: previous }));
      setError(getErrorMessage(error, t('Online-Status konnte nicht gespeichert werden.')));
    }
  };

  const setProfileVisitOptOut = async (enabled: boolean) => {
    const value = enabled ? '1' : '0';
    setSettings((current) => ({ ...current, profile_visit_optout: value }));
    try {
      await api.patch('/user/settings', { profile_visit_optout: value });
    } catch (error: unknown) {
      setSettings((current) => ({
        ...current,
        profile_visit_optout: enabled ? '0' : '1',
      }));
      setError(
        getErrorMessage(error, t('Datenschutzeinstellung konnte nicht gespeichert werden.')),
      );
    }
  };

  const setInboxMessengerStyle = async (enabled: boolean) => {
    const value = enabled ? '1' : '0';
    setSettings((current) => ({ ...current, inbox_messenger_style: value }));
    try {
      await api.patch('/user/settings', { inbox_messenger_style: value });
    } catch (error: unknown) {
      setSettings((current) => ({
        ...current,
        inbox_messenger_style: enabled ? '0' : '1',
      }));
      setError(
        getErrorMessage(error, t('Nachrichtenansicht konnte nicht gespeichert werden.')),
      );
    }
  };

  const setTerritorialColor = async (value: string) => {
    const previous = settings.rgb_code || '';
    setSettings((current) => ({ ...current, rgb_code: value }));
    setColorBusy(true);
    setColorError('');
    try {
      await api.patch('/user/settings', { rgb_code: value });
    } catch (error: unknown) {
      setSettings((current) => ({ ...current, rgb_code: previous }));
      setColorError(getErrorMessage(error, t('Territorialfarbe konnte nicht gespeichert werden.')));
    } finally {
      setColorBusy(false);
    }
  };

  const setTutorials = async (enabled: boolean) => {
    setTutorialsBusy(true);
    setTutorialsError('');
    try {
      await api.post(enabled ? '/tutorial/reset' : '/tutorial/disable', {});
      setTutorialsEnabled(enabled);
    } catch (error: unknown) {
      setTutorialsError(
        getErrorMessage(error, t('Tutorial-Einstellungen konnten nicht gespeichert werden.')),
      );
    } finally {
      setTutorialsBusy(false);
    }
  };

  if (!loaded) return <p className="text-swu-muted text-sm">{t('Laden...')}</p>;
  if (error) return <p className="text-red-300 text-sm">{error}</p>;

  return (
    <div className="space-y-3 max-w-lg">
      <Section title={t('RPG-Verhalten')}>
        <label className="block text-xs text-swu-muted" htmlFor="rpg-behavior">
          {t('Wie gern betreibst du Rollenspiel?')}
        </label>
        <select
          id="rpg-behavior"
          aria-label={t('RPG-Verhalten')}
          value={settings.rpg_behavior || '0'}
          onChange={(event) => {
            const value = event.target.value;
            setSettings((current) => ({ ...current, rpg_behavior: value }));
            void api.patch('/user/settings', { rpg_behavior: value });
          }}
          className="bg-swu-bg border border-swu-border rounded p-2 text-sm text-swu-primary w-full"
        >
          <option value="0">{t('Nicht gesetzt')}</option>
          <option value="1">{t('Betreibt gerne Rollenspiel')}</option>
          <option value="2">{t('Betreibt gelegentlich Rollenspiel')}</option>
          <option value="3">{t('Betreibt ungern Rollenspiel')}</option>
        </select>
      </Section>
      <Section title={t('Startseite')}>
        <select
          aria-label={t('Startseite')}
          value={settings.default_view || 'maindesk'}
          onChange={(e) => setDefault(e.target.value)}
          className="bg-swu-bg border border-swu-border rounded p-2 text-sm text-swu-primary w-full"
        >
          {DEFAULT_VIEWS.filter((view) => !('adminOnly' in view) || isAdmin).map((view) => (
            <option key={view.key} value={view.key}>{t(view.label)}</option>
          ))}
        </select>
      </Section>
      <Section title={t('Neue Flotten und Schiffe')}>
        <Toggle label={t('Neue Flotten standardmäßig fixieren')} checked={settings.fleet_fixed_default === '1'}
          onChange={() => void setCreationDefault('fleet_fixed_default')} />
        <Toggle label={t('Reaktor-Übertrag für neue Schiffe aktivieren')} checked={settings.reactor_auto_carryover_default === '1'}
          onChange={() => void setCreationDefault('reactor_auto_carryover_default')} />
        <p className="text-xs text-swu-muted">{t('Gilt nur für neu erzeugte Flotten und Schiffe.')}</p>
      </Section>
      <Section title={t('Farbschema')}>
        <label htmlFor="interface-color-scheme" className="text-xs text-swu-muted">{t('Oberfläche')}</label>
        <select id="interface-color-scheme" value={settings.css_color_sheet ?? 'default'}
          onChange={event => void setColorScheme(event.target.value)}
          className="bg-swu-bg border border-swu-border rounded p-2 text-sm text-swu-primary w-full">
          <option value="default">{t('Standard')}</option>
          <option value="contrast">{t('Kontrast (hell)')}</option>
          <option value="faction">{t('Fraktionsakzent')}</option>
        </select>
      </Section>
      <Section title={t('Territorialfarbe')}>
        <div className="flex items-center gap-3 text-sm text-swu-primary">
          <input
            type="color"
            aria-label={t('Territorialfarbe')}
            value={settings.rgb_code || '#000000'}
            disabled={colorBusy}
            onChange={(event) => void setTerritorialColor(event.target.value)}
          />
          <span>{settings.rgb_code || t('Keine Territorialfarbe')}</span>
          <button
            type="button"
            aria-label={t('Territorialfarbe zurücksetzen')}
            disabled={colorBusy || !settings.rgb_code}
            onClick={() => void setTerritorialColor('')}
            className="border border-swu-border bg-swu-bg px-3 py-2 text-xs hover:border-swu-accent disabled:opacity-40"
          >
            {t('Zurücksetzen')}
          </button>
        </div>
        {colorError && <p role="alert" className="mt-2 text-xs text-red-300">{colorError}</p>}
      </Section>
      <Section title={t('Datenschutz')}>
        <Toggle label={t('Online-Status öffentlich anzeigen')}
          description={t('In deiner Allianz bleibt der Online-Status sichtbar.')}
          checked={settings.show_online_status !== '0'}
          onChange={() => void setOnlineStatus(settings.show_online_status === '0')} />
        <label className="flex items-center gap-2 text-sm text-swu-primary">
          <input
            type="checkbox"
            checked={settings.profile_visit_optout === '1'}
            onChange={(event) =>
              void setProfileVisitOptOut(event.target.checked)
            }
          />
          {t('Meine Profilbesuche nicht erfassen')}
        </label>
      </Section>
      <Section title={t('Nachrichten')}>
        <Toggle
          label={t('Persönliche Nachrichten als Messenger anzeigen')}
          description={t('Gespräche nach Siedlern gruppieren')}
          checked={settings.inbox_messenger_style === '1'}
          onChange={() =>
            void setInboxMessengerStyle(settings.inbox_messenger_style !== '1')
          }
        />
      </Section>
      <CrewRanksSection />
      <CrewSpeciesSection />
      <Section title={t('Tutorial')}>
        <div className="flex items-center justify-between gap-4 text-xs">
          <span>{t('Tutorials anzeigen')}</span>
          <button
            type="button"
            role="switch"
            aria-label={t('Tutorials anzeigen')}
            aria-checked={tutorialsEnabled}
            disabled={tutorialsBusy}
            onClick={() => void setTutorials(!tutorialsEnabled)}
            className={`h-5 w-9 border disabled:cursor-not-allowed disabled:opacity-40 ${tutorialsEnabled ? 'border-swu-accent bg-swu-accent/20' : 'border-swu-border bg-swu-bg'}`}
          >
            <span className={`block h-3 w-3 bg-swu-primary transition-transform ${tutorialsEnabled ? 'translate-x-5' : 'translate-x-1'}`} />
          </button>
        </div>
        <button
          type="button"
          disabled={tutorialsBusy}
          className="mt-3 border border-swu-border bg-swu-bg px-3 py-2 text-xs text-swu-primary hover:border-swu-accent disabled:cursor-not-allowed disabled:opacity-40"
          onClick={() => void setTutorials(true)}
        >
          {t('Tutorials neu starten')}
        </button>
        {tutorialsError && (
          <p role="alert" className="mt-2 text-xs text-red-300">
            {tutorialsError}
          </p>
        )}
      </Section>
    </div>
  );
}

/** STU „Crew-Rassen verwalten“: species for new crew, each with a chance (weight 1–100). */
function CrewSpeciesSection() {
  const [species, setSpecies] = useState<CrewSpeciesSelectionDto[]>([]);
  const [chances, setChances] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const apply = (result: CrewSpeciesSelectionDto[]) => {
    setSpecies(result);
    setChances(Object.fromEntries(result.map((entry) => [entry.id, entry.chance === null ? '' : String(entry.chance)])));
  };

  useEffect(() => {
    let active = true;
    api
      .get<CrewSpeciesSelectionDto[]>('/user/crew-species')
      .then((result) => active && apply(result))
      .catch((e: unknown) => active && setError(getErrorMessage(e, t('Crew-Spezies konnten nicht geladen werden.'))));
    return () => {
      active = false;
    };
  }, []);

  const run = async (action: () => Promise<CrewSpeciesSelectionDto[]>, done: string) => {
    setBusy(true);
    setMessage('');
    setError('');
    try {
      apply(await action());
      setMessage(done);
    } catch (e: unknown) {
      setError(getErrorMessage(e, t('Crew-Spezies konnten nicht geändert werden.')));
    } finally {
      setBusy(false);
    }
  };

  const button = 'border border-swu-border bg-swu-bg px-2 py-1 text-xs text-swu-primary hover:border-swu-accent disabled:opacity-40';
  return (
    <Section title={t('Crew-Spezies')}>
      <p className="mb-2 text-xs text-swu-muted">
        {t('Neue Crew erhält eine der ausgewählten Spezies. Die Zufallsrate (1–100) bestimmt den Anteil.')}
      </p>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-swu-muted">
            <th className="py-1 font-normal">{t('Spezies')}</th>
            <th className="py-1 font-normal">{t('Zufallsrate')}</th>
            <th className="py-1 font-normal">{t('Anteil')}</th>
            <th className="py-1 font-normal" />
          </tr>
        </thead>
        <tbody>
          {species.map((entry) => (
            <tr key={entry.id}>
              <td className="py-1 pr-2 text-swu-primary">
                {entry.name}
                {entry.creatorName && <span className="block text-xs text-swu-muted">{t('von {{creatorName}}', { creatorName: entry.creatorName })}</span>}
                {entry.portraits.length > 0 && (
                  <span className="mt-1 flex flex-wrap gap-0.5">
                    {entry.portraits.map((src) => (
                      <img key={src} src={src} width={26} height={26} alt="" />
                    ))}
                  </span>
                )}
              </td>
              <td className="py-1 pr-2">
                {entry.chance !== null && (
                  <span className="flex gap-1">
                    <NumberInput
                      min={1}
                      max={100}
                      aria-label={t('Zufallsrate für {{name}}', { name: entry.name })}
                      value={chances[entry.id] ?? ''}
                      onChange={(event) => setChances((current) => ({ ...current, [entry.id]: event.target.value }))}
                      className="w-16 bg-swu-bg border border-swu-border rounded px-2 py-1 text-sm text-swu-primary"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      className={button}
                      onClick={() =>
                        void run(
                          () => api.patch(`/user/crew-species/${entry.id}`, { chance: Number(chances[entry.id]) }),
                          t('Die Zufallsrate wurde gespeichert'),
                        )
                      }
                    >
                      {t('Speichern')}
                    </button>
                  </span>
                )}
              </td>
              <td className="py-1 pr-2 text-swu-muted">{entry.share === null ? '–' : `${entry.share} %`}</td>
              <td className="py-1 text-right">
                {entry.chance === null ? (
                  <button
                    type="button"
                    disabled={busy}
                    className={button}
                    onClick={() => void run(() => api.post(`/user/crew-species/${entry.id}`, {}), t('Die Crew-Spezies wurde ausgewählt'))}
                  >
                    {t('Auswählen')}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={t('{{name}} abwählen', { name: entry.name })}
                    className={button}
                    onClick={() => void run(() => api.delete(`/user/crew-species/${entry.id}`), t('Die Crew-Spezies wurde abgewählt'))}
                  >
                    X
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {message && <p role="status" className="mt-2 text-xs text-green-300">{message}</p>}
      {error && <p role="alert" className="mt-2 text-xs text-red-300">{error}</p>}
      <CrewSpeciesSubmissionsSection />
    </Section>
  );
}

/** STU options „Crew-Ränge“: own names per rank, empty fields keep the default. */
function CrewRanksSection() {
  const [ranks, setRanks] = useState<CrewRankNameDto[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const apply = (result: CrewRankNameDto[]) => {
    setRanks(result);
    setNames(Object.fromEntries(result.map((rank) => [rank.rank, rank.customName ?? ''])));
  };

  useEffect(() => {
    let active = true;
    api
      .get<CrewRankNameDto[]>('/user/crew-ranks')
      .then((result) => active && apply(result))
      .catch((e: unknown) => active && setError(getErrorMessage(e, t('Crew-Ränge konnten nicht geladen werden.'))));
    return () => {
      active = false;
    };
  }, []);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    setError('');
    try {
      apply(await api.put<CrewRankNameDto[]>('/user/crew-ranks', { names }));
      setMessage(t('Die Crew-Ränge wurden aktualisiert'));
    } catch (e: unknown) {
      setError(getErrorMessage(e, t('Crew-Ränge konnten nicht gespeichert werden.')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title={t('Crew-Ränge')}>
      <p className="mb-2 text-xs text-swu-muted">
        {t('Leere Felder verwenden weiterhin den Standardnamen. Eigene Rangnamen werden bei deiner Crew angezeigt.')}
      </p>
      <form onSubmit={(event) => void save(event)} className="space-y-2">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-swu-muted">
              <th className="py-1 font-normal">{t('Standard')}</th>
              <th className="py-1 font-normal">{t('Eigener Rangname')}</th>
            </tr>
          </thead>
          <tbody>
            {ranks.map((rank) => (
              <tr key={rank.rank}>
                <td className="py-1 pr-2 text-swu-primary">{rank.defaultName}</td>
                <td className="py-1">
                  <input
                    type="text"
                    aria-label={t('Eigener Rangname für {{defaultName}}', { defaultName: rank.defaultName })}
                    maxLength={64}
                    value={names[rank.rank] ?? ''}
                    onChange={(event) => setNames((current) => ({ ...current, [rank.rank]: event.target.value }))}
                    className="w-full bg-swu-bg border border-swu-border rounded px-2 py-1 text-sm text-swu-primary"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <button
          type="submit"
          disabled={busy || ranks.length === 0}
          className="border border-swu-border bg-swu-bg px-3 py-2 text-xs text-swu-primary hover:border-swu-accent disabled:opacity-40"
        >
          {t('Crew-Ränge speichern')}
        </button>
      </form>
      {message && <p role="status" className="mt-2 text-xs text-green-300">{message}</p>}
      {error && <p role="alert" className="mt-2 text-xs text-red-300">{error}</p>}
    </Section>
  );
}

function DangerTab() {
  const [vacationLoading, setVacationLoading] = useState(false);
  const [vacationMsg, setVacationMsg] = useState('');
  const [deletePw, setDeletePw] = useState('');
  const [deleteMsg, setDeleteMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [profile, setProfile] = useState<any>(null);
  const logout = useAuthStore((s) => s.logout);

  useEffect(() => {
    api.get('/auth/me').then(setProfile);
  }, []);

  const toggleVacation = async () => {
    setVacationLoading(true);
    setVacationMsg('');
    try {
      if (profile?.vacationMode) {
        await api.post('/user/vacation/deactivate', {});
        setVacationMsg(t('Kryoschlaf wird beendet'));
      } else {
        await api.post('/user/vacation/activate', {});
        logout();
        // Full load: the redirect of the protected route would drop the query.
        window.location.assign('/?vacation=activated');
        return;
      }
      const updated = await api.get('/auth/me');
      setProfile(updated);
    } catch (error: unknown) {
      setVacationMsg(getErrorMessage(error, t('Fehler')));
    }
    setVacationLoading(false);
  };

  const requestDeletion = async () => {
    setDeleteMsg('');
    try {
      await api.post('/user/delete', { password: deletePw });
      setDeleteMsg(
        t('Löschung beantragt. Bitte bestätige den Link in der E-Mail.'),
      );
      setProfile((current: any) => ({
        ...current,
        deletionMark: AccountDeletionMark.Requested,
      }));
    } catch (error: unknown) {
      setDeleteMsg(getErrorMessage(error, t('Fehler')));
    }
  };

  const revokeDeletion = async () => {
    await api.post('/user/delete/revoke', {});
    setProfile((current: any) => ({
      ...current,
      deletionMark: AccountDeletionMark.None,
    }));
    setDeleteMsg(t('Löschantrag zurückgezogen.'));
  };

  return (
    <div className="space-y-6 max-w-lg">
      <Section title={t('Kryoschlaf (Urlaubsmodus)')}>
        <ul className="mb-2 list-disc space-y-1 pl-5 text-xs text-swu-muted">
          <li>
            {t('Während wirksamen Urlaubs sind dein Konto und die Koloniewirtschaft eingefroren; andere Spieler können nicht mit dir interagieren.')}
          </li>
          <li>
            {t('Wirksam wird der Urlaub erst nach 48 Stunden ohne Login. Jeder Login beendet den Urlaub.')}
          </li>
          <li>{t('Der Urlaubsmodus wird an deinem Spielernamen gekennzeichnet.')}</li>
          <li>
            {t('Eine erneute Aktivierung ist erst 7 Tage nach deiner letzten Aktivierung möglich.')}
          </li>
          <li>
            {t('Schiffsbau, Umrüstung sowie Schiffs- und Stationsreparaturen laufen während des Urlaubs weiter.')}
          </li>
        </ul>
        {profile?.vacationMode && (
          <p className="text-sm text-swu-warning mb-2">
            {t('Wirksam ab {{value}}', { value: profile.vacationStartedAt
              ? new Date(
                  new Date(profile.vacationStartedAt).getTime() + VACATION_DELAY_MS,
                ).toLocaleString(localeTag())
              : '—' })}
          </p>
        )}
        <button
          onClick={toggleVacation}
          disabled={vacationLoading}
          className="px-4 py-2 bg-swu-warning/20 border border-swu-warning text-swu-warning text-sm font-semibold rounded hover:bg-swu-warning/30 transition-colors disabled:opacity-50"
        >
          {profile?.vacationMode
            ? t('Kryoschlaf beenden')
            : t('Kryoschlaf aktivieren')}
        </button>
        {vacationMsg && (
          <p className="text-xs text-swu-muted mt-1">{vacationMsg}</p>
        )}
      </Section>

      <Section title={t('Konto löschen')} danger>
        <p className="text-xs text-swu-muted mb-2">
          {t('Diese Aktion kann nicht rückgängig gemacht werden. Alle Daten werden dauerhaft gelöscht.')}
        </p>
        {profile?.deletionMark === AccountDeletionMark.Requested ? (
          <button
            onClick={() => void revokeDeletion()}
            className="px-4 py-2 border border-swu-border text-swu-primary text-sm rounded"
          >
            {t('Löschantrag zurückziehen')}
          </button>
        ) : !confirmDelete ? (
          <button
            onClick={() => setConfirmDelete(true)}
            className="px-4 py-2 bg-red-500/20 border border-red-500 text-red-400 text-sm font-semibold rounded hover:bg-red-500/30 transition-colors"
          >
            {t('Konto löschen...')}
          </button>
        ) : (
          <div className="space-y-2">
            <Input
              type="password"
              placeholder={t('Passwort bestätigen')}
              value={deletePw}
              onChange={setDeletePw}
            />
            <div className="flex gap-2">
              <button
                onClick={requestDeletion}
                className="px-4 py-2 bg-red-600 text-white text-sm font-semibold rounded hover:bg-red-700 transition-colors"
              >
                {t('Endgültig löschen')}
              </button>
              <button
                onClick={() => setConfirmDelete(false)}
                className="px-4 py-2 bg-swu-bg border border-swu-border text-swu-muted text-sm rounded hover:text-swu-primary transition-colors"
              >
                {t('Abbrechen')}
              </button>
            </div>
          </div>
        )}
        {deleteMsg && <p className="text-xs text-red-400 mt-1">{deleteMsg}</p>}
      </Section>
    </div>
  );
}

function Section({
  title,
  children,
  danger,
}: {
  title: string;
  children: React.ReactNode;
  danger?: boolean;
}) {
  return (
    <div
      className={`bg-swu-surface border rounded-lg p-4 ${
        danger ? 'border-red-500/50' : 'border-swu-border'
      }`}
    >
      <h3
        className={`text-sm font-bold mb-3 ${
          danger ? 'text-red-400' : 'text-swu-muted'
        }`}
      >
        {title}
      </h3>
      {children}
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between py-1 border-b border-swu-border/30 last:border-0">
      <span className="text-xs text-swu-muted">{label}</span>
      <span className="text-sm text-swu-primary font-medium">{value}</span>
    </div>
  );
}

function Input({
  type,
  placeholder,
  value,
  onChange,
}: {
  type: string;
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <input
      type={type}
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full bg-swu-bg border border-swu-border rounded p-2 text-sm text-swu-primary placeholder:text-swu-muted/50"
    />
  );
}

function Toggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <span>
        <span className="block text-sm text-swu-primary">{label}</span>
        {description && (
          <span className="block text-xs text-swu-muted">{description}</span>
        )}
      </span>
      <button
        type="button"
        role="switch"
        aria-label={label}
        aria-checked={checked}
        onClick={onChange}
        className={`w-10 h-5 rounded-full transition-colors relative ${
          checked ? 'bg-swu-accent' : 'bg-swu-border'
        }`}
      >
        <div
          className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0.5'
          }`}
        />
      </button>
    </div>
  );
}
