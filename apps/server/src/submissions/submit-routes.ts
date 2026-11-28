import type { Express } from "express";
import { HttpError } from "../http-error.js";
import { requireStudent } from "../middleware/student-auth.js";
import type { StudentSessions } from "../students/student-session.js";
import { SubmissionReceiveService } from "./receive-service.js";

export function registerSubmissionRoutes(
  app: Express,
  studentSessions: StudentSessions,
  receive: SubmissionReceiveService,
): void {
  app.post(
    "/api/activities/questions/:questionNumber/submissions",
    requireStudent(studentSessions),
    (request, response) => {
      const questionNumber = Number(request.params.questionNumber);
      if (!Number.isSafeInteger(questionNumber) || questionNumber < 1) {
        throw new HttpError(
          400,
          "INVALID_QUESTION_NUMBER",
          "Question number must be a positive integer",
        );
      }
      const answerText = request.body?.answerText;
      if (typeof answerText !== "string") {
        throw new HttpError(
          400,
          "INVALID_ANSWER_TEXT",
          "Answer text must be a string",
        );
      }
      const student = request.studentSession;
      if (!student) {
        throw new HttpError(
          401,
          "AUTHENTICATION_REQUIRED",
          "Student authentication is required",
        );
      }

      response.json(receive.receive(student, questionNumber, answerText));
    },
  );
}
