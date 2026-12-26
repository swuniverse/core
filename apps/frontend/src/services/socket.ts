import { io, Socket } from 'socket.io-client';
import { WsEventType } from '@swuniverse/shared';
import { getFreshAccessToken } from './api';
import { notifyLive, setLiveOffline } from './live';

const RECONNECT_MS = 5_000;
/** The server rejects a bad token right after connecting; only a connection older than this counts. */
const STABLE_MS = 1_000;

let socket: Socket | null = null;
let retryTimer: number | undefined;
let stableTimer: number | undefined;

/** One connection per tab, shared by all `useSocket` hooks. */
export function connectSocket(): Socket {
  if (socket) return socket;

  const created = io('/game', {
    // Asked on every (re)connect: the access token expires after 15 minutes.
    auth: (send) => {
      void getFreshAccessToken().then((token) => send({ token }));
    },
    transports: ['websocket'],
    reconnection: true,
    reconnectionDelay: 2000,
  });
  socket = created;

  created.on('connect', () => {
    console.debug('[WS] connected');
    // Events sent while offline are lost, so every view reloads.
    window.clearTimeout(stableTimer);
    stableTimer = window.setTimeout(() => {
      if (!created.connected) return;
      setLiveOffline(false);
      notifyLive();
    }, STABLE_MS);
  });

  created.on('disconnect', (reason) => {
    console.debug('[WS] disconnected:', reason);
    // A server restart; a rejected sign-in alone says nothing about the API.
    if (reason !== 'io server disconnect') setLiveOffline(true);
    // socket.io never reconnects by itself after the server closed the connection.
    if (reason !== 'io server disconnect') return;
    window.clearTimeout(retryTimer);
    retryTimer = window.setTimeout(() => created.connect(), RECONNECT_MS);
  });

  // Every event concerns this player. A tick reloads the whole page anyway (see AppShell).
  created.onAny((event: string) => {
    if (event !== WsEventType.TICK) notifyLive();
  });

  return created;
}

export function disconnectSocket() {
  window.clearTimeout(retryTimer);
  window.clearTimeout(stableTimer);
  socket?.disconnect();
  socket = null;
  setLiveOffline(false);
}
