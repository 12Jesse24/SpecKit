import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, lstatSync, mkdirSync } from "node:fs";
import { Agent, request as httpRequest } from "node:http";
import path from "node:path";
import { performance } from "node:perf_hooks";
import Database from "better-sqlite3";
import {
  projectRoot,
  resolveStressTestConfig,
  STRESS_TEST_DB_PATH,
} from "./config.js";
import {
  generateLoad,
  VIRTUAL_STUDENT_COUNT,
} from "./generate-load.js";
import { verifyStressResults } from "./verify.js";

const config = resolveStressTestConfig(process.env, projectRoot);
const databaseDirectory = path.dirname(config.databasePath);

function assertSafeTestDatabaseTarget() {
  const relative = path.relative(projectRoot, config.databasePath);
  const expectedRelative = path.relative(
    projectRoot,
    path.resolve(projectRoot, STRESS_TEST_DB_PATH),
  );
  assert.ok(
    relative === expectedRelative &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative),
    "Stress test database must remain under the dedicated test-data path",
  );

  if (existsSync(databaseDirectory) && lstatSync(databaseDirectory).isSymbolicLink()) {
    throw new Error("Stress test refuses a symlinked test-data directory");
  }
  if (!existsSync(databaseDirectory)) {
    mkdirSync(databaseDirectory, { recursive: true });
  }

  for (const file of [
    config.databasePath,
    `${config.databasePath}-wal`,
    `${config.databasePath}-shm`,
  ]) {
    if (!existsSync(file)) {
      continue;
    }
    const metadata = lstatSync(file);
    if (metadata.isSymbolicLink() || !metadata.isFile()) {
      throw new Error("Stress test database files must be regular files");
    }
  }
}

function clearPreviousStressActivity() {
  if (!existsSync(config.databasePath)) {
    return;
  }
  const database = new Database(config.databasePath);
  try {
    database.pragma("foreign_keys = ON");
    const activityTable = database
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'Activity'",
      )
      .get();
    if (activityTable) {
      database.prepare("DELETE FROM Activity").run();
    }
  } finally {
    database.close();
  }
}

function startServer() {
  const childEnvironment = {
    ...process.env,
    APP_ENV: "stress-test",
    DATABASE_PATH: STRESS_TEST_DB_PATH,
    STRESS_TEST_PORT: String(config.port),
    STRESS_TEST_DB_PATH,
    TEACHER_USERNAME: "stress-test-teacher",
    TEACHER_PASSWORD: "stress-test-only-password",
    GOOGLE_SERVICE_ACCOUNT_KEY_FILE: "./secrets/stress-test-unused.json",
  };
  const child = spawn(
    process.execPath,
    ["--import", "tsx", "apps/server/src/server.ts"],
    {
      cwd: projectRoot,
      env: childEnvironment,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  child.stderr.on("data", () => {});

  const ready = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error("Stress-test server did not start before timeout"));
    }, 20000);
    const finish = (error) => {
      clearTimeout(timeout);
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    };
    child.stdout.on("data", (chunk) => {
      if (chunk.toString().includes(`Server listening on port ${config.port}`)) {
        finish();
      }
    });
    child.once("error", () => {
      finish(new Error("Could not start the isolated stress-test server"));
    });
    child.once("exit", (code) => {
      finish(
        new Error(`Stress-test server exited before readiness (code ${code})`),
      );
    });
  });

  return { child, ready };
}

async function waitForHealth() {
  const url = `http://127.0.0.1:${config.port}/health`;
  let lastError;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return;
      }
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(
    "Isolated stress-test server health check failed",
    lastError ? { cause: lastError } : undefined,
  );
}

function seedStressActivity(database) {
  const activityId = "stress-test-activity";
  const now = new Date().toISOString();
  const seed = database.transaction(() => {
    database
      .prepare(
        `INSERT INTO Activity
         (id, name, stage, createdAt, startedAt, settledAt)
         VALUES (?, ?, 'Running', ?, ?, NULL)`,
      )
      .run(activityId, "Stress Test Activity", now, now);
    database
      .prepare(
        `INSERT INTO Question
         (id, activityId, questionNumber, prompt, "order", state, stateChangedAt)
         VALUES (?, ?, 1, NULL, 1, 'Open', ?)`,
      )
      .run("stress-test-question-1", activityId, now);
  });
  seed();
  return activityId;
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, options);
  let payload;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    throw new Error(`Stress-test request failed with HTTP ${response.status}`);
  }
  return payload;
}

