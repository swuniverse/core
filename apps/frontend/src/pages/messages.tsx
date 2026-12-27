import { PlayerName } from '../components/PlayerName';
import { UserMessageFolders, type UserMessageFolder } from '../components/messaging/UserMessageFolders';
import { useEffect, useState, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PmLink } from '../components/PmLink';
import { BbCodeText } from '../components/BbCodeText';
import { useToast } from '../components/Toast';
import { formatDateTime, formatGameDate, formatGameDateTime } from '../lib/format';
import { api } from '../services/api';
import {
  ContactMode,
  MessageTargetKind,
  type ContactDto,
  type Faction,
  type IgnoredByEntryDto,
  type IgnoreListEntryDto,
  type ReceivedContactDto,
  type UpdateContactPermissionsDto,
} from '@swuniverse/shared';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { tutorialEvent } from '../components/tutorial/useTutorial';
import { messagePreview } from '../components/messaging/message-preview';
import { MessageCard, PageNumbers, type FolderMessage } from '../components/messaging/MessageCard';
import { PageHeader } from '../components/PageHeader';
import { ActionResult, useActionResult } from '../components/ActionResult';
import { useLiveEffect } from '../hooks/use-live-effect';
import { t } from '../lib/i18n';

const messageCount = (count: number) => `${count} ${count === 1 ? t('Nachricht') : t('Nachrichten')}`;

type OriginSeverity = 'INFO' | 'WARNING' | 'CRITICAL';

interface MessageSummary extends FolderMessage {
  originSeverity?: OriginSeverity | null;
  targetKind?: MessageTargetKind | null;
  targetId?: number | null;
  targetParentId?: number | null;
}

type MessageDetail = MessageSummary;

interface FolderSummary {
  folder: MessageFolder;
  unread: number;
  total: number;
}

type MessageFolder =
  | 'PERSONAL'
  | 'SHIP'
  | 'COLONY'
  | 'TRADE'
  | 'SYSTEM'
  | 'OUTBOX'
  | 'STATION';

const MESSAGE_FOLDERS: Array<{
  folder: MessageFolder;
  label: string;
  route: string;
  icon: string;
}> = [
  { folder: 'PERSONAL', get label() { return t('Persönlich'); }, route: 'personal', icon: '✉' },
  { folder: 'SHIP', get label() { return t('Schiffe'); }, route: 'ship', icon: '▲' },
  { folder: 'COLONY', get label() { return t('Kolonien'); }, route: 'colony', icon: '◉' },
  { folder: 'TRADE', get label() { return t('Handel'); }, route: 'trade', icon: '↔' },
  { folder: 'SYSTEM', get label() { return t('System'); }, route: 'system', icon: '◆' },
  { folder: 'OUTBOX', get label() { return t('Postausgang'); }, route: 'outbox', icon: '↗' },
  { folder: 'STATION', get label() { return t('Station'); }, route: 'station', icon: '▣' },
];

export function getMessageTargetRoute(
  kind: MessageTargetKind | null | undefined,
  id: number | null | undefined,
  parentId?: number | null,
): string | null {
  if (!kind || !Number.isInteger(id) || id == null || id < 1) return null;
  const routes: Record<MessageTargetKind, (targetId: number) => string | null> = {
    // Colony details live on the colony page; `/colonies/<id>` is no route.
    [MessageTargetKind.COLONY]: (targetId) => `/colonies?selected=${targetId}`,
    [MessageTargetKind.SPACECRAFT]: (targetId) => `/spacecraft/${targetId}`,
    [MessageTargetKind.HOLONET_POST]: (targetId) => `/holonet/${targetId}`,
    [MessageTargetKind.ALLIANCE_TOPIC]: (targetId) =>
      parentId != null && parentId > 0
        ? `/alliances/${parentId}/forum/topics/${targetId}`
        : null,
  };
  return routes[kind]?.(id) ?? null;
}

function parseFolder(value: string | null): MessageFolder {
  const selected = MESSAGE_FOLDERS.find((folder) => folder.route === value);
  return selected?.folder ?? 'PERSONAL';
}

const severityStyles: Record<OriginSeverity, string> = {
  INFO: 'border-sky-400/60 bg-sky-950/50 text-sky-200',
  WARNING: 'border-amber-400/60 bg-amber-950/50 text-amber-200',
  CRITICAL: 'border-red-400/60 bg-red-950/50 text-red-200',
};

