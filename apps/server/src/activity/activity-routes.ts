import type { Express } from "express";
import type { TeacherAuthService } from "../auth/teacher-auth.js";
import { requireTeacher } from "../middleware/teacher-auth.js";
import { CurrentActivityService } from "./current-activity-service.js";
import { QuestionService } from "../questions/question-service.js";

export function registerActivityRoutes(
  app: Express,
  auth: TeacherAuthService,
  activities: CurrentActivityService,
  questions: QuestionService,
): void {
  const teacherOnly = requireTeacher(auth);

  app.get("/api/activities/current", teacherOnly, (_request, response) => {
    response.json(activities.getCurrent());
  });

  app.post("/api/activities/start", teacherOnly, (_request, response) => {
    const activity = questions.startActivity();
    response.json({ activity });
  });
}
