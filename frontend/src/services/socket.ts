import { io, Socket } from 'socket.io-client';
import { getAccessToken } from './authStorage';

let socket: Socket | null = null;
let lastToken = '';

export const getSocket = (): Socket => {
  const currentToken = getAccessToken() || '';
  if (socket && lastToken !== currentToken) {
    socket.disconnect();
    socket = null;
  }
  if (!socket) {
    const url = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1').replace('/api/v1', '');
    lastToken = currentToken;
    socket = io(url, {
      auth: { token: currentToken },
      autoConnect: Boolean(currentToken),
    });
  }
  return socket;
};

export const disconnectSocket = () => {
  if (socket) {
    socket.disconnect();
    socket = null;
    lastToken = '';
  }
};
