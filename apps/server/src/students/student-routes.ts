import type { Express } from "express";
import { HttpError } from "../http-error.js";
import { requireStudent } from "../middleware/student-auth.js";
import type { StudentService } from "./student-service.js";

export function registerStudentRoutes(
  app: Express,
  students: StudentService,
): void {
  app.post("/api/students/login", (request, response) => {
    const result = students.login(
      request.body?.studentId,
      request.body?.groupName,
    );
    response.json(result);
  });

  app.get(
    "/api/students/reconnect",
    requireStudent(students.sessions),
    (request, response) => {
      const session = request.studentSession;
      if (!session) {
        throw new HttpError(
          401,
          "AUTHENTICATION_REQUIRED",
          "Student authentication is required",
        );
      }
      response.json(students.reconnect(session.studentId, session.activityId));
    },
  );
}
