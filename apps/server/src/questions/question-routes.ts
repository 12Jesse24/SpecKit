import type { Express } from "express";
import type { TeacherAuthService } from "../auth/teacher-auth.js";
import { HttpError } from "../http-error.js";
import { requireTeacher } from "../middleware/teacher-auth.js";
import type { SubmissionReceiveService } from "../submissions/receive-service.js";
import { stopQuestionReceiptAndDrain } from "../submissions/queue-drain.js";
import type { RankingService } from "../submissions/ranking-service.js";
import type { SubmissionQueue } from "../submissions/submission-queue.js";
import { QuestionService } from "./question-service.js";

interface SubmissionLifecycle {
  receive: SubmissionReceiveService;
  queue: SubmissionQueue;
  ranking: RankingService;
}

export function registerQuestionRoutes(
  app: Express,
  auth: TeacherAuthService,
  service: QuestionService,
  submissions: SubmissionLifecycle,
): void {
  app.put(
    "/api/activities/questions/:questionNumber/state",
    requireTeacher(auth),
    async (request, response) => {
      const questionNumber = Number(request.params.questionNumber);
      if (!Number.isInteger(questionNumber) || questionNumber < 1) {
        throw new HttpError(400, "INVALID_QUESTION_NUMBER", "Question number must be positive");
      }
      const state = request.body?.state;
      if (state !== "Open" && state !== "Closed") {
        throw new HttpError(400, "INVALID_QUESTION_STATE", "State must be Open or Closed");
      }

      const result = service.setQuestionState(questionNumber, state);
      if (state === "Closed") {
        await stopQuestionReceiptAndDrain(
          submissions.receive,
          submissions.queue,
          questionNumber,
        );
        submissions.ranking.confirmQuestion(
          result.question.activityId,
          questionNumber,
        );
      } else {
        submissions.receive.resumeQuestion(questionNumber);
        submissions.ranking.reopenQuestion(
          result.question.activityId,
          questionNumber,
        );
      }
      response.json(result);
    },
  );
}
