import type {
  Activity,
  ActivityStage,
  AnswerLocation,
  Question,
  QuestionState,
  Student,
  Submission,
  SubmissionQueueEntry,
  WriteBackJob,
} from "@classroom/shared";
import type { SqliteDatabase } from "../database.js";

export function createRepositories(database: SqliteDatabase) {
  const toSubmission = (
    row: Record<string, unknown> | undefined,
  ): Submission | undefined => {
    if (!row) {
      return undefined;
    }
    return {
      ...row,
      receivedAtNs: BigInt(String(row.receivedAtNs)),
      judgedAtNs: BigInt(String(row.judgedAtNs)),
      provisionalWinner: Boolean(row.provisionalWinner),
      confirmedWinner: Boolean(row.confirmedWinner),
    } as Submission;
  };

  const activity = {
    findCurrent(): Activity | undefined {
      return database
        .prepare("SELECT * FROM Activity ORDER BY createdAt DESC LIMIT 1")
        .get() as Activity | undefined;
    },
    create(value: Activity): void {
      database
        .prepare(
          `INSERT INTO Activity (id, name, stage, createdAt, startedAt, settledAt)
           VALUES (@id, @name, @stage, @createdAt, @startedAt, @settledAt)`,
        )
        .run(value);
    },
    setStage(id: string, stage: ActivityStage): void {
      database.prepare("UPDATE Activity SET stage = ? WHERE id = ?").run(stage, id);
    },
  };

  const question = {
    listForActivity(activityId: string): Question[] {
      return database
        .prepare(
          'SELECT * FROM Question WHERE activityId = ? ORDER BY "order"',
        )
        .all(activityId) as Question[];
    },
    create(value: Question): void {
      database
        .prepare(
          `INSERT INTO Question
           (id, activityId, questionNumber, prompt, "order", state, stateChangedAt)
           VALUES (@id, @activityId, @questionNumber, @prompt, @order, @state, @stateChangedAt)`,
        )
        .run(value);
    },
    setState(
      activityId: string,
      questionNumber: number,
      state: QuestionState,
      stateChangedAt: string,
    ): void {
      database
        .prepare(
          `UPDATE Question SET state = ?, stateChangedAt = ?
           WHERE activityId = ? AND questionNumber = ?`,
        )
        .run(state, stateChangedAt, activityId, questionNumber);
    },
  };

  const student = {
    findByStudentId(activityId: string, studentId: string): Student | undefined {
      return database
        .prepare(
          "SELECT studentId, groupName, activityId FROM Student WHERE activityId = ? AND studentId = ?",
        )
        .get(activityId, studentId) as Student | undefined;
    },
    create(value: Student): void {
      database
        .prepare(
          "INSERT INTO Student (studentId, groupName, activityId) VALUES (@studentId, @groupName, @activityId)",
        )
        .run(value);
    },
  };

  const answerLocation = {
    listForQuestion(questionId: string): AnswerLocation[] {
      return database
        .prepare(
          `SELECT questionNumber, subIndex, sheetName, row, column, isMerged, placeholderText
           FROM AnswerLocation WHERE questionId = ? ORDER BY subIndex`,
        )
        .all(questionId)
        .map((row) => {
          const value = row as Omit<AnswerLocation, "isMerged"> & {
            isMerged: number;
          };
          return { ...value, isMerged: Boolean(value.isMerged) };
        });
    },
  };

  const submission = {
    findById(id: string): Submission | undefined {
      return toSubmission(
        database
          .prepare("SELECT * FROM Submission WHERE id = ?")
          .get(id) as Record<string, unknown> | undefined,
      );
    },
    findByKey(
      activityId: string,
      studentId: string,
      questionNumber: number,
    ): Submission | undefined {
      return toSubmission(database
        .prepare(
          `SELECT * FROM Submission
           WHERE activityId = ? AND studentId = ? AND questionNumber = ?`,
        )
        .get(activityId, studentId, questionNumber) as
        | Record<string, unknown>
        | undefined);
    },
    listForQuestion(activityId: string, questionNumber: number): Submission[] {
      return database
        .prepare(
          "SELECT * FROM Submission WHERE activityId = ? AND questionNumber = ? ORDER BY CAST(judgedAtNs AS INTEGER), sequence",
        )
        .all(activityId, questionNumber)
        .map((row) => toSubmission(row as Record<string, unknown>)!);
    },
    listConfirmedWinners(
      activityId: string,
    ): Array<Pick<Submission, "questionNumber" | "answerText">> {
      return database
        .prepare(
          `SELECT questionNumber, answerText FROM Submission
           WHERE activityId = ? AND confirmedWinner = 1 AND acceptedState = 'Submitted'
           ORDER BY questionNumber`,
        )
        .all(activityId) as Array<
        Pick<Submission, "questionNumber" | "answerText">
      >;
    },
    getLastSequence(): number {
      const row = database
        .prepare("SELECT COALESCE(MAX(sequence), 0) AS sequence FROM Submission")
        .get() as { sequence: number };
      return row.sequence;
    },
    create(value: Submission): void {
      database
        .prepare(
          `INSERT INTO Submission
           (id, activityId, questionNumber, studentId, groupName, answerText,
            receivedAtNs, sequence, judgedAtNs, acceptedState, invalidReason,
            provisionalWinner, confirmedWinner)
           VALUES
           (@id, @activityId, @questionNumber, @studentId, @groupName, @answerText,
            @receivedAtNs, @sequence, @judgedAtNs, @acceptedState, @invalidReason,
            @provisionalWinner, @confirmedWinner)`,
        )
        .run({
          ...value,
          receivedAtNs: value.receivedAtNs.toString(),
          judgedAtNs: value.judgedAtNs.toString(),
          provisionalWinner: Number(value.provisionalWinner),
          confirmedWinner: Number(value.confirmedWinner),
        });
    },
    updateJudgment(
      id: string,
      acceptedState: Submission["acceptedState"],
      invalidReason: string | null,
      judgedAtNs: bigint,
    ): void {
      database
        .prepare(
          `UPDATE Submission
           SET acceptedState = ?, invalidReason = ?, judgedAtNs = ?
           WHERE id = ?`,
        )
        .run(acceptedState, invalidReason, judgedAtNs.toString(), id);
    },
    setWinnerFlags(
      activityId: string,
      questionNumber: number,
      winnerId: string | null,
      confirmed: boolean,
    ): void {
      const update = database.transaction(() => {
        database
          .prepare(
            `UPDATE Submission
             SET provisionalWinner = 0, confirmedWinner = 0
             WHERE activityId = ? AND questionNumber = ?`,
          )
          .run(activityId, questionNumber);
        if (winnerId) {
          database
            .prepare(
              `UPDATE Submission
               SET provisionalWinner = 1, confirmedWinner = ?
               WHERE id = ? AND activityId = ? AND questionNumber = ?
                 AND acceptedState = 'Submitted'`,
            )
            .run(Number(confirmed), winnerId, activityId, questionNumber);
        }
      });
      update();
    },
  };

  const queue = {
    listPending(): SubmissionQueueEntry[] {
      return database
        .prepare(
          "SELECT * FROM SubmissionQueue WHERE status = 'Pending' ORDER BY sequence",
        )
        .all() as SubmissionQueueEntry[];
    },
    enqueue(value: SubmissionQueueEntry): void {
      database
        .prepare(
          "INSERT INTO SubmissionQueue (sequence, submissionId, status, acceptedAt) VALUES (@sequence, @submissionId, @status, @acceptedAt)",
        )
        .run(value);
    },
    setStatus(sequence: number, status: SubmissionQueueEntry["status"]): void {
      database
        .prepare("UPDATE SubmissionQueue SET status = ? WHERE sequence = ?")
        .run(status, sequence);
    },
    resetProcessing(): void {
      database
        .prepare(
          "UPDATE SubmissionQueue SET status = 'Pending' WHERE status = 'Processing'",
        )
        .run();
    },
  };

  const settlement = {
    markActivitySettled(activityId: string, settledAt: string): void {
      database
        .prepare(
          "UPDATE Activity SET stage = 'Settled', settledAt = ? WHERE id = ?",
        )
        .run(settledAt, activityId);
    },
  };

  const guidedNotes = {
    findSpreadsheetId(activityId: string): string | undefined {
      const row = database
        .prepare("SELECT spreadsheetId FROM GuidedNotes WHERE activityId = ?")
        .get(activityId) as { spreadsheetId: string } | undefined;
      return row?.spreadsheetId;
    },
  };

  const writeBack = {
    findById(id: string): WriteBackJob | undefined {
      return database
        .prepare("SELECT * FROM WriteBackJob WHERE id = ?")
        .get(id) as WriteBackJob | undefined;
    },
    create(value: WriteBackJob): void {
      database
        .prepare(
          `INSERT INTO WriteBackJob
           (id, activityId, status, startedAt, completedAt, lastError, attemptCount, nextAttemptAt)
           VALUES (@id, @activityId, @status, @startedAt, @completedAt, @lastError, @attemptCount, @nextAttemptAt)`,
        )
        .run(value);
    },
    update(value: WriteBackJob): void {
      database
        .prepare(
          `UPDATE WriteBackJob
           SET status = @status, startedAt = @startedAt, completedAt = @completedAt,
               lastError = @lastError, attemptCount = @attemptCount,
               nextAttemptAt = @nextAttemptAt
           WHERE id = @id`,
        )
        .run(value);
    },
    listQueued(): WriteBackJob[] {
      return database
        .prepare("SELECT * FROM WriteBackJob WHERE status = 'Queued' ORDER BY rowid")
        .all() as WriteBackJob[];
    },
    resetWriting(): void {
      database
        .prepare("UPDATE WriteBackJob SET status = 'Queued' WHERE status = 'Writing'")
        .run();
    },
  };

  return {
    activity,
    question,
    student,
    answerLocation,
    submission,
    queue,
    settlement,
    guidedNotes,
    writeBack,
  };
}
