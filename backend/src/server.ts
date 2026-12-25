import http from 'http';
import app from './app';
import { env } from './config/env';
import { connectDB } from './config/db';
import { logger } from './config/logger';
import { initSocketServer } from './sockets/socketServer';

const startServer = async () => {
  try {
    await connectDB();
    const httpServer = http.createServer(app);
    initSocketServer(httpServer);

    httpServer.listen(env.port, () => {
      logger.info(`Enterprise Hospital Backend running on http://localhost:${env.port}`);
      logger.info(`Swagger API Docs available at http://localhost:${env.port}/api-docs`);
    });
  } catch (err: any) {
    logger.error(`Failed to start server: ${err.message}`);
    process.exit(1);
  }
};

startServer();