function OriginSeverityBadge({ severity }: { severity: OriginSeverity | null | undefined }) {
  if (!severity) return null;
  return (
    <span
      className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-bold ${severityStyles[severity]}`}
      aria-label={t('Schweregrad: {{severity}}', { severity })}
    >
      {severity}
    </span>
  );
}

function MessageActionRail({
  folder,
  folders,
  messages,
  selectedIds,
  isCompose,
  activeCustom = false,
  onCompose,
  onContacts,
  onFolder,
  onSelectAll,
  onClearSelection,
  onDeleteSelected,
  onMarkFolderRead,
  onEmptyFolder,
}: {
  folder: MessageFolder;
  folders: FolderSummary[];
  messages: MessageSummary[];
  selectedIds: Set<number>;
  isCompose: boolean;
  activeCustom?: boolean;
  onCompose: () => void;
  onContacts: () => void;
  onFolder: (folder: MessageFolder) => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onDeleteSelected: () => void;
  onMarkFolderRead: () => void;
  onEmptyFolder: () => void;
}) {
  const incomingFolder = folder !== 'OUTBOX';

  return (
    <div className="space-y-3 rounded-lg border border-swu-border bg-swu-surface p-3 text-xs">
      <RailSection title={t('Aktionen')}>
        <RailButton onClick={onCompose}>{t('Nachricht verfassen')}</RailButton>
        <RailButton onClick={onContacts}>{t('Kontakte und Ignorierliste')}</RailButton>
        {!isCompose && incomingFolder && (
          <>
            <RailButton onClick={onSelectAll} disabled={messages.length === 0}>
              {t('Alle selektieren')}
            </RailButton>
            <RailButton onClick={onClearSelection} disabled={selectedIds.size === 0}>
              {t('Alle deselektieren')}
            </RailButton>
            <RailButton onClick={onDeleteSelected} disabled={selectedIds.size === 0}>
              {t('Alle selektierten löschen{{value}}', { value: selectedIds.size > 0 ? ` (${selectedIds.size})` : '' })}
            </RailButton>
            <RailButton onClick={onMarkFolderRead}>
              {t('Ordner als gelesen markieren')}
            </RailButton>
            <RailButton onClick={onEmptyFolder} danger>
              {t('Ordner leeren')}
            </RailButton>
          </>
        )}
      </RailSection>

      <RailSection title={t('Notizen')}>
        <Link
          to="/notes"
          aria-label={t('Notizzettel öffnen')}
          className="block rounded px-2 py-1.5 text-swu-muted hover:bg-swu-bg hover:text-swu-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-swu-accent"
        >
          {t('Notizzettel öffnen')}
        </Link>
      </RailSection>

      <RailSection title={t('Ordner')}>
        <nav aria-label={t('Nachrichtenordner')} className="space-y-1">
          {MESSAGE_FOLDERS.map((entry) => {
            const summary = folders.find((item) => item.folder === entry.folder) ?? {
              unread: 0,
              total: 0,
            };
            const active = !isCompose && !activeCustom && folder === entry.folder;
            return (
              <button
                key={entry.folder}
                type="button"
                onClick={() => onFolder(entry.folder)}
                aria-pressed={active}
                className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-swu-accent ${
                  active
                    ? 'bg-swu-accent/15 text-swu-accent'
                    : 'text-swu-muted hover:bg-swu-bg hover:text-swu-primary'
                }`}
              >
                <span>
                  <span aria-hidden="true" className="mr-1.5">{entry.icon}</span>
                  {entry.label}
                </span>
                <span className="font-mono text-[10px]">{summary.unread}/{summary.total}</span>
              </button>
            );
          })}
        </nav>
      </RailSection>
    </div>
  );
}

function RailSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-1 border-b border-swu-border pb-1 font-bold text-swu-primary">{title}</h2>
      <div className="space-y-1">{children}</div>
    </section>
  );
}

function RailButton({
  children,
  onClick,
  disabled = false,
  danger = false,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`block w-full rounded px-2 py-1.5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-swu-accent disabled:cursor-not-allowed disabled:opacity-40 ${
        danger
          ? 'text-red-400 hover:bg-red-950/30 hover:text-red-300'
          : 'text-swu-muted hover:bg-swu-bg hover:text-swu-primary'
      }`}
    >
      {children}
    </button>
  );
}

function ConfirmationDialog({
  kind,
  count,
  onCancel,
  onConfirm,
}: {
  kind: Exclude<Confirmation, null>;
  count: number;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const emptyFolder = kind === 'empty-folder';
  const contacts = kind === 'delete-contacts' || kind === 'delete-all-contacts';
  const ignores = kind === 'delete-ignores' || kind === 'delete-all-ignores';
  const title = emptyFolder
    ? t('Ordner leeren?')
    : contacts
      ? t('Kontakte löschen?')
      : ignores
        ? t('Ignorierungen löschen?')
        : t('Nachrichten löschen?');
  const description = emptyFolder
    ? t('Alle Nachrichten im aktuellen Ordner werden entfernt.')
    : kind === 'delete-all-contacts'
      ? t('Alle Kontakte werden entfernt.')
      : kind === 'delete-all-ignores'
        ? t('Alle Ignorierungen werden entfernt.')
        : contacts
          ? t('{{number}} ausgewählte Kontakte werden entfernt.', { number: count })
          : ignores
            ? t('{{number}} ausgewählte Ignorierungen werden entfernt.', { number: count })
            : t('{{number}} ausgewählte Nachrichten werden entfernt.', { number: count });
  const dialogRef = useRef<HTMLElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    cancelButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
        return;
      }
      if (event.key !== 'Tab') return;

      const focusable = Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      trigger?.focus();
    };
  }, [onCancel]);

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="message-confirmation-title"
      aria-describedby="message-confirmation-description"
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"
    >
      <section
        ref={dialogRef}
        className="w-full max-w-sm rounded-lg border border-swu-border bg-swu-bg p-4"
      >
        <h2 id="message-confirmation-title" className="font-bold text-swu-primary">{title}</h2>
        <p id="message-confirmation-description" className="mt-2 text-sm text-swu-muted">{description}</p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            ref={cancelButtonRef}
            type="button"
            onClick={onCancel}
            className="rounded border border-swu-border px-3 py-1.5 text-xs text-swu-primary"
          >
            {t('Abbrechen')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            aria-label={
              emptyFolder
                ? t('Ordner leeren bestätigen')
                : contacts
                  ? t('Kontakte löschen bestätigen')
                  : ignores
                    ? t('Ignorierungen löschen bestätigen')
                    : t('Nachrichten löschen bestätigen')
            }
            className="rounded border border-red-500/70 bg-red-950/40 px-3 py-1.5 text-xs text-red-300"
          >
            {emptyFolder ? t('Ordner leeren') : t('Löschen')}
          </button>
        </div>
      </section>
    </div>
  );
}

interface InboxResponse {
  data: MessageSummary[];
  total: number;
  page: number;
  limit: number;
}

interface Conversation {
  partnerId: number;
  partner: { username: string; avatar: string | null; faction: Faction | null };
  body: string;
  createdAt: string;
  unread: number;
}

type Tab = 'folders' | 'compose' | 'contacts' | 'ignore-list';
type Confirmation =
  | 'bulk-delete'
  | 'empty-folder'
  | 'delete-contacts'
  | 'delete-all-contacts'
  | 'delete-ignores'
  | 'delete-all-ignores'
  | null;

const CONTACT_MODE_LABELS: Record<ContactMode, string> = {
  get [ContactMode.FRIEND]() { return t('Freund'); },
  get [ContactMode.NEUTRAL]() { return t('Neutral'); },
  get [ContactMode.ENEMY]() { return t('Feind'); },
};

