import { io, type Socket } from 'socket.io-client';
import type { Ack, ClientToServerEvents, ServerToClientEvents } from '@my-ride/shared';

// One resolution rule for both transports — see the note in lib/api.ts.
import { API_URL } from './api';

export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socket: AppSocket | null = null;

export function connectSocket(userId: string, role: 'rider' | 'driver'): AppSocket {
  // Identity is baked into the connection, so switching roles must reconnect.
  if (socket) {
    socket.disconnect();
    socket = null;
  }
  socket = io(API_URL, {
    auth: { userId, role },
    transports: ['websocket'],
    reconnectionDelay: 600,
    reconnectionDelayMax: 4_000,
  });
  return socket;
}

export function getSocket(): AppSocket {
  if (!socket) throw new Error('Socket used before connect — check the session bootstrap');
  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}

/**
 * Promise wrapper over Socket.IO acks. Every server handler replies with the same
 * `Ack` shape, so callers get a normal `await` + `try/catch` instead of callbacks.
 */
export function emitAck<E extends keyof ClientToServerEvents, T = void>(
  event: E,
  ...args: unknown[]
): Promise<T> {
  return new Promise((resolve, reject) => {
    const s = getSocket();
    const timeout = setTimeout(() => reject(new Error('The server did not respond')), 12_000);

    (s.emit as (event: string, ...a: unknown[]) => void)(event, ...args, (reply: Ack<T>) => {
      clearTimeout(timeout);
      if (reply?.ok) resolve(reply.data);
      else reject(new Error(reply?.message ?? 'Request failed'));
    });
  });
}
