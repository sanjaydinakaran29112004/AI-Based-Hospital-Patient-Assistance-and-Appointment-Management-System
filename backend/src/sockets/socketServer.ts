import { Server as HttpServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { logger } from '../config/logger';

let io: SocketIOServer | null = null;

export const initSocketServer = (httpServer: HttpServer) => {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.frontendUrl,
      credentials: true,
    },
  });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next();
    try {
      const decoded = jwt.verify(token, env.jwtAccessSecret) as { id: string; role: string };
      socket.data.userId = decoded.id;
      socket.data.role = decoded.role;
    } catch {
      // Allow anonymous socket connection only for public branch queue boards if needed
    }
    next();
  });

  io.on('connection', (socket) => {
    if (socket.data.userId) {
      socket.join(`user:${socket.data.userId}`);
    }
    socket.on('join:branch', (branchId: string) => {
      if (branchId) socket.join(`branch:${branchId}`);
    });
    socket.on('disconnect', () => {
      logger.debug(`Socket disconnected: ${socket.id}`);
    });
  });

  return io;
};

export const emitToUser = (userId: string, event: string, payload: unknown) => {
  if (io && userId) {
    io.to(`user:${userId}`).emit(event, payload);
  }
};

export const emitToBranch = (branchId: string, event: string, payload: unknown) => {
  if (io && branchId) {
    io.to(`branch:${branchId}`).emit(event, payload);
  }
};
