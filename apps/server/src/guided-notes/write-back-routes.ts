import type { Express } from "express";
import type { TeacherAuthService } from "../auth/teacher-auth.js";
import { requireTeacher } from "../middleware/teacher-auth.js";
import type { WriteBackService } from "./write-back-service.js";

export function registerWriteBackRoutes(
  app: Express,
  auth: TeacherAuthService,
  writeBack: WriteBackService,
): void {
  app.post(
    "/api/activities/write-back",
    requireTeacher(auth),
    (_request, response) => {
      response.status(202).json(writeBack.start());
    },
  );
}
