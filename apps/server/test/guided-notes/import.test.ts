import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  scanWorkbook,
  type WorkbookSnapshot,
} from "../../src/guided-notes/workbook-scanner.js";
import {
  closeTestServer,
  createTestServer,
} from "../helpers.js";

const firstWorkbook: WorkbookSnapshot = {
  sheets: [
    {
      title: "First Worksheet",
      rows: [
        ["Course notes"],
        ["", "題號", "", "", "", "", "作答"],
        ["", "1", "", "", "", "", ""],
        ["", "2", "", "", "", "", ""],
        ["", "3", "", "", "", "", ""],
      ],
      merges: [
        { startRowIndex: 2, endRowIndex: 3, startColumnIndex: 6, endColumnIndex: 8 },
      ],
    },
  ],
};

const secondWorkbook: WorkbookSnapshot = {
  sheets: [
    {
      title: "Renamed Topic",
      rows: [
        [],
        [],
        ["", "", "", "題號", "", "", "", "作答"],
        ["", "", "", "1", "", "", "", "____"],
        ["", "", "", "2", "", "", "", ""],
        ["", "", "", "3", "", "", "", ""],
        ["", "", "", "4", "", "", "", ""],
      ],
      merges: [
        { startRowIndex: 3, endRowIndex: 4, startColumnIndex: 7, endColumnIndex: 9 },
      ],
    },
  ],
};

describe("Guided Notes workbook scanning", () => {
  it("finds header columns and merged answer locations without fixed coordinates", () => {
    const first = scanWorkbook(firstWorkbook);
    const second = scanWorkbook(secondWorkbook);

    expect(first.questions.map(({ questionNumber }) => questionNumber)).toEqual([
      1, 2, 3,
    ]);
    expect(first.questions[0].answerLocations[0]).toMatchObject({
      sheetName: "First Worksheet",
      row: 3,
      column: 7,
      isMerged: true,
    });

    expect(second.questions.map(({ questionNumber }) => questionNumber)).toEqual([
      1, 2, 3, 4,
    ]);
    expect(second.questions[0].answerLocations[0]).toMatchObject({
      sheetName: "Renamed Topic",
      row: 4,
      column: 8,
      isMerged: true,
      placeholderText: "____",
    });
  });

  describe("teacher Guided Notes import route", () => {
    const servers: ReturnType<typeof createTestServer>[] = [];

    afterEach(async () => {
      await Promise.all(servers.splice(0).map(closeTestServer));
    });

    it("imports variable question counts and asks before clearing the current activity", async () => {
      const readWorkbook = vi.fn(async (spreadsheetId: string) =>
        spreadsheetId === "fixture-one" ? firstWorkbook : secondWorkbook,
      );
      const server = createTestServer(readWorkbook);
      servers.push(server);

      const login = await request(server.app)
        .post("/api/auth/teacher/login")
        .send({ username: "teacher-test", password: "password-test" });
      const authorization = { Authorization: `Bearer ${login.body.token}` };

      const first = await request(server.app)
        .post("/api/guided-notes/import")
        .set(authorization)
        .send({ spreadsheetId: "fixture-one" });
      expect(first.status).toBe(201);
      expect(first.body.activity.stage).toBe("Preparing");
      expect(first.body.questions).toHaveLength(3);
      expect(
        server.database
          .prepare("SELECT spreadsheetId FROM GuidedNotes")
          .get(),
      ).toEqual({ spreadsheetId: "fixture-one" });
      expect(
        server.database
          .prepare(
            "SELECT row, column FROM AnswerLocation WHERE questionNumber = 1",
          )
          .get(),
      ).toEqual({ row: 3, column: 7 });

      server.database
        .prepare(
          "INSERT INTO Student (studentId, groupName, activityId) VALUES (?, ?, ?)",
        )
        .run("OLD-STUDENT", "G1", first.body.activity.id);

      const requiresConfirmation = await request(server.app)
        .post("/api/guided-notes/import")
        .set(authorization)
        .send({ spreadsheetId: "fixture-two" });
      expect(requiresConfirmation.status).toBe(409);
      expect(requiresConfirmation.body.code).toBe("CONFIRM_RESET_REQUIRED");
      expect(readWorkbook).toHaveBeenCalledTimes(1);
      expect(
        server.database.prepare("SELECT COUNT(*) AS count FROM Student").get(),
      ).toEqual({ count: 1 });

      const second = await request(server.app)
        .post("/api/guided-notes/import")
        .set(authorization)
        .send({ spreadsheetId: "fixture-two", confirmReset: true });
      expect(second.status).toBe(201);
      expect(second.body.questions).toHaveLength(4);
      expect(second.body.questions[0].questionNumber).toBe(1);
      expect(
        server.database.prepare("SELECT COUNT(*) AS count FROM Activity").get(),
      ).toEqual({ count: 1 });
      expect(
        server.database.prepare("SELECT COUNT(*) AS count FROM Student").get(),
      ).toEqual({ count: 0 });
      expect(readWorkbook).toHaveBeenCalledTimes(2);
    });
  });

  it("reports missing headers, duplicate or non-consecutive numbers, and question sets", () => {
    expect(() => scanWorkbook({ sheets: [{ title: "Empty", rows: [], merges: [] }] }))
      .toThrowError(/找不到同一列/);

    expect(() =>
      scanWorkbook({
        sheets: [
          {
            ...firstWorkbook.sheets[0],
            rows: [
              ["題號", "作答"],
              ["1", ""],
              ["1", ""],
            ],
          },
        ],
      }),
    ).toThrow(/題號重複/);

    expect(() =>
      scanWorkbook({
        sheets: [
          {
            ...firstWorkbook.sheets[0],
            rows: [
              ["題號", "作答"],
              ["1", ""],
              ["3", ""],
            ],
          },
        ],
      }),
    ).toThrow(/題號必須從 1 開始且連續/);

    expect(() =>
      scanWorkbook({
        sheets: [
          {
            ...firstWorkbook.sheets[0],
            rows: [
              ["題號", "作答"],
              ["1", ""],
              ["", "（1）"],
            ],
            merges: [
              {
                startRowIndex: 1,
                endRowIndex: 3,
                startColumnIndex: 0,
                endColumnIndex: 1,
              },
            ],
          },
        ],
      }),
    ).toThrow(/題組範本尚未支援/);
  });
});
