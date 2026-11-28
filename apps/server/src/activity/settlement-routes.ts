import type { Express } from "express";
import type { TeacherAuthService } from "../auth/teacher-auth.js";
import { requireTeacher } from "../middleware/teacher-auth.js";
import type { SettlementService } from "./settlement-service.js";

export function registerSettlementRoutes(
  app: Express,
  auth: TeacherAuthService,
  settlement: SettlementService,
): void {
  app.post(
    "/api/activities/settle",
    requireTeacher(auth),
    async (_request, response) => {
      response.json(await settlement.settle());
    },
  );
}
