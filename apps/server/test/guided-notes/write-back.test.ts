import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createGoogleSheetsBatchWriter,
  type WriteBackValue,
} from "../../src/guided-notes/batch-update.js";
import type { WorkbookSnapshot } from "../../src/guided-notes/workbook-scanner.js";
import {
  closeTestServer,
  createTestServer,
} from "../helpers.js";

const firstWorkbook: WorkbookSnapshot = {
  sheets: [
    {
      title: "Week One",
      rows: [
        ["Course notes"],
        ["", "題號", "", "", "", "", "作答"],
        ["", "1", "", "", "", "", ""],
      ],
      merges: [
        {
          startRowIndex: 2,
          endRowIndex: 3,
          startColumnIndex: 6,
          endColumnIndex: 8,
        },
      ],
    },
  ],
};

const secondWorkbook: WorkbookSnapshot = {
  sheets: [
    {
      title: "Renamed Worksheet",
      rows: [
        ["Introduction"],
        [],
        [],
        ["", "", "", "題號", "", "", "", "", "", "作答"],
        ["", "", "", "1", "", "", "", "", "", "（1）"],
      ],
      merges: [
        {
          startRowIndex: 4,
          endRowIndex: 5,
          startColumnIndex: 9,
          endColumnIndex: 11,
        },
      ],
    },
  ],
};

const relocatedFirstWorkbook: WorkbookSnapshot = {
  sheets: [
    {
      title: "Week One Relocated",
      rows: [
        [],
        [],
        [],
        ["", "", "", "題號", "", "", "", "", "", "作答"],
        ["", "", "", "1", "", "", "", "", "", ""],
      ],
      merges: [
        {
          startRowIndex: 4,
          endRowIndex: 5,
          startColumnIndex: 9,
          endColumnIndex: 11,
        },
      ],
    },
  ],
};

const relocatedSecondWorkbook: WorkbookSnapshot = {
  sheets: [
    {
      title: "Renamed Worksheet Relocated",
      rows: [
        [],
        [],
        [],
        [],
        [],
        ["", "", "題號", "", "", "", "", "", "作答"],
        ["", "", "1", "", "", "", "", "", "（1）"],
      ],
      merges: [
        {
          startRowIndex: 6,
          endRowIndex: 7,
          startColumnIndex: 8,
          endColumnIndex: 10,
        },
      ],
    },
  ],
};

