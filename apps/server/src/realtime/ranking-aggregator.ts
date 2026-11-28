import type { TeacherRankingRow } from "@classroom/shared";
import type { createRepositories } from "../persistence/repositories/index.js";

type Repositories = ReturnType<typeof createRepositories>;
type RankingSnapshotReader = () => TeacherRankingRow[];
type RankingPublisher = (rows: TeacherRankingRow[]) => void;

export const RANKING_AGGREGATION_INTERVAL_MS = 300;

export function collectTeacherRankingRows(
  repositories: Repositories,
): TeacherRankingRow[] {
  const activity = repositories.activity.findCurrent();
  if (!activity) {
    return [];
  }

  const rows: TeacherRankingRow[] = [];
  for (const question of repositories.question.listForActivity(activity.id)) {
    const submissions = repositories.submission
      .listForQuestion(activity.id, question.questionNumber)
      .filter((submission) => submission.acceptedState === "Submitted")
      .sort((left, right) => {
        if (left.judgedAtNs < right.judgedAtNs) {
          return -1;
        }
        if (left.judgedAtNs > right.judgedAtNs) {
          return 1;
        }
        return left.sequence - right.sequence;
      });

    submissions.forEach((submission, index) => {
      rows.push({
        questionNumber: question.questionNumber,
        rank: index + 1,
        studentId: submission.studentId,
        groupName: submission.groupName,
        answerText: submission.answerText,
        provisionalWinner: submission.provisionalWinner,
        confirmedWinner: submission.confirmedWinner,
      });
    });
  }
  return rows;
}

export class RankingAggregator {
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly readRows: RankingSnapshotReader,
    private readonly publish: RankingPublisher,
    private readonly reportError: (error: Error) => void = (error) => {
      console.error("Teacher ranking aggregation failed:", error);
    },
  ) {}

  start(): void {
    if (this.timer) {
      return;
    }
    this.timer = setInterval(
      () => this.publishSnapshot(),
      RANKING_AGGREGATION_INTERVAL_MS,
    );
    this.timer.unref?.();
  }

  stop(): void {
    if (!this.timer) {
      return;
    }
    clearInterval(this.timer);
    this.timer = null;
  }

  private publishSnapshot(): void {
    try {
      this.publish(this.readRows());
    } catch (reason) {
      this.reportError(
        reason instanceof Error ? reason : new Error(String(reason)),
      );
    }
  }
}
