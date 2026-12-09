import { io, type Socket } from 'socket.io-client';
import { API_BASE_URL } from '../config/api';
import { authStorage } from './authStorage';

let socket: Socket | null = null;

export async function getConnectedSocket(): Promise<Socket | null> {
  if (socket?.connected) return socket;

  const tokens = await authStorage.getTokens();
  if (!tokens?.accessToken) return null;

  if (!socket) {
    socket = io(API_BASE_URL, {
      auth: { token: tokens.accessToken },
      transports: ['websocket', 'polling'],
      autoConnect: true,
    });
  } else if (!socket.connected) {
    socket.auth = { token: tokens.accessToken };
    socket.connect();
  }

  return socket;
}

export function updateSocketToken(accessToken: string): void {
  if (!socket) return;
  socket.auth = { token: accessToken };
  if (socket.connected) {
    socket.disconnect().connect();
  }
}

export function disconnectSocket(): void {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
