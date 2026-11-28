import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { runMigrations } from "../../src/persistence/database.js";
import { createRepositories } from "../../src/persistence/repositories/index.js";

describe("initial database migration", () => {
  it("creates the foundational model using an isolated in-memory test database", () => {
    const database = new Database(":memory:");
    try {
      runMigrations(database);
      const tables = database
        .prepare(
          "SELECT name FROM sqlite_master WHERE type IN ('table', 'view')",
        )
        .all()
        .map((row) => (row as { name: string }).name);

      expect(tables).toContain("Activity");
      expect(tables).toContain("Submission");
      expect(tables).toContain("WriteBackJob");
      expect(tables).toContain("ReconnectState");
    } finally {
      database.close();
    }
  });

  it("round-trips nanosecond submission timestamps without losing precision", () => {
    const database = new Database(":memory:");
    try {
      runMigrations(database);
      const repositories = createRepositories(database);
      const activityId = "activity-1";
      const questionId = "question-1";
      const receivedAtNs = 9_007_199_254_740_999n;

      repositories.activity.create({
        id: activityId,
        name: "Test activity",
        stage: "Preparing",
        createdAt: "2026-11-29T00:00:00.000Z",
        startedAt: null,
        settledAt: null,
      });
      repositories.question.create({
        id: questionId,
        activityId,
        questionNumber: 1,
        prompt: null,
        order: 1,
        state: "Closed",
        stateChangedAt: null,
      });
      repositories.submission.create({
        id: "submission-1",
        activityId,
        questionNumber: 1,
        studentId: "S001",
        groupName: "G1",
        answerText: "answer",
        receivedAtNs,
        sequence: 1,
        judgedAtNs: receivedAtNs,
        acceptedState: "Submitted",
        invalidReason: null,
        provisionalWinner: false,
        confirmedWinner: false,
      });

      expect(
        repositories.submission.findByKey(activityId, "S001", 1)
          ?.receivedAtNs,
      ).toBe(receivedAtNs);
    } finally {
      database.close();
    }
  });
});
