import { createServer } from "../src/server.js";
import type { WorkbookReader } from "../src/guided-notes/import-routes.js";
import type { ServerOptions } from "../src/server.js";

export function createTestServer(
  readWorkbook?: WorkbookReader,
  options: Omit<ServerOptions, "readWorkbook"> = {},
) {
  return createServer({
    environment: "test",
    databasePath: ":memory:",
    port: 0,
    stressTestPort: 3101,
    stressTestDatabasePath: "./test-data/stress-test.sqlite",
    teacherUsername: "teacher-test",
    teacherPassword: "password-test",
    googleServiceAccountKeyFile: "secrets/unused-test-key.json",
  }, {
    ...options,
    ...(readWorkbook ? { readWorkbook } : {}),
  });
}

export function seedActivity(
  database: ReturnType<typeof createTestServer>["database"],
  questionCount = 2,
) {
  const activityId = "activity-test";
  database
    .prepare(
      `INSERT INTO Activity (id, name, stage, createdAt, startedAt, settledAt)
       VALUES (?, ?, ?, ?, NULL, NULL)`,
    )
    .run(activityId, "Test Activity", "Preparing", "2026-11-29T00:00:00.000Z");
  for (let questionNumber = 1; questionNumber <= questionCount; questionNumber++) {
    database
      .prepare(
        `INSERT INTO Question
         (id, activityId, questionNumber, prompt, "order", state, stateChangedAt)
         VALUES (?, ?, ?, NULL, ?, 'Closed', NULL)`,
      )
      .run(`question-${questionNumber}`, activityId, questionNumber, questionNumber);
  }
  return activityId;
}

export async function closeTestServer(server: ReturnType<typeof createTestServer>) {
  server.rankingAggregator.stop();
  await new Promise<void>((resolve) => {
    server.socketServer.close(() => resolve());
  });
  if (server.database.open) {
    server.database.close();
  }
}

export async function listenOnEphemeralPort(
  server: ReturnType<typeof createTestServer>,
): Promise<string> {
  await new Promise<void>((resolve, reject) => {
    server.httpServer.once("error", reject);
    server.httpServer.listen(0, resolve);
  });
  const address = server.httpServer.address();
  if (!address || typeof address === "string") {
    throw new Error("Test HTTP server did not expose a TCP address");
  }
  return `http://127.0.0.1:${address.port}`;
}
