import { randomUUID } from "node:crypto";
import type { Activity, Question } from "@classroom/shared";
import { HttpError } from "../http-error.js";
import type { SqliteDatabase } from "../persistence/database.js";
import type { ScannedWorkbook } from "../guided-notes/workbook-scanner.js";

export interface CurrentActivityView {
  activity: Activity;
  questions: Question[];
}

export class CurrentActivityService {
  constructor(private readonly database: SqliteDatabase) {}

  getCurrent(): CurrentActivityView | null {
    const activity = this.database
      .prepare("SELECT * FROM Activity ORDER BY createdAt DESC LIMIT 1")
      .get() as Activity | undefined;
    if (!activity) {
      return null;
    }

    const questions = this.database
      .prepare(
        'SELECT * FROM Question WHERE activityId = ? ORDER BY "order"',
      )
      .all(activity.id) as Question[];
    return { activity, questions };
  }

  replaceWithWorkbook(
    spreadsheetId: string,
    scanned: ScannedWorkbook,
    confirmReset: boolean,
  ): CurrentActivityView {
    const now = new Date().toISOString();
    const activityId = randomUUID();
    const guidedNotesId = randomUUID();

    const replace = this.database.transaction(() => {
      const current = this.database
        .prepare("SELECT id FROM Activity LIMIT 1")
        .get();
      if (current && !confirmReset) {
        throw new HttpError(
          409,
          "CONFIRM_RESET_REQUIRED",
          "A current activity exists; confirm before clearing its records",
        );
      }

      this.database.prepare("DELETE FROM Activity").run();
      this.database
        .prepare(
          `INSERT INTO Activity
           (id, name, stage, createdAt, startedAt, settledAt)
           VALUES (?, ?, 'Preparing', ?, NULL, NULL)`,
        )
        .run(activityId, "Guided Notes Activity", now);
      this.database
        .prepare(
          "INSERT INTO GuidedNotes (id, activityId, spreadsheetId) VALUES (?, ?, ?)",
        )
        .run(guidedNotesId, activityId, spreadsheetId);

      const insertQuestion = this.database.prepare(
        `INSERT INTO Question
         (id, activityId, questionNumber, prompt, "order", state, stateChangedAt)
         VALUES (?, ?, ?, ?, ?, 'Closed', NULL)`,
      );
      const insertAnswerLocation = this.database.prepare(
        `INSERT INTO AnswerLocation
         (id, questionId, questionNumber, subIndex, sheetName, row, column, isMerged, placeholderText)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );

      for (const question of scanned.questions) {
        const questionId = randomUUID();
        insertQuestion.run(
          questionId,
          activityId,
          question.questionNumber,
          question.prompt,
          question.order,
        );
        for (const location of question.answerLocations) {
          insertAnswerLocation.run(
            randomUUID(),
            questionId,
            location.questionNumber,
            location.subIndex,
            location.sheetName,
            location.row,
            location.column,
            Number(location.isMerged),
            location.placeholderText,
          );
        }
      }
    });
    replace();

    const current = this.getCurrent();
    if (!current) {
      throw new Error("Imported activity was not persisted");
    }
    return current;
  }
}
