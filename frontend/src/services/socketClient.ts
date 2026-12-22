import { io, type Socket } from 'socket.io-client';
import { API_BASE_URL } from '../config/api';
import { authStorage } from './authStorage';

let socket: Socket | null = null;
let intentionallyDisconnected = false;

function isSocketAuthError(err: Error): boolean {
  const msg = err.message.toLowerCase();
  return (
    msg.includes('unauthorized') ||
    msg.includes('invalid token') ||
    msg.includes('jwt') ||
    msg.includes('expired') ||
    msg.includes('auth')
  );
}

export async function getConnectedSocket(): Promise<Socket | null> {
  if (socket?.connected) return socket;

  const tokens = await authStorage.getTokens();
  if (!tokens?.accessToken) return null;

  intentionallyDisconnected = false;

  if (!socket) {
    socket = io(API_BASE_URL, {
      auth: { token: tokens.accessToken },
      transports: ['websocket', 'polling'],
      autoConnect: true,
    });
    socket.on('connect_error', (err: Error) => {
      if (isSocketAuthError(err) && socket) {
        // Stop tight retry loop with stale token; updateSocketToken() will reconnect after refresh.
        socket.disconnect();
      }
    });
  } else if (!socket.connected) {
    socket.auth = { token: tokens.accessToken };
    socket.connect();
  }

  return socket;
}

export function updateSocketToken(accessToken: string): void {
  if (!socket) return;
  intentionallyDisconnected = false;
  socket.auth = { token: accessToken };
  if (socket.connected) {
    socket.disconnect().connect();
  } else {
    socket.connect();
  }
}

export function disconnectSocket(): void {
  intentionallyDisconnected = true;
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

export function isSocketIntentionallyDisconnected(): boolean {
  return intentionallyDisconnected;
}
