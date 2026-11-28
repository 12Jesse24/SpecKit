import type { Submission } from "@classroom/shared";
import type { createRepositories } from "../persistence/repositories/index.js";
import type { SubmissionStatusEventBus } from "../realtime/submission-events.js";
import { RankingService } from "./ranking-service.js";

type Repositories = ReturnType<typeof createRepositories>;

export class SubmissionWorker {
  private readonly processedKeys = new Set<string>();

  constructor(
    private readonly submissions: Repositories["submission"],
    private readonly queueEntries: Repositories["queue"],
    private readonly ranking: RankingService,
    private readonly events: SubmissionStatusEventBus,
  ) {}

  async process(submission: Submission): Promise<void> {
    this.queueEntries.setStatus(submission.sequence, "Processing");
    try {
      const key = `${submission.activityId}:${submission.studentId}:${submission.questionNumber}`;
      if (this.processedKeys.has(key)) {
        this.queueEntries.setStatus(submission.sequence, "Done");
        return;
      }

      const invalidReason = submission.answerText.trim()
        ? null
        : "答案不可空白";
      const acceptedState = invalidReason ? "Invalid" : "Submitted";
      this.submissions.updateJudgment(
        submission.id,
        acceptedState,
        invalidReason,
        submission.receivedAtNs,
      );

      if (acceptedState === "Submitted") {
        this.ranking.updateProvisional(
          submission.activityId,
          submission.questionNumber,
        );
      }

      const processed = this.submissions.findById(submission.id);
      if (!processed) {
        throw new Error(
          `Queued submission ${submission.id} no longer exists in persistence`,
        );
      }
      this.events.emit("submission:status", {
        activityId: processed.activityId,
        studentId: processed.studentId,
        status: {
          questionNumber: processed.questionNumber,
          answerText: processed.answerText,
          acceptedState: processed.acceptedState,
          invalidReason: processed.invalidReason,
          locked: true,
        },
      });
      this.processedKeys.add(key);
      this.queueEntries.setStatus(submission.sequence, "Done");
    } catch (error) {
      this.queueEntries.setStatus(submission.sequence, "Pending");
      throw error;
    }
  }
}
