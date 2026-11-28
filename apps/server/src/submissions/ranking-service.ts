import type { Submission } from "@classroom/shared";
import type { createRepositories } from "../persistence/repositories/index.js";

type SubmissionRepository = ReturnType<typeof createRepositories>["submission"];

export class RankingService {
  constructor(private readonly submissions: SubmissionRepository) {}

  updateProvisional(activityId: string, questionNumber: number): Submission | undefined {
    const winner = this.findFirstValid(activityId, questionNumber);
    this.submissions.setWinnerFlags(
      activityId,
      questionNumber,
      winner?.id ?? null,
      false,
    );
    return winner;
  }

  confirmQuestion(
    activityId: string,
    questionNumber: number,
  ): Submission | undefined {
    const winner = this.findFirstValid(activityId, questionNumber);
    this.submissions.setWinnerFlags(
      activityId,
      questionNumber,
      winner?.id ?? null,
      true,
    );
    return winner ? { ...winner, provisionalWinner: true, confirmedWinner: true } : undefined;
  }

  reopenQuestion(activityId: string, questionNumber: number): void {
    const winner = this.findFirstValid(activityId, questionNumber);
    this.submissions.setWinnerFlags(
      activityId,
      questionNumber,
      winner?.id ?? null,
      false,
    );
  }

  private findFirstValid(
    activityId: string,
    questionNumber: number,
  ): Submission | undefined {
    return this.submissions
      .listForQuestion(activityId, questionNumber)
      .filter(({ acceptedState }) => acceptedState === "Submitted")
      .sort((left, right) => {
        if (left.judgedAtNs < right.judgedAtNs) {
          return -1;
        }
        if (left.judgedAtNs > right.judgedAtNs) {
          return 1;
        }
        return left.sequence - right.sequence;
      })[0];
  }
}
