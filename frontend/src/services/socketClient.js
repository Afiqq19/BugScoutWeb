import { io } from 'socket.io-client';

let sharedSocket = null;
let sharedToken = null;

function resolveSocketBaseUrl() {
  const apiBase = import.meta.env.VITE_API_BASE_URL || '/api';
  if (/^https?:\/\//i.test(apiBase)) {
    return apiBase.replace(/\/api\/?$/, '');
  }
  return undefined; // same-origin
}

export function getSupportSocket(token) {
  if (!token) return null;
  if (sharedSocket && sharedToken === token) {
    if (!sharedSocket.connected) {
      sharedSocket.connect();
    }
    return sharedSocket;
  }

  if (sharedSocket) {
    sharedSocket.disconnect();
    sharedSocket = null;
  }

  sharedToken = token;
  sharedSocket = io(resolveSocketBaseUrl(), {
    path: '/socket.io',
    auth: { token },
    transports: ['polling', 'websocket'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1500,
    reconnectionDelayMax: 6000,
  });

  return sharedSocket;
}

export function disconnectSupportSocket() {
  if (sharedSocket) {
    sharedSocket.disconnect();
    sharedSocket = null;
    sharedToken = null;
  }
}
