import { randomUUID } from "node:crypto";
import type {
  Submission,
  SubmissionReceiptResult,
} from "@classroom/shared";
import { HttpError } from "../http-error.js";
import type { SqliteDatabase } from "../persistence/database.js";
import type { createRepositories } from "../persistence/repositories/index.js";
import type { StudentSession } from "../students/student-session.js";
import { ReceiptClock } from "./receipt.js";
import type { SubmissionQueue } from "./submission-queue.js";

type Repositories = ReturnType<typeof createRepositories>;

function toReceiptResult(submission: Submission): SubmissionReceiptResult {
  let message: string;
  switch (submission.acceptedState) {
    case "Queued":
    case "Submitted":
      message = "已送出";
      break;
    case "Closed":
      message = "已截止";
      break;
    case "Invalid":
      message = `未計入：${submission.invalidReason ?? "答案無效"}`;
      break;
  }
  return {
    questionNumber: submission.questionNumber,
    answerText: submission.answerText,
    acceptedState: submission.acceptedState,
    invalidReason: submission.invalidReason,
    locked: true,
    message,
  };
}

export class SubmissionReceiveService {
  private readonly stoppedQuestions = new Set<number>();
  private allReceiptsStopped = false;

  constructor(
    private readonly database: SqliteDatabase,
    private readonly repositories: Repositories,
    private readonly clock: ReceiptClock,
    private readonly queue: SubmissionQueue,
  ) {}

  receive(
    student: StudentSession,
    questionNumber: number,
    answerText: string,
  ): SubmissionReceiptResult {
    const receipt = this.clock.next();
    const existing = this.repositories.submission.findByKey(
      student.activityId,
      student.studentId,
      questionNumber,
    );
    if (existing) {
      if (existing.acceptedState === "Queued") {
        this.assertQueueHealthy();
      }
      return toReceiptResult(existing);
    }

    const activity = this.database
      .prepare("SELECT id, stage FROM Activity ORDER BY createdAt DESC LIMIT 1")
      .get() as { id: string; stage: string } | undefined;
    if (!activity || activity.id !== student.activityId) {
      throw new HttpError(
        409,
        "ACTIVITY_REPLACED",
        "The current activity changed; log in again",
      );
    }
    if (activity.stage === "Settled" || this.allReceiptsStopped) {
      throw new HttpError(
        409,
        "ACTIVITY_SETTLED",
        "The activity no longer accepts submissions",
      );
    }

    const question = this.database
      .prepare(
        "SELECT state FROM Question WHERE activityId = ? AND questionNumber = ?",
      )
      .get(student.activityId, questionNumber) as
      | { state: "Closed" | "Open" }
      | undefined;
    if (!question) {
      throw new HttpError(404, "QUESTION_NOT_FOUND", "Question does not exist");
    }

    const shouldQueue =
      activity.stage === "Running" &&
      question.state === "Open" &&
      !this.allReceiptsStopped &&
      !this.stoppedQuestions.has(questionNumber);
    if (shouldQueue) {
      this.assertQueueHealthy();
    }

    const submission: Submission = {
      id: randomUUID(),
      activityId: student.activityId,
      questionNumber,
      studentId: student.studentId,
      groupName: student.groupName,
      answerText,
      receivedAtNs: receipt.receivedAtNs,
      sequence: receipt.sequence,
      judgedAtNs: receipt.receivedAtNs,
      acceptedState: shouldQueue ? "Queued" : "Closed",
      invalidReason: null,
      provisionalWinner: false,
      confirmedWinner: false,
    };

    const persist = this.database.transaction(() => {
      const current = this.repositories.submission.findByKey(
        student.activityId,
        student.studentId,
        questionNumber,
      );
      if (current) {
        return { submission: current, inserted: false };
      }

      this.repositories.submission.create(submission);
      if (shouldQueue) {
        this.repositories.queue.enqueue({
          sequence: submission.sequence,
          submissionId: submission.id,
          status: "Pending",
          acceptedAt: new Date().toISOString(),
        });
      }
      return { submission, inserted: true };
    });
    const result = persist();

    if (result.inserted && result.submission.acceptedState === "Queued") {
      this.queue.enqueue(result.submission);
    }
    return toReceiptResult(result.submission);
  }

  stopQuestion(questionNumber: number): void {
    this.stoppedQuestions.add(questionNumber);
  }

  resumeQuestion(questionNumber: number): void {
    this.stoppedQuestions.delete(questionNumber);
  }

  stopAllReceipts(): void {
    this.allReceiptsStopped = true;
  }

  resumeAllReceipts(): void {
    this.allReceiptsStopped = false;
    this.stoppedQuestions.clear();
  }

  private assertQueueHealthy(): void {
    try {
      this.queue.assertHealthy();
    } catch (error) {
      throw new HttpError(
        503,
        "SUBMISSION_WORKER_UNAVAILABLE",
        "Submission processing is temporarily unavailable",
      );
    }
  }
}
