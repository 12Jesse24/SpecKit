import { randomUUID } from "node:crypto";
import type { WriteBackJob } from "@classroom/shared";
import { HttpError } from "../http-error.js";
import type { createRepositories } from "../persistence/repositories/index.js";
import type { WriteBackWorker } from "./write-back-worker.js";
import type { WriteBackValue } from "./batch-update.js";

type Repositories = ReturnType<typeof createRepositories>;

export type BatchUpdateWriter = (
  spreadsheetId: string,
  values: WriteBackValue[],
) => Promise<void>;

export class WriteBackService {
  constructor(
    private readonly repositories: Repositories,
    private readonly worker: WriteBackWorker,
  ) {}

  start(): WriteBackJob {
    const activity = this.repositories.activity.findCurrent();
    if (!activity) {
      throw new HttpError(404, "ACTIVITY_NOT_FOUND", "No current activity");
    }
    if (activity.stage !== "Settled") {
      throw new HttpError(
        409,
        "ACTIVITY_NOT_SETTLED",
        "Google Sheets write-back is available only after settlement",
      );
    }

    const spreadsheetId = this.repositories.guidedNotes.findSpreadsheetId(
      activity.id,
    );
    if (!spreadsheetId) {
      throw new HttpError(
        409,
        "GUIDED_NOTES_NOT_FOUND",
        "The original Guided Notes spreadsheet is unavailable",
      );
    }

    const job: WriteBackJob = {
      id: randomUUID(),
      activityId: activity.id,
      status: "Queued",
      startedAt: null,
      completedAt: null,
      lastError: null,
      attemptCount: 0,
      nextAttemptAt: null,
    };
    this.repositories.writeBack.create(job);
    this.worker.enqueue(job.id);
    return job;
  }
}