describe("Google Sheets write-back", () => {
  const servers: ReturnType<typeof createTestServer>[] = [];

  afterEach(async () => {
    await Promise.all(servers.splice(0).map(closeTestServer));
  });

  it("rescans two differently located Guided Notes and writes to merged-cell anchors", async () => {
    const written: Array<{ spreadsheetId: string; values: WriteBackValue[] }> = [];
    const readCounts = new Map<string, number>();
    const readWorkbook = vi.fn(async (spreadsheetId: string) => {
      const readCount = (readCounts.get(spreadsheetId) ?? 0) + 1;
      readCounts.set(spreadsheetId, readCount);
      if (spreadsheetId === "guided-notes-one") {
        return readCount === 1 ? firstWorkbook : relocatedFirstWorkbook;
      }
      return readCount === 1 ? secondWorkbook : relocatedSecondWorkbook;
    });
    const batchUpdate = vi.fn(
      async (spreadsheetId: string, values: WriteBackValue[]) => {
        written.push({ spreadsheetId, values });
      },
    );
    const server = createTestServer(readWorkbook, { batchUpdate });
    servers.push(server);
    const teacher = await loginTeacher(server);

    await createWinnerAndSettle(server, teacher, "guided-notes-one", "STUDENT-A", "GROUP-A", "CPU");
    const firstJob = await startWriteBack(server, teacher);
    await waitForJobStatus(server, firstJob.id, "Completed");

    await createWinnerAndSettle(server, teacher, "guided-notes-two", "STUDENT-B", "GROUP-B", "Memory", true);
    const secondJob = await startWriteBack(server, teacher);
    await waitForJobStatus(server, secondJob.id, "Completed");

    expect(written).toEqual([
      {
        spreadsheetId: "guided-notes-one",
        values: [
          {
            sheetName: "Week One Relocated",
            row: 5,
            column: 10,
            isMerged: true,
            placeholderText: null,
            value: "CPU",
          },
        ],
      },
      {
        spreadsheetId: "guided-notes-two",
        values: [
          {
            sheetName: "Renamed Worksheet Relocated",
            row: 7,
            column: 9,
            isMerged: true,
            placeholderText: "（1）",
            value: "（1）Memory",
          },
        ],
      },
    ]);
    expect(readWorkbook).toHaveBeenCalledWith("guided-notes-one");
    expect(readWorkbook).toHaveBeenCalledWith("guided-notes-two");
    expect(readWorkbook).toHaveBeenCalledTimes(4);
    expect(batchUpdate).toHaveBeenCalledTimes(2);
  });

  it("uses one spreadsheets.values.batchUpdate request with RAW values", async () => {
    const batchUpdate = vi.fn(async (_request: unknown) => ({}));
    const client = {
      spreadsheets: { values: { batchUpdate } },
    };
    const writer = createGoogleSheetsBatchWriter(client);

    await writer("source-sheet", [
      {
        sheetName: "Week's Notes",
        row: 12,
        column: 28,
        isMerged: true,
        placeholderText: null,
        value: "=not a formula",
      },
    ]);

    expect(batchUpdate).toHaveBeenCalledOnce();
    expect(batchUpdate).toHaveBeenCalledWith({
      spreadsheetId: "source-sheet",
      requestBody: {
        valueInputOption: "RAW",
        data: [
          {
            range: "'Week''s Notes'!AB12",
            majorDimension: "ROWS",
            values: [["=not a formula"]],
          },
        ],
      },
    });
  });

  it("retries with increasing delays and records total attempts", async () => {
    const delays: number[] = [];
    let attempts = 0;
    const readWorkbook = vi.fn(async () => firstWorkbook);
    const batchUpdate = vi.fn(async () => {
      attempts += 1;
      if (attempts < 3) {
        throw new Error("temporary Sheets failure");
      }
    });
    const server = createTestServer(readWorkbook, {
      batchUpdate,
      writeBackRetryDelay: async (delayMs) => {
        delays.push(delayMs);
      },
    });
    servers.push(server);
    const teacher = await loginTeacher(server);

    await createWinnerAndSettle(server, teacher, "retry-sheet", "STUDENT-C", "GROUP-C", "Answer");
    const job = await startWriteBack(server, teacher);
    const completed = await waitForJobStatus(server, job.id, "Completed");

    expect(completed.attemptCount).toBe(3);
    expect(delays).toEqual([250, 500]);
    expect(batchUpdate).toHaveBeenCalledTimes(3);
  });

  it("does not duplicate a preserved placeholder when a timed-out write is retried", async () => {
    let workbookForRead = secondWorkbook;
    const alreadyWritten: WorkbookSnapshot = {
      sheets: [
        {
          ...relocatedSecondWorkbook.sheets[0],
          rows: relocatedSecondWorkbook.sheets[0].rows.map((row) =>
            row.map((value) =>
              value === "（1）" ? "（1）Answer" : value,
            ),
          ),
        },
      ],
    };
    const valuesPerAttempt: WriteBackValue[][] = [];
    let attempts = 0;
    const server = createTestServer(
      async () => workbookForRead,
      {
        batchUpdate: async (_spreadsheetId, values) => {
          attempts += 1;
          valuesPerAttempt.push(values);
          if (attempts === 1) {
            workbookForRead = alreadyWritten;
            throw new Error("write response timed out");
          }
        },
        writeBackRetryDelay: async () => {},
      },
    );
    servers.push(server);
    const teacher = await loginTeacher(server);

    await createWinnerAndSettle(
      server,
      teacher,
      "placeholder-sheet",
      "STUDENT-D",
      "GROUP-D",
      "Answer",
    );
    const job = await startWriteBack(server, teacher);
    const completed = await waitForJobStatus(server, job.id, "Completed");

    expect(completed.attemptCount).toBe(2);
    expect(valuesPerAttempt).toHaveLength(2);
    expect(valuesPerAttempt[0][0].value).toBe("（1）Answer");
    expect(valuesPerAttempt[1][0]).toMatchObject({
      sheetName: "Renamed Worksheet Relocated",
      row: 7,
      column: 9,
      value: "（1）Answer",
    });
  });
});

async function loginTeacher(server: ReturnType<typeof createTestServer>) {
  const response = await request(server.app)
    .post("/api/auth/teacher/login")
    .send({ username: "teacher-test", password: "password-test" });
  return { Authorization: `Bearer ${response.body.token}` };
}

async function createWinnerAndSettle(
  server: ReturnType<typeof createTestServer>,
  teacher: { Authorization: string },
  spreadsheetId: string,
  studentId: string,
  groupName: string,
  answerText: string,
  confirmReset = false,
) {
  const imported = await request(server.app)
    .post("/api/guided-notes/import")
    .set(teacher)
    .send({ spreadsheetId, confirmReset });
  expect(imported.status).toBe(201);

  const started = await request(server.app)
    .post("/api/activities/start")
    .set(teacher)
    .send();
  expect(started.status).toBe(200);
  const opened = await request(server.app)
    .put("/api/activities/questions/1/state")
    .set(teacher)
    .send({ state: "Open" });
  expect(opened.status).toBe(200);

  const student = await request(server.app)
    .post("/api/students/login")
    .send({ studentId, groupName });
  const submitted = await request(server.app)
    .post("/api/activities/questions/1/submissions")
    .set({ Authorization: `Bearer ${student.body.token}` })
    .send({ answerText });
  expect(submitted.status).toBe(200);

  const settled = await request(server.app)
    .post("/api/activities/settle")
    .set(teacher)
    .send();
  expect(settled.status).toBe(200);
}

async function startWriteBack(
  server: ReturnType<typeof createTestServer>,
  teacher: { Authorization: string },
): Promise<{ id: string }> {
  const response = await request(server.app)
    .post("/api/activities/write-back")
    .set(teacher)
    .send();
  expect(response.status).toBe(202);
  return response.body as { id: string };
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
