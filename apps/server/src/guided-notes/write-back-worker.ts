import type { WriteBackJob } from "@classroom/shared";
import type { createRepositories } from "../persistence/repositories/index.js";
import type { WriteBackEventBus } from "../realtime/write-back-events.js";
import type { BatchUpdateWriter } from "./write-back-service.js";
import type { WorkbookReader } from "./import-routes.js";
import {
  resolveWriteBackValues,
  WriteBackResolutionError,
} from "./write-back-resolver.js";
import { WorkbookScanError } from "./workbook-scanner.js";

type Repositories = ReturnType<typeof createRepositories>;
type RetryDelay = (delayMs: number) => Promise<void>;

const RETRY_DELAYS_MS = [250, 500] as const;

function wait(delayMs: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, delayMs));
}

function responseStatus(error: unknown): number | null {
  if (
    typeof error !== "object" ||
    error === null ||
    !("response" in error)
  ) {
    return null;
  }
  const response = error.response;
  if (
    typeof response === "object" &&
    response !== null &&
    "status" in response &&
    typeof response.status === "number"
  ) {
    return response.status;
  }
  return null;
}

function safeFailureMessage(error: unknown): string {
  if (error instanceof WorkbookScanError) {
    return error.message;
  }
  if (error instanceof WriteBackResolutionError) {
    return error.message;
  }
  const status = responseStatus(error);
  return status === null
    ? "Google Sheets 寫回失敗"
    : `Google Sheets API 寫回失敗（HTTP ${status}）`;
}

export class WriteBackWorker {
  private readonly pending: string[] = [];
  private readonly queued = new Set<string>();
  private processing = false;
  private scheduled = false;

  constructor(
    private readonly repositories: Repositories,
    private readonly readWorkbook: WorkbookReader,
    private readonly batchUpdate: BatchUpdateWriter,
    private readonly events: WriteBackEventBus,
    private readonly retryDelay: RetryDelay = wait,
  ) {}

  enqueue(jobId: string): void {
    if (this.queued.has(jobId)) {
      return;
    }
    this.queued.add(jobId);
    this.pending.push(jobId);
    this.schedule();
  }

  private schedule(): void {
    if (this.processing || this.scheduled) {
      return;
    }
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      void this.processPending().catch(() => {
        console.error("Google Sheets write-back worker stopped after an internal error");
      });
    });
  }

  private async processPending(): Promise<void> {
    if (this.processing) {
      return;
    }
    this.processing = true;
    try {
      while (this.pending.length > 0) {
        const jobId = this.pending.shift();
        if (jobId) {
          await this.processJob(jobId);
          this.queued.delete(jobId);
        }
      }
    } finally {
      this.processing = false;
      if (this.pending.length > 0) {
        this.schedule();
      }
    }
  }

  private save(job: WriteBackJob): void {
    this.repositories.writeBack.update(job);
    this.events.emit("write-back:status", job);
  }

  private async processJob(jobId: string): Promise<void> {
    const existing = this.repositories.writeBack.findById(jobId);
    if (!existing || existing.status !== "Queued") {
      return;
    }

    const startedAt = existing.startedAt ?? new Date().toISOString();
    let job: WriteBackJob = {
      ...existing,
      status: "Writing",
      startedAt,
      completedAt: null,
      lastError: null,
      nextAttemptAt: null,
    };
    this.save(job);

    if (job.attemptCount >= 3) {
      this.fail(
        job,
        3,
        job.lastError ?? "Google Sheets 寫回失敗",
      );
      return;
    }

    for (let attempt = job.attemptCount + 1; attempt <= 3; attempt += 1) {
      try {
        const spreadsheetId =
          this.repositories.guidedNotes.findSpreadsheetId(job.activityId);
        if (!spreadsheetId) {
          throw new WriteBackResolutionError(
            "找不到原始 Guided Notes 試算表",
          );
        }
        const workbook = await this.readWorkbook(spreadsheetId);
        const questions = this.repositories.question.listForActivity(
          job.activityId,
        );
        const winners =
          this.repositories.submission.listConfirmedWinners(job.activityId);
        const values = resolveWriteBackValues(workbook, questions, winners);
        if (values.length > 0) {
          await this.batchUpdate(spreadsheetId, values);
        }
        job = {
          ...job,
          status: "Completed",
          attemptCount: values.length === 0 ? job.attemptCount : attempt,
          completedAt: new Date().toISOString(),
          lastError: null,
          nextAttemptAt: null,
        };
        this.save(job);
        return;
      } catch (error) {
        const lastError = safeFailureMessage(error);
        if (attempt === 3) {
          this.fail(job, attempt, lastError);
          return;
        }
        const retryDelayMs = RETRY_DELAYS_MS[attempt - 1];
        const nextAttemptAt = new Date(
          Date.now() + retryDelayMs,
        ).toISOString();
        job = {
          ...job,
          status: "Writing",
          attemptCount: attempt,
          lastError,
          nextAttemptAt,
        };
        this.save(job);
        await this.retryDelay(retryDelayMs);
      }
    }
  }

  private fail(job: WriteBackJob, attemptCount: number, lastError: string): void {
    this.save({
      ...job,
      status: "Failed",
      attemptCount,
      completedAt: new Date().toISOString(),
      lastError,
      nextAttemptAt: null,
    });
  }
}
