import type { Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { verifyToken } from './middleware/auth';

let io: Server | null = null;

export function initRealtime(httpServer: HttpServer, corsOrigin: string): Server {
  io = new Server(httpServer, { cors: { origin: corsOrigin } });

  // Only signed-in students can listen.
  io.use((socket, next) => {
    try {
      socket.data.user = verifyToken(String(socket.handshake.auth?.token ?? ''));
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    io!.emit('presence', io!.engine.clientsCount);
    socket.on('disconnect', () => io!.emit('presence', io!.engine.clientsCount));
  });
  return io;
}

/** Push an event to every connected client. A no-op when sockets are not running (tests, scripts). */
export const broadcast = (event: string, payload?: unknown): void => {
  io?.emit(event, payload);
};
