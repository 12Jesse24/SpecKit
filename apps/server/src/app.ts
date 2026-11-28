import express, { type Express } from "express";
import type { AppConfig } from "./config.js";
import type { SqliteDatabase } from "./persistence/database.js";
import type { StudentService } from "./students/student-service.js";
import type { TeacherAuthService } from "./auth/teacher-auth.js";
import { registerTeacherLoginRoute } from "./auth/teacher-auth.js";
import { CurrentActivityService } from "./activity/current-activity-service.js";
import { registerActivityRoutes } from "./activity/activity-routes.js";
import { registerSettlementRoutes } from "./activity/settlement-routes.js";
import {
  registerGuidedNotesImportRoute,
  type WorkbookReader,
} from "./guided-notes/import-routes.js";
import { errorHandler } from "./middleware/error-handler.js";
import { registerQuestionRoutes } from "./questions/question-routes.js";
import { QuestionService } from "./questions/question-service.js";
import type { ActivityEventBus } from "./realtime/activity-events.js";
import { registerStudentRoutes } from "./students/student-routes.js";
import { registerSubmissionRoutes } from "./submissions/submit-routes.js";
import type { SubmissionReceiveService } from "./submissions/receive-service.js";
import type { SubmissionQueue } from "./submissions/submission-queue.js";
import type { RankingService } from "./submissions/ranking-service.js";
import type { SettlementService } from "./activity/settlement-service.js";
import { registerWriteBackRoutes } from "./guided-notes/write-back-routes.js";
import type { WriteBackService } from "./guided-notes/write-back-service.js";

export interface AppDependencies {
  config: AppConfig;
  database: SqliteDatabase;
  teacherAuth: TeacherAuthService;
  students: StudentService;
  activityEvents: ActivityEventBus;
  readWorkbook: WorkbookReader;
  submissionReceive: SubmissionReceiveService;
  submissionQueue: SubmissionQueue;
  submissionRanking: RankingService;
  settlement: SettlementService;
  writeBack: WriteBackService;
}

export function createApp(dependencies: AppDependencies): Express {
  const app = express();

  app.disable("x-powered-by");
  app.use(express.json({ limit: "256kb" }));
  const activities = new CurrentActivityService(dependencies.database);
  const questions = new QuestionService(
    dependencies.database,
    dependencies.activityEvents,
  );

  registerTeacherLoginRoute(
    app,
    dependencies.config,
    dependencies.teacherAuth,
  );
  registerGuidedNotesImportRoute(
    app,
    dependencies.teacherAuth,
    activities,
    dependencies.students.sessions,
    dependencies.readWorkbook,
    dependencies.submissionReceive,
    dependencies.submissionQueue,
  );
  registerActivityRoutes(
    app,
    dependencies.teacherAuth,
    activities,
    questions,
  );
  registerSettlementRoutes(
    app,
    dependencies.teacherAuth,
    dependencies.settlement,
  );
  registerWriteBackRoutes(
    app,
    dependencies.teacherAuth,
    dependencies.writeBack,
  );
  registerQuestionRoutes(app, dependencies.teacherAuth, questions, {
    receive: dependencies.submissionReceive,
    queue: dependencies.submissionQueue,
    ranking: dependencies.submissionRanking,
  });
  registerStudentRoutes(app, dependencies.students);
  registerSubmissionRoutes(
    app,
    dependencies.students.sessions,
    dependencies.submissionReceive,
  );

  app.get("/health", (_request, response) => {
    response.json({ status: "ok" });
  });
  app.use((_request, response) => {
    response.status(404).json({ message: "Not Found" });
  });

  app.use(errorHandler);

  return app;
}
