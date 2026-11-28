import { createServer as createHttpServer } from "node:http";
import { pathToFileURL } from "node:url";
import { Server as SocketServer } from "socket.io";
import { createApp } from "./app.js";
import { loadConfig, type AppConfig } from "./config.js";
import { openDatabase, runMigrations } from "./persistence/database.js";

export function createServer(config: AppConfig) {
  const database = openDatabase(config.databasePath);
  runMigrations(database);

  const app = createApp();
  const httpServer = createHttpServer(app);
  const socketServer = new SocketServer(httpServer, {
    cors: { origin: false },
  });

  return { app, httpServer, socketServer, database };
}

export function startServer(config: AppConfig) {
  const server = createServer(config);
  server.httpServer.listen(config.port, () => {
    console.log(`Server listening on port ${config.port}`);
  });
  return server;
}

const entryPath = process.argv[1];
if (entryPath && import.meta.url === pathToFileURL(entryPath).href) {
  try {
    startServer(loadConfig());
  } catch (error) {
    console.error(
      "Server startup rejected:",
      error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
  }
}
