import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WriteBackValue } from "../../src/guided-notes/batch-update.js";
import type { WorkbookSnapshot } from "../../src/guided-notes/workbook-scanner.js";
import {
  closeTestServer,
  createTestServer,
} from "../helpers.js";

const workbook: WorkbookSnapshot = {
  sheets: [
    {
      title: "Original Notes",
      rows: [
        ["", "題號", "", "", "", "", "作答"],
        ["", "1", "", "", "", "", ""],
      ],
      merges: [],
    },
  ],
};

describe("Google Sheets write-back security", () => {
  const servers: ReturnType<typeof createTestServer>[] = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    await Promise.all(servers.splice(0).map(closeTestServer));
  });

  it("requires teacher authentication and ignores caller-provided worksheet coordinates", async () => {
    const writes: Array<{ spreadsheetId: string; values: WriteBackValue[] }> = [];
    const server = createTestServer(async () => workbook, {
      batchUpdate: async (spreadsheetId, values) => {
        writes.push({ spreadsheetId, values });
      },
    });
    servers.push(server);

    const unauthorized = await request(server.app)
      .post("/api/activities/write-back")
      .send();
    expect(unauthorized.status).toBe(401);

    const teacherResponse = await request(server.app)
      .post("/api/auth/teacher/login")
      .send({ username: "teacher-test", password: "password-test" });
    const teacher = { Authorization: `Bearer ${teacherResponse.body.token}` };
    await createWinnerAndSettle(server, teacher);

    const response = await request(server.app)
      .post("/api/activities/write-back")
      .set(teacher)
      .send({
        spreadsheetId: "attacker-sheet",
        sheetName: "Attacker Worksheet",
        row: 99,
        column: 99,
      });
    expect(response.status).toBe(202);
    await waitForJobStatus(server, response.body.id, "Completed");

    expect(writes).toEqual([
      {
        spreadsheetId: "original-sheet",
        values: [
          {
            sheetName: "Original Notes",
            row: 2,
            column: 7,
            isMerged: false,
            placeholderText: null,
            value: "safe answer",
          },
        ],
      },
    ]);
  });

  it("rejects write-back before the activity is settled", async () => {
    const server = createTestServer(async () => workbook, {
      batchUpdate: async () => {},
    });
    servers.push(server);
    const teacherResponse = await request(server.app)
      .post("/api/auth/teacher/login")
      .send({ username: "teacher-test", password: "password-test" });
    const teacher = { Authorization: `Bearer ${teacherResponse.body.token}` };
    const imported = await request(server.app)
      .post("/api/guided-notes/import")
      .set(teacher)
      .send({ spreadsheetId: "original-sheet" });
    expect(imported.status).toBe(201);
    await request(server.app).post("/api/activities/start").set(teacher).send();

    const response = await request(server.app)
      .post("/api/activities/write-back")
      .set(teacher)
      .send();

    expect(response.status).toBe(409);
    expect(response.body.code).toBe("ACTIVITY_NOT_SETTLED");
    expect(
      server.database.prepare("SELECT COUNT(*) AS count FROM WriteBackJob").get(),
    ).toEqual({ count: 0 });
  });

  it("does not persist or log credential-like provider error details", async () => {
    const secretSentinel = "private-key-material-must-not-leak";
    const write = vi.fn(async () => {
      throw new Error(`Google auth failed: ${secretSentinel}`);
    });
    const errorLog = vi.spyOn(console, "error");
    const server = createTestServer(async () => workbook, {
      batchUpdate: write,
      writeBackRetryDelay: async () => {},
    });
    servers.push(server);
    const teacherResponse = await request(server.app)
      .post("/api/auth/teacher/login")
      .send({ username: "teacher-test", password: "password-test" });
    const teacher = { Authorization: `Bearer ${teacherResponse.body.token}` };
    await createWinnerAndSettle(server, teacher);

    const response = await request(server.app)
      .post("/api/activities/write-back")
      .set(teacher)
      .send();
    expect(response.status).toBe(202);
    const failed = await waitForJobStatus(server, response.body.id, "Failed");

    expect(failed.attemptCount).toBe(3);
    expect(failed.lastError).not.toContain(secretSentinel);
    expect(
      errorLog.mock.calls.flat().map(String).join(" "),
    ).not.toContain(secretSentinel);
    expect(write).toHaveBeenCalledTimes(3);
  });
});

async function createWinnerAndSettle(
  server: ReturnType<typeof createTestServer>,
  teacher: { Authorization: string },
) {
  const imported = await request(server.app)
    .post("/api/guided-notes/import")
    .set(teacher)
    .send({ spreadsheetId: "original-sheet" });
  expect(imported.status).toBe(201);
  await request(server.app).post("/api/activities/start").set(teacher).send();
  await request(server.app)
    .put("/api/activities/questions/1/state")
    .set(teacher)
    .send({ state: "Open" });
  const student = await request(server.app)
    .post("/api/students/login")
    .send({ studentId: "student-security", groupName: "group-security" });
  const submission = await request(server.app)
    .post("/api/activities/questions/1/submissions")
    .set({ Authorization: `Bearer ${student.body.token}` })
    .send({ answerText: "safe answer" });
  expect(submission.status).toBe(200);
  const settled = await request(server.app)
    .post("/api/activities/settle")
    .set(teacher)
    .send();
  expect(settled.status).toBe(200);
}

async function waitForJobStatus(
  server: ReturnType<typeof createTestServer>,
  id: string,
  expectedStatus: string,
) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const job = server.database
      .prepare("SELECT * FROM WriteBackJob WHERE id = ?")
      .get(id) as
      | { status: string; attemptCount: number; lastError: string | null }
      | undefined;
    if (job?.status === expectedStatus) {
      return job;
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`Write-back job ${id} did not reach ${expectedStatus}`);
}
