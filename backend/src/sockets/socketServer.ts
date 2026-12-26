import { Server as HttpServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { User } from '../database/models/auth.models';

let io: SocketIOServer | null = null;

export const initSocketServer = (httpServer: HttpServer) => {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.frontendUrl,
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token || typeof token !== 'string') {
      return next(new Error('Authentication required for realtime connection.'));
    }
    try {
      const decoded = jwt.verify(token, env.jwtAccessSecret) as { id: string; role: string };
      const user = await User.findById(decoded.id).select('role assignedBranch isActive');
      if (!user || !user.isActive) {
        return next(new Error('User account is inactive or no longer exists.'));
      }
      socket.data.userId = user._id.toString();
      socket.data.role = user.role;
      socket.data.assignedBranch = user.assignedBranch ? user.assignedBranch.toString() : null;
      return next();
    } catch {
      return next(new Error('Invalid or expired authentication token.'));
    }
  });

  io.on('connection', (socket) => {
    if (socket.data.userId) {
      socket.join(`user:${socket.data.userId}`);
    }
    if (['hospital_admin', 'receptionist', 'doctor'].includes(socket.data.role) && socket.data.assignedBranch) {
      socket.join(`branch:${socket.data.assignedBranch}`);
    }

    socket.on('join:branch', (branchId: string) => {
      if (!branchId || typeof branchId !== 'string') return;
      const role = socket.data.role;
      const assignedBranch = socket.data.assignedBranch;

      if (role === 'super_admin') {
        socket.join(`branch:${branchId}`);
        return;
      }
      if (['hospital_admin', 'receptionist', 'doctor'].includes(role) && assignedBranch === branchId) {
        socket.join(`branch:${branchId}`);
        return;
      }
      socket.emit('socket:error', { message: 'Forbidden: cannot subscribe to this branch room.' });
    });

    socket.on('leave:branch', (branchId: string) => {
      if (!branchId || typeof branchId !== 'string') return;
      if (socket.data.role === 'super_admin') {
        socket.leave(`branch:${branchId}`);
      }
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
