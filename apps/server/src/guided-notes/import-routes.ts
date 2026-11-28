import type { Express } from "express";
import type { TeacherAuthService } from "../auth/teacher-auth.js";
import type { CurrentActivityService } from "../activity/current-activity-service.js";
import type { StudentSessions } from "../students/student-session.js";
import { HttpError } from "../http-error.js";
import { requireTeacher } from "../middleware/teacher-auth.js";
import { WorkbookScanError, scanWorkbook } from "./workbook-scanner.js";
import type { WorkbookSnapshot } from "./workbook-scanner.js";
import type { SubmissionReceiveService } from "../submissions/receive-service.js";
import { stopAllReceiptsAndDrain } from "../submissions/queue-drain.js";
import type { SubmissionQueue } from "../submissions/submission-queue.js";

export type WorkbookReader = (
  spreadsheetId: string,
) => Promise<WorkbookSnapshot>;

export function registerGuidedNotesImportRoute(
  app: Express,
  auth: TeacherAuthService,
  activities: CurrentActivityService,
  studentSessions: StudentSessions,
  readWorkbook: WorkbookReader,
  submissionReceive: SubmissionReceiveService,
  submissionQueue: SubmissionQueue,
): void {
  app.post(
    "/api/guided-notes/import",
    requireTeacher(auth),
    async (request, response) => {
      const spreadsheetId = request.body?.spreadsheetId;
      const confirmReset = request.body?.confirmReset === true;
      if (typeof spreadsheetId !== "string" || !spreadsheetId.trim()) {
        throw new HttpError(
          400,
          "SPREADSHEET_ID_REQUIRED",
          "A Google spreadsheet ID is required",
        );
      }

      if (activities.getCurrent() && !confirmReset) {
        response.status(409).json({
          code: "CONFIRM_RESET_REQUIRED",
          message: "A current activity exists; confirm before clearing its records",
        });
        return;
      }

      let workbook: WorkbookSnapshot;
      try {
        workbook = await readWorkbook(spreadsheetId.trim());
      } catch (error) {
        const detail = error instanceof Error ? error.message : "Unknown API error";
        throw new HttpError(
          502,
          "SHEETS_READ_FAILED",
          `Google Sheets read failed: ${detail}`,
        );
      }

      let scanned;
      try {
        scanned = scanWorkbook(workbook);
      } catch (error) {
        if (error instanceof WorkbookScanError) {
          response.status(400).json({
            code: error.code,
            message: error.message,
          });
          return;
        }
        throw error;
      }

      const hadCurrentActivity = activities.getCurrent() !== null;
      try {
        if (hadCurrentActivity) {
          await stopAllReceiptsAndDrain(
            submissionReceive,
            submissionQueue,
          );
        }
        const current = activities.replaceWithWorkbook(
          spreadsheetId.trim(),
          scanned,
          confirmReset,
        );
        if (hadCurrentActivity) {
          studentSessions.clear();
        }
        response.status(201).json(current);
      } finally {
        if (hadCurrentActivity) {
          submissionReceive.resumeAllReceipts();
        }
      }
    },
  );
}
