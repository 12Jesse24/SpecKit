import type { Express } from "express";
import type { TeacherAuthService } from "../auth/teacher-auth.js";
import { HttpError } from "../http-error.js";
import { requireTeacher } from "../middleware/teacher-auth.js";
import { QuestionService } from "./question-service.js";

export function registerQuestionRoutes(
  app: Express,
  auth: TeacherAuthService,
  service: QuestionService,
): void {
  app.put(
    "/api/activities/questions/:questionNumber/state",
    requireTeacher(auth),
    (request, response) => {
      const questionNumber = Number(request.params.questionNumber);
      if (!Number.isInteger(questionNumber) || questionNumber < 1) {
        throw new HttpError(400, "INVALID_QUESTION_NUMBER", "Question number must be positive");
      }
      const state = request.body?.state;
      if (state !== "Open" && state !== "Closed") {
        throw new HttpError(400, "INVALID_QUESTION_STATE", "State must be Open or Closed");
      }

      response.json(service.setQuestionState(questionNumber, state));
    },
  );
}
