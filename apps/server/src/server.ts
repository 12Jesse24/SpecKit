import { createServer as createHttpServer } from "node:http";
import { pathToFileURL } from "node:url";
import { Server as SocketServer } from "socket.io";
import { createApp } from "./app.js";
import { TeacherAuthService } from "./auth/teacher-auth.js";
import { loadConfig, type AppConfig } from "./config.js";
import { createGoogleSheetsClient } from "./guided-notes/google-sheets-client.js";
import type { WorkbookReader } from "./guided-notes/import-routes.js";
import { readWorkbook } from "./guided-notes/workbook-reader.js";
import { openDatabase, runMigrations } from "./persistence/database.js";
import {
  createActivityEventBus,
  installActivityEventBroadcasts,
} from "./realtime/activity-events.js";
import { StudentService } from "./students/student-service.js";
import { createRepositories } from "./persistence/repositories/index.js";
import { createSubmissionStatusEventBus } from "./realtime/submission-events.js";
import { installSubmissionPrivacyFilter } from "./realtime/privacy-filter.js";
import {
  collectTeacherRankingRows,
  RankingAggregator,
} from "./realtime/ranking-aggregator.js";
import { publishTeacherRanking } from "./realtime/ranking-events.js";
import {
  createSettlementEventBus,
  installSettlementEvents,
} from "./realtime/settlement-events.js";
import { SettlementService } from "./activity/settlement-service.js";
import { ReceiptClock } from "./submissions/receipt.js";
import { RankingService } from "./submissions/ranking-service.js";
import { SubmissionQueue } from "./submissions/submission-queue.js";
import { SubmissionWorker } from "./submissions/submission-worker.js";
import { SubmissionReceiveService } from "./submissions/receive-service.js";
import { installSubmissionSocketHandler } from "./submissions/submit-socket.js";

export interface ServerOptions {
  readWorkbook?: WorkbookReader;
}

export function createServer(config: AppConfig, options: ServerOptions = {}) {
  const database = openDatabase(config.databasePath);
  runMigrations(database);

  const teacherAuth = new TeacherAuthService(
    config.teacherUsername,
    config.teacherPassword,
  );
  const students = new StudentService(database);
  const activityEvents = createActivityEventBus();
  const repositories = createRepositories(database);
  const submissionStatusEvents = createSubmissionStatusEventBus();
  const submissionRanking = new RankingService(repositories.submission);
  const submissionWorker = new SubmissionWorker(
    repositories.submission,
    repositories.queue,
    submissionRanking,
    submissionStatusEvents,
  );
  const submissionQueue = new SubmissionQueue((submission) =>
    submissionWorker.process(submission),
  );
  const submissionReceive = new SubmissionReceiveService(
    database,
    repositories,
    new ReceiptClock(repositories.submission.getLastSequence()),
    submissionQueue,
  );
  const settlementEvents = createSettlementEventBus();
  const settlement = new SettlementService(
    database,
    repositories,
    submissionReceive,
    submissionQueue,
    submissionRanking,
    activityEvents,
    settlementEvents,
  );
  repositories.queue.resetProcessing();
  const pendingSubmissions = repositories.queue.listPending().map((entry) => {
    const submission = repositories.submission.findById(entry.submissionId);
    if (!submission) {
      throw new Error(
        `Pending submission queue entry ${entry.sequence} has no submission`,
      );
    }
    return submission;
  });
  const sheetsClient = () => createGoogleSheetsClient(config);
  const workbookReader =
    options.readWorkbook ??
    ((spreadsheetId: string) => readWorkbook(sheetsClient(), spreadsheetId));
  const app = createApp({
    config,
    database,
    teacherAuth,
    students,
    activityEvents,
    submissionReceive,
    submissionQueue,
    submissionRanking,
    settlement,
    readWorkbook: workbookReader,
  });
  const httpServer = createHttpServer(app);
  const socketServer = new SocketServer(httpServer, {
    cors: { origin: ["http://localhost:5173"] },
  });
  socketServer.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    const teacher = teacherAuth.resolveToken(token);
    const student = students.sessions.resolveToken(token);
    if (!teacher && !student) {
      next(new Error("Authentication required"));
      return;
    }
    socket.data.principal = teacher ?? student;
    next();
  });
  installActivityEventBroadcasts(socketServer, activityEvents);
  installSettlementEvents(
    socketServer,
    teacherAuth,
    students.sessions,
    settlementEvents,
    () => settlement.getCurrentSnapshot(),
  );
  installSubmissionPrivacyFilter(
    socketServer,
    students.sessions,
    submissionStatusEvents,
  );
  installSubmissionSocketHandler(
    socketServer,
    students.sessions,
    submissionReceive,
  );
  const rankingAggregator = new RankingAggregator(
    () => collectTeacherRankingRows(repositories),
    (rows) => publishTeacherRanking(socketServer, teacherAuth, rows),
  );
  rankingAggregator.start();
  submissionQueue.restore(pendingSubmissions);

  return {
    app,
    httpServer,
    socketServer,
    database,
    teacherAuth,
    students,
    activityEvents,
    submissionReceive,
    submissionQueue,
    submissionRanking,
    rankingAggregator,
    settlement,
  };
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
