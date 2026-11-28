import type {
  SettlementSnapshot,
  SettlementWinner,
} from "@classroom/shared";
import { HttpError } from "../http-error.js";
import type { SqliteDatabase } from "../persistence/database.js";
import type { createRepositories } from "../persistence/repositories/index.js";
import type { ActivityEventBus } from "../realtime/activity-events.js";
import type { SettlementEventBus } from "../realtime/settlement-events.js";
import type { RankingService } from "../submissions/ranking-service.js";
import { stopAllReceiptsAndDrain } from "../submissions/queue-drain.js";
import type { SubmissionReceiveService } from "../submissions/receive-service.js";
import type { SubmissionQueue } from "../submissions/submission-queue.js";

type Repositories = ReturnType<typeof createRepositories>;

export class SettlementService {
  constructor(
    private readonly database: SqliteDatabase,
    private readonly repositories: Repositories,
    private readonly receive: SubmissionReceiveService,
    private readonly queue: SubmissionQueue,
    private readonly ranking: RankingService,
    private readonly activityEvents: ActivityEventBus,
    private readonly settlementEvents: SettlementEventBus,
  ) {}

  async settle(): Promise<SettlementSnapshot> {
    const activity = this.repositories.activity.findCurrent();
    if (!activity) {
      throw new HttpError(404, "NO_CURRENT_ACTIVITY", "No current activity exists");
    }
    if (activity.stage === "Settled") {
      return {
        activity,
        winners: this.getWinners(activity.id),
      };
    }

    const openQuestions = this.repositories.question
      .listForActivity(activity.id)
      .filter((question) => question.state === "Open");
    const stateChangedAt = new Date().toISOString();
    const closeQuestions = this.database.transaction(() => {
      for (const question of openQuestions) {
        this.repositories.question.setState(
          activity.id,
          question.questionNumber,
          "Closed",
          stateChangedAt,
        );
      }
    });
    closeQuestions();

    this.receive.stopAllReceipts();
    for (const question of openQuestions) {
      this.activityEvents.emit("question:state-changed", {
        questionNumber: question.questionNumber,
        state: "Closed",
        stateChangedAt,
      });
    }

    await stopAllReceiptsAndDrain(this.receive, this.queue);

    for (const question of this.repositories.question.listForActivity(activity.id)) {
      this.ranking.confirmQuestion(activity.id, question.questionNumber);
    }
    const settledAt = new Date().toISOString();
    this.repositories.settlement.markActivitySettled(activity.id, settledAt);
    const settledActivity = this.repositories.activity.findCurrent();
    if (!settledActivity) {
      throw new Error("Settled activity was not persisted");
    }

    const snapshot: SettlementSnapshot = {
      activity: settledActivity,
      winners: this.getWinners(activity.id),
    };
    this.activityEvents.emit("activity:stage-changed", { stage: "Settled" });
    this.settlementEvents.emit("settlement:available", snapshot);
    return snapshot;
  }

  getCurrentSnapshot(): SettlementSnapshot | null {
    const activity = this.repositories.activity.findCurrent();
    if (!activity || activity.stage !== "Settled") {
      return null;
    }
    return {
      activity,
      winners: this.getWinners(activity.id),
    };
  }

  private getWinners(activityId: string): SettlementWinner[] {
    return this.repositories.question
      .listForActivity(activityId)
      .map((question) => {
        const winner = this.repositories.submission
          .listForQuestion(activityId, question.questionNumber)
          .find((submission) => submission.confirmedWinner);
        return {
          questionNumber: question.questionNumber,
          studentId: winner?.studentId ?? null,
          groupName: winner?.groupName ?? null,
        };
      });
  }
}
