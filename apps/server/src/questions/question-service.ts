import type { Activity, Question, QuestionState } from "@classroom/shared";
import { HttpError } from "../http-error.js";
import type { SqliteDatabase } from "../persistence/database.js";
import type { ActivityEventBus } from "../realtime/activity-events.js";

export class QuestionService {
  constructor(
    private readonly database: SqliteDatabase,
    private readonly events: ActivityEventBus,
  ) {}

  startActivity(): Activity {
    const start = this.database.transaction(() => {
      const activity = this.database
        .prepare("SELECT * FROM Activity ORDER BY createdAt DESC LIMIT 1")
        .get() as Activity | undefined;
      if (!activity) {
        throw new HttpError(404, "NO_CURRENT_ACTIVITY", "No current activity exists");
      }
      if (activity.stage === "Settled") {
        throw new HttpError(409, "ACTIVITY_SETTLED", "A settled activity cannot be started");
      }
      if (activity.stage === "Preparing") {
        this.database
          .prepare(
            "UPDATE Activity SET stage = 'Running', startedAt = ? WHERE id = ?",
          )
          .run(new Date().toISOString(), activity.id);
        return { ...activity, stage: "Running" as const };
      }
      return activity;
    });

    const activity = start();
    if (activity.stage === "Running") {
      this.events.emit("activity:stage-changed", { stage: activity.stage });
    }
    return activity;
  }

  setQuestionState(
    questionNumber: number,
    state: QuestionState,
  ): { question: Question; activityStage: Activity["stage"] } {
    const update = this.database.transaction(() => {
      const activity = this.database
        .prepare("SELECT * FROM Activity ORDER BY createdAt DESC LIMIT 1")
        .get() as Activity | undefined;
      if (!activity) {
        throw new HttpError(404, "NO_CURRENT_ACTIVITY", "No current activity exists");
      }
      if (activity.stage !== "Running") {
        throw new HttpError(
          409,
          "ACTIVITY_NOT_RUNNING",
          "Start the activity before changing question state",
        );
      }

      const question = this.database
        .prepare(
          "SELECT * FROM Question WHERE activityId = ? AND questionNumber = ?",
        )
        .get(activity.id, questionNumber) as Question | undefined;
      if (!question) {
        throw new HttpError(404, "QUESTION_NOT_FOUND", "Question does not exist");
      }

      const stateChangedAt = new Date().toISOString();
      this.database
        .prepare(
          `UPDATE Question SET state = ?, stateChangedAt = ?
           WHERE activityId = ? AND questionNumber = ?`,
        )
        .run(state, stateChangedAt, activity.id, questionNumber);

      return {
        question: { ...question, state, stateChangedAt },
        activityStage: activity.stage,
      };
    });

    const result = update();
    this.events.emit("question:state-changed", {
      questionNumber: result.question.questionNumber,
      state: result.question.state,
      stateChangedAt: result.question.stateChangedAt,
    });
    return result;
  }
}