const CONTACT_MODE_STYLES: Record<ContactMode, string> = {
  [ContactMode.FRIEND]: 'text-green-500',
  [ContactMode.NEUTRAL]: 'text-swu-muted',
  [ContactMode.ENEMY]: 'text-red-500',
};

export function MessagesPage() {
  const toast = useToast();
  const actionResult = useActionResult();
  const [searchParams, setSearchParams] = useSearchParams();
  const customParam = Number(searchParams.get('userFolder'));
  const customId = Number.isInteger(customParam) && customParam > 0 ? customParam : null;
  const [userFolders, setUserFolders] = useState<UserMessageFolder[]>([]);
  const refreshUserFolders = async () => {
    const data = await api.get<UserMessageFolder[]>('/messages/user-folders');
    setUserFolders(Array.isArray(data) ? data : []);
  };
  const initialTab = searchParams.get('tab');
  const initialRecipientId = Number(searchParams.get('to'));
  const startsCompose =
    initialTab === 'compose' &&
    Number.isInteger(initialRecipientId) &&
    initialRecipientId > 0;
  const [tab, setTab] = useState<Tab>(startsCompose ? 'compose' : 'folders');
  const [folder, setFolder] = useState<MessageFolder>(() =>
    parseFolder(searchParams.get('folder')),
  );
  const [folders, setFolders] = useState<FolderSummary[]>([]);
  const [messages, setMessages] = useState<MessageSummary[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [limit, setLimit] = useState(6);
  const [messengerStyle, setMessengerStyle] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);

  const [compose, setCompose] = useState({
    recipientName: startsCompose ? (searchParams.get('name') ?? '') : '',
    body: '',
  });
  const [recipientIdInput, setRecipientIdInput] = useState(
    startsCompose ? String(initialRecipientId) : '',
  );
  const [recipientId, setRecipientId] = useState<number | null>(
    startsCompose ? initialRecipientId : null,
  );
  const [correspondence, setCorrespondence] = useState<MessageDetail[]>([]);
  const [sendError, setSendError] = useState<string | null>(null);
  const [contacts, setContacts] = useState<ContactDto[]>([]);
  const [receivedContacts, setReceivedContacts] = useState<ReceivedContactDto[]>([]);
  const [selectedContactIds, setSelectedContactIds] = useState<Set<number>>(new Set());
  const [pendingContactPermissions, setPendingContactPermissions] = useState<Set<number>>(new Set());
  const [newContactId, setNewContactId] = useState('');
  const [newContactName, setNewContactName] = useState('');
  const [newContactMode, setNewContactMode] = useState(ContactMode.NEUTRAL);
  const [contactSearchResults, setContactSearchResults] = useState<{ id: number; username: string }[]>([]);
  const [ignoredPlayers, setIgnoredPlayers] = useState<IgnoreListEntryDto[]>([]);
  const [ignoredBy, setIgnoredBy] = useState<IgnoredByEntryDto[]>([]);
  const [selectedIgnoreIds, setSelectedIgnoreIds] = useState<Set<number>>(new Set());
  const [newIgnoredPlayerId, setNewIgnoredPlayerId] = useState('');
  const searchTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshFolders = async () => {
    const response = await api.get<FolderSummary[]>('/messages/folders');
    setFolders(response);
  };

  const loadMessages = async (selectedFolder: MessageFolder, p: number, background = false) => {
    if (!background) setLoading(true);
    try {
      const response = await api.get<InboxResponse>(
        customId !== null ? `/messages/user-folders/${customId}/messages?page=${p}` : `/messages/folders/${selectedFolder.toLowerCase()}?page=${p}`,
      );
      setMessages(response.data);
      setTotal(response.total);
      setLimit(response.limit);
      if (!background) setSelectedIds(new Set());
      // STU marks displayed messages read on load; refresh rail counters and header badge.
      if (response.data.some((message) => message.isRead === false)) {
        void refreshFolders().catch(() => undefined);
        window.dispatchEvent(new Event('swu:messages-read'));
      }
    } finally {
      setLoading(false);
    }
  };

  const loadConversations = async (p: number, background = false) => {
    if (!background) setLoading(true);
    try {
      const response = await api.get<InboxResponse & { data: Conversation[] }>(
        `/messages/conversations?page=${p}`,
      );
      setConversations(response.data);
      setTotal(response.total);
      setLimit(response.limit);
    } finally {
      setLoading(false);
    }
  };

  useLiveEffect(() => {
    void refreshFolders().catch(() => undefined);
    void refreshUserFolders().catch(() => undefined);
    void api
      .get<Record<string, string>>('/user/settings')
      .then((settings) => setMessengerStyle(settings.inbox_messenger_style === '1'))
      .catch(() => setMessengerStyle(false));
  }, []);

  useLiveEffect((background) => {
    if (tab === 'folders') {
      if (folder === 'PERSONAL' && customId === null && messengerStyle) void loadConversations(page, background);
      else void loadMessages(folder, page, background);
    }
    // Compose offers the own contacts as recipients (STU writePm CONTACT_LIST).
    if (tab === 'compose') {
      void api.get<ContactDto[]>('/contacts').then(setContacts);
    }
    if (tab === 'contacts') {
      void Promise.all([
        api.get<ContactDto[]>('/contacts'),
        api.get<ReceivedContactDto[]>('/contacts/received'),
      ]).then(([owned, received]) => {
        setContacts(owned);
        setReceivedContacts(received);
      });
    }
    if (tab === 'ignore-list') {
      void Promise.all([
        api.get<IgnoreListEntryDto[]>('/ignore-list'),
        api.get<IgnoredByEntryDto[]>('/ignore-list/ignored-by'),
      ]).then(([owned, received]) => {
        setIgnoredPlayers(owned);
        setIgnoredBy(received);
      });
    }
  }, [folder, page, tab, messengerStyle, customId]);

  useEffect(() => {
    const requestedTab = searchParams.get('tab');
    if (requestedTab === 'compose' && startsCompose) return;
    setTab(
      requestedTab === 'compose' ||
        requestedTab === 'contacts' ||
        requestedTab === 'ignore-list'
        ? requestedTab
        : 'folders',
    );
    setFolder(parseFolder(searchParams.get('folder')));
    setPage(1);
  }, [searchParams, startsCompose]);

  const switchFolder = (nextFolder: MessageFolder) => {
    setFolder(nextFolder);
    setTab('folders');
    setPage(1);
    setSelectedIds(new Set());
    setSearchParams({ folder: nextFolder.toLowerCase() });
  };

  const switchToCompose = () => {
    setTab('compose');
    setSelectedIds(new Set());
    setSearchParams({ tab: 'compose' });
  };

  const deleteMessage = async (id: number) => {
    await api.delete(`/messages/${id}`);
    setMessages((prev) => prev.filter((m) => m.id !== id));
    setSelectedIds((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });
    await refreshFolders();
  };

  const toggleSelection = (id: number) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => setSelectedIds(new Set(messages.map((message) => message.id)));

  const clearSelection = () => setSelectedIds(new Set());

  const refreshCurrentFolder = async (nextPage = page) => {
    await Promise.all([loadMessages(folder, nextPage), refreshFolders()]);
  };

  const deleteSelected = async () => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    if (ids.length > 1 && !confirmation) {
      setConfirmation('bulk-delete');
      return;
    }
    setActionError(null);
    try {
      const { affected } = await api.post<{ affected: number }>('/messages/bulk-delete', { ids });
      setConfirmation(null);
      actionResult.show(
        affected < ids.length
          ? [
              t('{{affected}} gelöscht', { affected: messageCount(affected) }),
              ids.length - affected === 1
                ? t('1 Nachricht konnte nicht gelöscht werden')
                : t('{{total}} Nachrichten konnten nicht gelöscht werden', { total: ids.length - affected }),
            ]
          : [t('{{affected}} gelöscht', { affected: messageCount(affected) })],
      );
      await refreshCurrentFolder();
    } catch {
      setActionError(t('Nachrichten konnten nicht gelöscht werden.'));
    }
  };

  const markFolderRead = async () => {
    if (folder === 'OUTBOX') return;
    setActionError(null);
    try {
      const { affected } = await api.post<{ affected: number }>(customId !== null ? `/messages/user-folders/${customId}/mark-read` : `/messages/folders/${folder.toLowerCase()}/mark-read`, {});
      actionResult.show([t('{{messages}} als gelesen markiert', { messages: messageCount(affected) })]);
      await refreshCurrentFolder();
    } catch {
      setActionError(t('Der Ordner konnte nicht als gelesen markiert werden.'));
    }
  };

  const emptyFolder = async () => {
    if (folder === 'OUTBOX') return;
    if (confirmation !== 'empty-folder') {
      setConfirmation('empty-folder');
      return;
    }
    setActionError(null);
    try {
      const { affected } = await api.post<{ affected: number }>(customId !== null ? `/messages/user-folders/${customId}/empty` : `/messages/folders/${folder.toLowerCase()}/empty`, {});
      setConfirmation(null);
      actionResult.show([t('Ordner geleert: {{affected}} gelöscht', { affected: messageCount(affected) })]);
      setSelectedIds(new Set());
      setPage(1);
      await refreshCurrentFolder(1);
    } catch {
      setActionError(t('Der Ordner konnte nicht geleert werden.'));
    }
  };

  const replyTo = (message: MessageSummary) => {
    if (message.senderId === null) return;
    void api
      .get<MessageDetail[]>(`/messages/correspondence/${message.senderId}`)
      .then(setCorrespondence)
      .catch(() => setCorrespondence([]));
    selectRecipient({ id: message.senderId, username: message.sender?.username || '' });
    setCompose((c) => ({ ...c, body: '' }));
    switchToCompose();
  };

  // STU SwitchContactMode: change the mode of the sender's existing contact.
  const setSenderContactMode = async (message: MessageSummary, mode: ContactMode) => {
    if (message.senderId === null || !message.senderContact) return;
    try {
      const contact = await api.patch<ContactDto>(`/contacts/${message.senderContact.id}/mode`, { mode });
      setMessages((current) =>
        current.map((entry) =>
          entry.senderId === message.senderId
            ? { ...entry, senderContact: { id: contact.id, mode: contact.mode } }
            : entry,
        ),
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('Kontaktmodus konnte nicht gespeichert werden'));
    }
  };

  const moveMessage = async (id: number, folderId: number | null) => {
    try {
      await api.post('/messages/user-folders/move', { ids: [id], folderId });
      await refreshCurrentFolder();
    } catch {
      setActionError(t('Die Nachricht konnte nicht verschoben werden.'));
    }
  };

  const openConversation = (conversation: Conversation) => {
    void api
      .get<MessageDetail[]>(`/messages/correspondence/${conversation.partnerId}`)
      .then(setCorrespondence)
      .catch(() => setCorrespondence([]));
    selectRecipient({ id: conversation.partnerId, username: conversation.partner.username });
    setCompose((c) => ({ ...c, body: '' }));
    switchToCompose();
  };

  // STU writePm: the recipient is chosen by settler id (or contact list), not by name search.
  const enterRecipientId = (value: string) => {
    setRecipientIdInput(value);
    setCompose((c) => ({ ...c, recipientName: '' }));
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0) {
      setRecipientId(null);
      return;
    }
    setRecipientId(id);
    searchTimeout.current = setTimeout(() => {
      void api
        .get<{ username: string }>(`/database/settlers/${id}`)
        .then((player) => setCompose((c) => ({ ...c, recipientName: player.username })))
        .catch(() => undefined);
    }, 300);
  };

  useEffect(() => {
    if (startsCompose && !searchParams.get('name')) enterRecipientId(String(initialRecipientId));
  }, []);

  const selectRecipient = (user: { id: number; username: string }) => {
    setCompose((c) => ({ ...c, recipientName: user.username }));
    setRecipientId(user.id);
    setRecipientIdInput(String(user.id));
  };

  const updateContactMode = async (contact: ContactDto, mode: ContactMode) => {
    const updated = await api.patch<ContactDto>(`/contacts/${contact.id}/mode`, { mode });
    setContacts((current) => current.map((entry) => entry.id === contact.id ? updated : entry));
  };

  const updateContactPermissions = async (contact: ContactDto, permissions: UpdateContactPermissionsDto) => {
    setPendingContactPermissions((current) => new Set(current).add(contact.id));
    try {
      const updated = await api.patch<ContactDto>(`/contacts/${contact.id}/permissions`, permissions);
      setContacts((current) => current.map((entry) => entry.id === contact.id ? updated : entry));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('Kontaktfreigabe konnte nicht gespeichert werden'));
    } finally {
      setPendingContactPermissions((current) => { const next = new Set(current); next.delete(contact.id); return next; });
    }
  };

  const updateContactComment = async (contact: ContactDto, comment: string) => {
    const updated = await api.patch<ContactDto>(`/contacts/${contact.id}/comment`, { comment });
    setContacts((current) => current.map((entry) => entry.id === contact.id ? updated : entry));
  };

  const addContact = async () => {
    const playerId = Number(newContactId);
    if (!Number.isInteger(playerId) || playerId <= 0) return;
    const created = await api.post<ContactDto>('/contacts', { playerId, mode: newContactMode });
    setContacts((current) => [...current, created]);
    setNewContactId('');
    setNewContactName('');
  };

  const searchContact = (query: string) => {
    setNewContactName(query);
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    if (query.trim().length < 2) return setContactSearchResults([]);
    searchTimeout.current = setTimeout(() => {
      void api.get<{ id: number; username: string }[]>(`/user/search?q=${encodeURIComponent(query)}`)
        .then(setContactSearchResults)
        .catch(() => setContactSearchResults([]));
    }, 300);
  };

  const removeContacts = async (all = false) => {
    if (all) await api.delete('/contacts/all');
    else await api.delete('/contacts', {
      method: 'DELETE',
      body: JSON.stringify({ ids: [...selectedContactIds] }),
    });
    const removed = all ? new Set(contacts.map((entry) => entry.id)) : selectedContactIds;
    setContacts((current) => current.filter((entry) => !removed.has(entry.id)));
    actionResult.show([t('{{size}} {{value}} gelöscht', { size: removed.size, value: removed.size === 1 ? t('Kontakt') : t('Kontakte') })]);
    setSelectedContactIds(new Set());
    setConfirmation(null);
  };

  const chooseContactRecipient = (contactUserId: number) => {
    const contact = contacts.find((entry) => entry.contactUserId === contactUserId);
    if (contact) selectRecipient({ id: contact.contactUserId, username: contact.contactUsername });
  };

  const addIgnoredPlayer = async () => {
    const playerId = Number(newIgnoredPlayerId);
    if (!Number.isInteger(playerId) || playerId <= 0) return;
    const created = await api.post<IgnoreListEntryDto>('/ignore-list', { playerId });
    setIgnoredPlayers((current) => [...current, created]);
    setNewIgnoredPlayerId('');
  };

  const removeIgnoredPlayers = async (all = false) => {
    if (all) await api.delete('/ignore-list/all');
    else await api.delete('/ignore-list', {
      method: 'DELETE',
      body: JSON.stringify({ ids: [...selectedIgnoreIds] }),
    });
    const removed = all
      ? new Set(ignoredPlayers.map((entry) => entry.id))
      : selectedIgnoreIds;
    setIgnoredPlayers((current) => current.filter((entry) => !removed.has(entry.id)));
    actionResult.show([t('{{size}} {{value}} von der Ignorierliste gelöscht', { size: removed.size, value: removed.size === 1 ? t('Eintrag') : t('Einträge') })]);
    setSelectedIgnoreIds(new Set());
    setConfirmation(null);
  };

  const sendMessage = async () => {
    if (!recipientId) return;
    try {
      await api.post('/messages', {
        recipientId,
        body: compose.body,
      });
      await tutorialEvent('messages.sent');
      setCompose({ recipientName: '', body: '' });
      setRecipientId(null);
      setRecipientIdInput('');
      setCorrespondence([]);
      setSendError(null);
      switchFolder('OUTBOX');
      await refreshFolders();
    } catch (error) {
      const message = error instanceof Error
        ? error.message
        : t('Die Nachricht konnte nicht gesendet werden.');
      toast.error(message);
      setSendError(message);
    }
  };

  const totalPages = Math.ceil(total / limit);
  const currentFolder = MESSAGE_FOLDERS.find(
    (entry) => entry.folder === folder,
  )!;

  const timeAgo = (dateStr: string) => {
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return t('gerade eben');
    if (mins < 60) return t('vor {{mins}}m', { mins });
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return t('vor {{hrs}}h', { hrs });
    const days = Math.floor(hrs / 24);
    if (days < 7) return t('vor {{days}}d', { days });
    return formatGameDate(dateStr);
  };

  return (
    <div className="p-3 md:p-6">
      <div className="mb-4 space-y-3">
        <PageHeader segments={[{ label: t('Nachrichten') }]} />
        <ActionResult messages={actionResult.messages} onClose={actionResult.clear} />
      </div>

      <button
        type="button"
        onClick={() => setMobileActionsOpen((open) => !open)}
        aria-expanded={mobileActionsOpen}
        aria-controls="mobile-message-actions"
        className="mb-3 w-full rounded-lg border border-swu-border bg-swu-surface px-3 py-2 text-left text-xs text-swu-primary md:hidden"
      >
        {t('Aktionen und Ordner anzeigen')}
      </button>

      <div className="flex flex-col gap-4 md:flex-row">
        <aside
          data-tutorial="message-folders"
          id="mobile-message-actions"
          aria-label={t('Nachrichtenaktionen')}
          className={`${mobileActionsOpen ? 'block' : 'hidden'} order-first w-full md:order-last md:block md:w-60 md:shrink-0`}
        >
          <MessageActionRail
            folder={folder}
            activeCustom={customId !== null}
            folders={folders}
            messages={messages}
            selectedIds={selectedIds}
            isCompose={tab === 'compose'}
            onCompose={switchToCompose}
            onContacts={() => setSearchParams({ tab: 'contacts' })}
            onFolder={switchFolder}
            onSelectAll={selectAll}
            onClearSelection={clearSelection}
            onDeleteSelected={deleteSelected}
            onMarkFolderRead={markFolderRead}
            onEmptyFolder={emptyFolder}
          />
          <UserMessageFolders folders={userFolders} activeId={customId}
            onSelect={id => setSearchParams(id === null ? { folder: 'personal' } : { folder: 'personal', userFolder: String(id) })}
            onRefresh={refreshUserFolders}
            moveIds={tab === 'folders' && folder === 'PERSONAL' ? [...selectedIds] : []}
            onMoved={async (affected, folderName) => {
              actionResult.show([t('{{affected}} nach „{{folderName}}“ verschoben', { affected: messageCount(affected), folderName })]);
              await refreshCurrentFolder();
            }} />
        </aside>

        <div className="min-w-0 flex-1">
      {actionError && (
        <p role="alert" className="mb-3 rounded border border-red-500/60 bg-red-950/30 px-3 py-2 text-xs text-red-200">
          {actionError}
        </p>
      )}
      {tab === 'ignore-list' ? (
        <div className="space-y-4 text-xs">
          <section className="border border-swu-border bg-swu-surface/70">
            <header className="border-b border-swu-border px-3 py-2 font-bold text-swu-primary">{t('Ignorierliste')}</header>
            {ignoredPlayers.length === 0 ? (
              <p className="p-3 text-swu-muted">{t('Du ignorierst derzeit keinen Siedler.')}</p>
            ) : (
              <table className="w-full">
                <tbody>
                  {ignoredPlayers.map((entry) => (
                    <tr key={entry.id} className="border-t border-swu-border">
                      <td className="px-2 py-1"><input type="checkbox" aria-label={t('{{ignoredUsername}} markieren', { ignoredUsername: entry.ignoredUsername })} checked={selectedIgnoreIds.has(entry.id)} onChange={() => setSelectedIgnoreIds((current) => { const next = new Set(current); if (next.has(entry.id)) next.delete(entry.id); else next.add(entry.id); return next; })} /></td>
                      <td className="px-2 py-1"><Link to={`/players/${entry.ignoredUserId}`} className="text-swu-primary hover:text-swu-accent"><PlayerName name={entry.ignoredUsername} /></Link></td>
                      <td className="px-2 py-1 text-swu-muted">{formatDateTime(entry.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="flex gap-2 border-t border-swu-border p-2"><button disabled={!selectedIgnoreIds.size} onClick={() => setConfirmation('delete-ignores')} className="border border-swu-border px-2 py-1 disabled:opacity-40">{t('Markierte löschen')}</button><button disabled={!ignoredPlayers.length} onClick={() => setConfirmation('delete-all-ignores')} className="border border-swu-border px-2 py-1 disabled:opacity-40">{t('Alle löschen')}</button></div>
          </section>
          <section className="border border-swu-border bg-swu-surface/70 p-3"><h2 className="mb-2 font-bold text-swu-primary">{t('Siedler ignorieren')}</h2><div className="flex gap-2"><input aria-label={t('Siedler-ID ignorieren')} value={newIgnoredPlayerId} onChange={(event) => setNewIgnoredPlayerId(event.target.value)} placeholder={t('Siedler-ID')} className="border border-swu-border bg-swu-bg px-2 py-1" /><button onClick={() => void addIgnoredPlayer()} className="border border-swu-accent px-2 py-1 text-swu-accent">{t('Ignorieren')}</button></div></section>
          <section className="border border-swu-border bg-swu-surface/70"><header className="border-b border-swu-border px-3 py-2 font-bold text-swu-primary">{t('Siedler, die Dich ignorieren')}</header>{ignoredBy.length === 0 ? <p className="p-3 text-swu-muted">{t('Keine Einträge.')}</p> : <table className="w-full"><tbody>{ignoredBy.map((entry) => <tr key={entry.id} className="border-t border-swu-border"><td className="px-2 py-1"><Link to={`/players/${entry.ownerId}`} className="text-swu-primary"><PlayerName name={entry.ownerUsername} /></Link></td><td className="px-2 py-1 text-swu-muted">{formatDateTime(entry.createdAt)}</td></tr>)}</tbody></table>}</section>
          <button type="button" onClick={() => setSearchParams({ tab: 'contacts' })} className="text-swu-primary hover:text-swu-accent">{t('Zur Kontaktliste')}</button>
        </div>
      ) : tab === 'contacts' ? (
        <div className="space-y-4 text-xs">
          <section className="border border-swu-border bg-swu-surface/70">
            <header className="border-b border-swu-border px-3 py-2 font-bold text-swu-primary">{t('Kontakte')}</header>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead><tr className="bg-swu-header text-swu-text"><th></th><th className="px-2 py-1">{t('Siedler')}</th><th>{t('Modus')}</th><th>{t('Als Freund behandeln')}</th><th>{t('Live-Position teilen')}</th><th>{t('Kommentar')}</th><th>{t('Datum')}</th><th>{t('Aktion')}</th></tr></thead>
                <tbody>
                  {contacts.map((contact) => (
                    <tr key={contact.id} className="border-t border-swu-border">
                      <td className="px-2 py-1"><input type="checkbox" aria-label={t('{{contactUsername}} markieren', { contactUsername: contact.contactUsername })} checked={selectedContactIds.has(contact.id)} onChange={() => setSelectedContactIds((current) => { const next = new Set(current); if (next.has(contact.id)) next.delete(contact.id); else next.add(contact.id); return next; })} /></td>
                      <td className="px-2 py-1"><PlayerAvatar name={contact.contactUsername} avatar={null} faction={null} decorative className="mr-2 size-7" /><Link to={`/players/${contact.contactUserId}`} className="text-swu-primary hover:text-swu-accent"><PlayerName name={contact.contactUsername} /></Link></td>
                      <td className="px-2 py-1"><select aria-label={t('Modus für {{contactUsername}}', { contactUsername: contact.contactUsername })} value={contact.mode} onChange={(event) => void updateContactMode(contact, event.target.value as ContactMode)} className={`bg-swu-bg border border-swu-border px-1 py-0.5 ${CONTACT_MODE_STYLES[contact.mode]}`}>{Object.values(ContactMode).map((mode) => <option key={mode} value={mode}>{CONTACT_MODE_LABELS[mode]}</option>)}</select></td>
                      <td className="px-2 py-1 text-center"><input type="checkbox" aria-label={t('Als Freund behandeln: {{contactUsername}}', { contactUsername: contact.contactUsername })} title={t('Du behandelst diesen Kontakt als Freund; die Gegenrichtung bleibt unverändert.')} checked={contact.treatAsFriend ?? false} disabled={pendingContactPermissions.has(contact.id)} onChange={(event) => void updateContactPermissions(contact, { treatAsFriend: event.target.checked })} /></td>
                      <td className="px-2 py-1 text-center"><input type="checkbox" aria-label={t('Live-Position teilen mit {{contactUsername}}', { contactUsername: contact.contactUsername })} title={t('Du teilst Deine eigenen Schiffspositionen mit diesem Kontakt, nicht umgekehrt.')} checked={contact.shareLivePositions ?? false} disabled={pendingContactPermissions.has(contact.id)} onChange={(event) => void updateContactPermissions(contact, { shareLivePositions: event.target.checked })} /></td>
                      <td className="px-2 py-1"><input defaultValue={contact.comment} aria-label={t('Kommentar für {{contactUsername}}', { contactUsername: contact.contactUsername })} onBlur={(event) => void updateContactComment(contact, event.target.value)} className="bg-swu-bg border border-swu-border px-1 py-0.5" /></td>
                      <td className="px-2 py-1">{formatDateTime(contact.createdAt)}</td>
                      <td className="px-2 py-1"><PmLink playerId={contact.contactUserId} playerName={contact.contactUsername} className="text-swu-primary">{t('PM')}</PmLink></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex gap-2 border-t border-swu-border p-2"><button disabled={!selectedContactIds.size} onClick={() => setConfirmation('delete-contacts')} className="border border-swu-border px-2 py-1 disabled:opacity-40">{t('Markierte löschen')}</button><button disabled={!contacts.length} onClick={() => setConfirmation('delete-all-contacts')} className="border border-swu-border px-2 py-1 disabled:opacity-40">{t('Alle löschen')}</button></div>
          </section>
          <section className="border border-swu-border bg-swu-surface/70 p-3"><h2 className="mb-2 font-bold text-swu-primary">{t('Kontakt hinzufügen')}</h2><div className="flex flex-wrap gap-2"><input aria-label={t('Siedler-ID')} value={newContactId} onChange={(event) => setNewContactId(event.target.value)} placeholder={t('Siedler-ID')} className="bg-swu-bg border border-swu-border px-2 py-1" /><div className="relative"><input aria-label={t('Siedlername')} value={newContactName} onChange={(event) => searchContact(event.target.value)} placeholder={t('Name suchen')} className="bg-swu-bg border border-swu-border px-2 py-1" />{contactSearchResults.length > 0 && <div className="absolute z-10 w-full border border-swu-border bg-swu-surface">{contactSearchResults.map((result) => <button key={result.id} onClick={() => { setNewContactId(String(result.id)); setNewContactName(result.username); setContactSearchResults([]); }} className="block w-full px-2 py-1 text-left"><PlayerName name={result.username} /></button>)}</div>}</div><select value={newContactMode} onChange={(event) => setNewContactMode(event.target.value as ContactMode)} className="bg-swu-bg border border-swu-border px-2 py-1">{Object.values(ContactMode).map((mode) => <option key={mode} value={mode}>{CONTACT_MODE_LABELS[mode]}</option>)}</select><button onClick={() => void addContact()} className="border border-swu-accent px-2 py-1 text-swu-accent">{t('Hinzufügen')}</button></div></section>
          <section className="border border-swu-border bg-swu-surface/70"><header className="border-b border-swu-border px-3 py-2 font-bold text-swu-primary">{t('Einträge anderer Siedler über Dich')}</header>{receivedContacts.length === 0 ? <p className="p-3 text-swu-muted">{t('Keine Einträge.')}</p> : <table className="w-full"><tbody>{receivedContacts.map((contact) => <tr key={contact.id} className="border-t border-swu-border"><td className={`px-2 py-1 ${CONTACT_MODE_STYLES[contact.mode]}`}>{CONTACT_MODE_LABELS[contact.mode]}</td><td className="px-2 py-1"><Link to={`/players/${contact.ownerId}`} className="text-swu-primary"><PlayerName name={contact.ownerUsername} /></Link></td><td>{formatDateTime(contact.createdAt)}</td></tr>)}</tbody></table>}</section>
          <button type="button" onClick={() => setSearchParams({ tab: 'ignore-list' })} className="text-swu-primary hover:text-swu-accent">{t('Ignorierliste öffnen')}</button>
        </div>
      ) : tab === 'compose' ? (
        <div data-tutorial="message-compose" className="bg-swu-surface border border-swu-border rounded-lg p-4 max-w-lg space-y-3">
          {sendError && (
            <p role="alert" className="border border-red-500/60 bg-red-950/30 px-3 py-2 text-xs text-red-200">
              {sendError}
            </p>
          )}
          <div>
            <label htmlFor="pm-recipient-id" className="text-xs text-swu-muted">{t('Empfänger (Siedler-ID)')}</label>
            <div className="mt-1 flex items-center gap-2">
              <input
                id="pm-recipient-id"
                inputMode="numeric"
                value={recipientIdInput}
                onChange={(e) => enterRecipientId(e.target.value.trim())}
                className="w-28 bg-swu-bg border border-swu-border rounded px-3 py-1.5 text-sm text-swu-primary"
              />
              {compose.recipientName && <PlayerName name={compose.recipientName} />}
            </div>
          </div>
          <div>
            <label htmlFor="pm-body" className="text-xs text-swu-muted">{t('Nachricht')}</label>
            <textarea
              id="pm-body"
              value={compose.body}
              onChange={(e) => setCompose({ ...compose, body: e.target.value })}
              rows={5}
              className="w-full bg-swu-bg border border-swu-border rounded px-3 py-1.5 text-sm text-swu-primary mt-1 resize-none"
            />
          </div>
          <label htmlFor="contact-recipient" className="text-xs text-swu-muted">
            {t('Kontakt wählen')}
          </label>
          <select
            id="contact-recipient"
            aria-label={t('Kontakt wählen')}
            value={recipientId ?? ''}
            onChange={(event) => chooseContactRecipient(Number(event.target.value))}
            className="w-full bg-swu-bg border border-swu-border rounded px-3 py-1.5 text-sm text-swu-primary"
          >
            <option value="">{t('Kontakt wählen')}</option>
            {contacts.map((contact) => (
              <option key={contact.id} value={contact.contactUserId}>
                {contact.contactUsername}
              </option>
            ))}
          </select>
          <button
            data-tutorial="message-send"
            onClick={sendMessage}
            disabled={!recipientId}
            className="px-4 py-1.5 bg-swu-accent/20 border border-swu-accent text-swu-accent text-sm rounded hover:bg-swu-accent/30 transition-colors disabled:opacity-50"
          >
            {t('Senden')}
          </button>
          {correspondence.length > 0 && (
            <section className="border border-swu-border bg-swu-surface/70">
              <header className="border-b border-swu-border px-3 py-2 text-xs font-bold text-swu-primary">
                {t('Korrespondenz')}
              </header>
              <div className="divide-y divide-swu-border">
                {correspondence.map((message) => (
                  <article key={message.id} className="px-3 py-2 text-xs">
                    <div className="mb-1 flex justify-between gap-3 text-swu-muted">
                      <span>{t('Von:')}{' '}<PlayerName name={message.sender?.username ?? 'System'} /></span>
                      <time dateTime={message.createdAt}>
                        {formatGameDateTime(message.createdAt)}
                      </time>
                    </div>
                    <BbCodeText
                      text={message.body}
                      className="whitespace-pre-wrap text-swu-text"
                    />
                  </article>
                ))}
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4 md:flex-row">
          <h2 className="sr-only">{currentFolder.label}</h2>
          <div className="flex-1 bg-swu-surface border border-swu-border rounded-lg overflow-hidden">
            {loading ? (
              <div className="p-4 text-swu-muted text-sm">{t('Laden...')}</div>
            ) : folder === 'PERSONAL' && customId === null && messengerStyle ? (
              conversations.length === 0 ? (
                <div className="p-4 text-swu-muted text-sm">{t('Keine Nachrichten.')}</div>
              ) : (
                <div className="divide-y divide-swu-border/50">
                  {conversations.map((conversation) => (
                    <button
                      key={conversation.partnerId}
                      type="button"
                      onClick={() => openConversation(conversation)}
                      className="flex w-full items-center gap-3 p-3 text-left hover:bg-swu-bg/50"
                    >
                      <PlayerAvatar
                        name={conversation.partner.username}
                        avatar={conversation.partner.avatar}
                        faction={conversation.partner.faction}
                        decorative
                        className="size-9"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span className="font-bold text-swu-primary">
                            <PlayerName name={conversation.partner.username} />
                          </span>
                          <span className="text-[10px] text-swu-muted">
                            {timeAgo(conversation.createdAt)}
                          </span>
                        </span>
                        <span className="block truncate text-xs text-swu-muted">
                          {messagePreview(conversation.body)}
                        </span>
                      </span>
                      {conversation.unread > 0 && (
                        <span className="rounded-full bg-swu-accent px-2 py-0.5 text-[10px] font-bold text-swu-bg">
                          {conversation.unread}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )
            ) : messages.length === 0 ? (
              <div className="p-4 text-swu-muted text-sm">
                {t('Keine Nachrichten.')}
              </div>
            ) : (
              <div className="divide-y divide-swu-border/50">
                {messages.map((msg) => (
                  <MessageCard
                    key={msg.id}
                    message={msg}
                    outbox={folder === 'OUTBOX'}
                    selected={selectedIds.has(msg.id)}
                    targetRoute={getMessageTargetRoute(msg.targetKind, msg.targetId, msg.targetParentId)}
                    badge={<OriginSeverityBadge severity={msg.originSeverity} />}
                    moveFolders={folder === 'PERSONAL' && !msg.isSystem ? userFolders : null}
                    currentUserFolderId={customId}
                    onToggle={() => toggleSelection(msg.id)}
                    onDelete={() => void deleteMessage(msg.id)}
                    onReply={() => replyTo(msg)}
                    onContactMode={(mode) => void setSenderContactMode(msg, mode)}
                    onMove={(folderId) => void moveMessage(msg.id, folderId)}
                  />
                ))}
              </div>
            )}

            <PageNumbers page={page} totalPages={totalPages} onPage={setPage} />
          </div>
        </div>
      )}
        </div>
      </div>

      {confirmation && (
        <ConfirmationDialog
          kind={confirmation}
          count={
            confirmation === 'delete-ignores'
              ? selectedIgnoreIds.size
              : confirmation === 'delete-contacts'
                ? selectedContactIds.size
                : selectedIds.size
          }
          onCancel={() => setConfirmation(null)}
          onConfirm={() => {
            if (confirmation === 'bulk-delete') return deleteSelected();
            if (confirmation === 'empty-folder') return emptyFolder();
            if (confirmation === 'delete-contacts' || confirmation === 'delete-all-contacts') {
              return removeContacts(confirmation === 'delete-all-contacts');
            }
            return removeIgnoredPlayers(confirmation === 'delete-all-ignores');
          }}
        />
      )}
    </div>
  );
}