async function loginStudents(students, baseUrl) {
  return Promise.all(
    students.map(async (student) => {
      const result = await requestJson(`${baseUrl}/api/students/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          studentId: student.studentId,
          groupName: student.groupName,
        }),
      });
      assert.equal(typeof result?.token, "string", "student login token");
      return { ...student, token: result.token };
    }),
  );
}

async function submitBurst(students, baseUrl) {
  const startedAt = performance.now();
  const parsedUrl = new URL(
    "/api/activities/questions/1/submissions",
    baseUrl,
  );
  const agent = new Agent({ keepAlive: true, maxSockets: VIRTUAL_STUDENT_COUNT });
  try {
    const pending = students.map((student) => {
      let markSent;
      let failSent;
      let resolveResponse;
      let rejectResponse;
      const sent = new Promise((resolve, reject) => {
        markSent = resolve;
        failSent = reject;
      });
      const responseBody = new Promise((resolve, reject) => {
        resolveResponse = resolve;
        rejectResponse = reject;
      });
      responseBody.catch(() => {});

      const request = httpRequest(
        {
          hostname: parsedUrl.hostname,
          port: Number(parsedUrl.port),
          path: parsedUrl.pathname,
          method: "POST",
          agent,
          headers: {
            authorization: `Bearer ${student.token}`,
            "content-type": "application/json",
          },
        },
        (response) => {
          const chunks = [];
          response.on("data", (chunk) => chunks.push(chunk));
          response.on("end", () => {
            if (
              response.statusCode === undefined ||
              response.statusCode < 200 ||
              response.statusCode >= 300
            ) {
              rejectResponse(
                new Error(
                  `Stress-test submission failed with HTTP ${response.statusCode ?? "unknown"}`,
                ),
              );
              return;
            }
            try {
              resolveResponse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
            } catch {
              rejectResponse(new Error("Stress-test submission returned invalid JSON"));
            }
          });
        },
      );
      request.once("finish", markSent);
      request.once("error", (error) => {
        failSent(error);
        rejectResponse(error);
      });
      request.end(JSON.stringify({ answerText: student.answerText }));
      return { sent, response: responseBody };
    });

    await Promise.all(pending.map(({ sent }) => sent));
    const elapsedMs = performance.now() - startedAt;
    assert.ok(
      elapsedMs < 3000,
      `All virtual student request bodies must be sent within 3 seconds (took ${Math.round(elapsedMs)} ms)`,
    );
    const responses = await Promise.all(
      pending.map(({ response }) => response),
    );
    assert.equal(responses.length, VIRTUAL_STUDENT_COUNT);
    assert.ok(
      responses.every(({ message }) => message === "已送出"),
      "every open-question receipt must return 已送出",
    );
    return elapsedMs;
  } finally {
    agent.destroy();
  }
}

async function waitForQueueCompletion(database, activityId) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const result = database
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM Submission WHERE activityId = ?) AS submissions,
           (SELECT COUNT(*) FROM SubmissionQueue
             WHERE submissionId IN (
               SELECT id FROM Submission WHERE activityId = ?
             ) AND status = 'Done') AS completed`,
      )
      .get(activityId, activityId);
    if (
      result.submissions === VIRTUAL_STUDENT_COUNT &&
      result.completed === VIRTUAL_STUDENT_COUNT
    ) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error("Stress-test submission queue did not drain before timeout");
}

async function stopChild(child) {
  if (child.exitCode !== null || child.killed) {
    return;
  }
  const exited = new Promise((resolve) => child.once("exit", resolve));
  child.kill();
  await exited;
}

async function main() {
  console.log("Checking isolated stress-test target...");
  assertSafeTestDatabaseTarget();
  clearPreviousStressActivity();

  let database;
  let child;
  try {
    const server = startServer();
    child = server.child;
    console.log("Starting isolated stress-test server...");
    await server.ready;
    await waitForHealth();
    console.log("Stress-test server is ready.");

    database = new Database(config.databasePath);
    database.pragma("foreign_keys = ON");
    const activityId = seedStressActivity(database);
    const generatedStudents = generateLoad();
    assert.equal(generatedStudents.length, VIRTUAL_STUDENT_COUNT);
    console.log("Created isolated activity and generated virtual students.");
    const students = await loginStudents(
      generatedStudents,
      `http://127.0.0.1:${config.port}`,
    );
    console.log("Virtual students logged in; starting submission burst.");
    const elapsedMs = await submitBurst(
      students,
      `http://127.0.0.1:${config.port}`,
    );
    console.log(`Submission burst completed in ${Math.round(elapsedMs)} ms.`);
    await waitForQueueCompletion(database, activityId);
    const result = verifyStressResults(
      database,
      activityId,
      VIRTUAL_STUDENT_COUNT,
    );

    console.log(
      `Stress test passed: ${result.students} 虛擬學生, ` +
        `${result.submissions} submissions, ` +
        `${Math.round(elapsedMs)} ms, winner sequence ${result.winnerSequence}.`,
    );
  } finally {
    if (database?.open) {
      database.close();
    }
    if (child) {
      await stopChild(child);
    }
  }
}

main().catch((error) => {
  console.error(
    error instanceof Error ? error.message : "Stress test failed unexpectedly",
  );
  process.exitCode = 1;
});
