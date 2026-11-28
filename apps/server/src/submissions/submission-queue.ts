import type { Submission } from "@classroom/shared";

export type SubmissionWorkerHandler = (
  submission: Submission,
) => void | Promise<void>;

interface DrainWaiter {
  questionNumber?: number;
  resolve: () => void;
  reject: (error: Error) => void;
}

interface WorkerFailure {
  submission: Submission;
  error: Error;
}

export class SubmissionQueue {
  private readonly pending: Submission[] = [];
  private readonly processedKeys = new Set<string>();
  private readonly drainWaiters = new Set<DrainWaiter>();
  private processing = false;
  private scheduled = false;
  private failure: WorkerFailure | null = null;

  constructor(
    private readonly worker: SubmissionWorkerHandler,
    private readonly onWorkerError: (
      error: Error,
      submission: Submission,
    ) => void = (error, submission) => {
      console.error(
        `Submission worker failed for sequence ${submission.sequence}:`,
        error,
      );
    },
  ) {}

  enqueue(submission: Submission): void {
    this.assertHealthy();
    const key = this.keyFor(submission);
    if (
      this.processedKeys.has(key) ||
      this.pending.some((queued) => this.keyFor(queued) === key)
    ) {
      return;
    }
    if (this.pending.some(({ sequence }) => sequence === submission.sequence)) {
      throw new Error(`Submission sequence ${submission.sequence} is already queued`);
    }
    this.pending.push(submission);
    this.pending.sort((left, right) => left.sequence - right.sequence);
    this.schedule();
  }

  restore(submissions: Submission[]): void {
    for (const submission of [...submissions].sort(
      (left, right) => left.sequence - right.sequence,
    )) {
      this.enqueue(submission);
    }
  }

  assertHealthy(): void {
    if (this.failure) {
      throw new Error(
        `Submission worker is unavailable after sequence ${this.failure.submission.sequence} failed`,
        { cause: this.failure.error },
      );
    }
  }

  drain(questionNumber?: number): Promise<void> {
    if (!this.hasPending(questionNumber)) {
      return Promise.resolve();
    }
    if (this.failure) {
      return Promise.reject(
        new Error(
          `Cannot drain submissions after sequence ${this.failure.submission.sequence} failed`,
          { cause: this.failure.error },
        ),
      );
    }
    return new Promise<void>((resolve, reject) => {
      this.drainWaiters.add({ questionNumber, resolve, reject });
    });
  }

  private hasPending(questionNumber?: number): boolean {
    return this.pending.some(
      (submission) =>
        questionNumber === undefined ||
        submission.questionNumber === questionNumber,
    );
  }

  private schedule(): void {
    if (
      this.processing ||
      this.scheduled ||
      this.failure ||
      this.pending.length === 0
    ) {
      return;
    }
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      void this.processPending();
    });
  }

  private async processPending(): Promise<void> {
    if (this.processing || this.failure) {
      return;
    }
    this.processing = true;
    try {
      while (this.pending.length > 0) {
        const submission = this.pending[0];
        try {
          await this.worker(submission);
          this.processedKeys.add(this.keyFor(submission));
          this.pending.shift();
          this.resolveDrainedWaiters();
        } catch (reason) {
          const error =
            reason instanceof Error ? reason : new Error(String(reason));
          this.failure = { submission, error };
          this.onWorkerError(error, submission);
          this.rejectDrainWaiters(error);
          break;
        }
      }
    } finally {
      this.processing = false;
      this.resolveDrainedWaiters();
    }
  }

  private resolveDrainedWaiters(): void {
    for (const waiter of this.drainWaiters) {
      if (!this.hasPending(waiter.questionNumber)) {
        waiter.resolve();
        this.drainWaiters.delete(waiter);
      }
    }
  }

  private rejectDrainWaiters(error: Error): void {
    for (const waiter of this.drainWaiters) {
      waiter.reject(error);
      this.drainWaiters.delete(waiter);
    }
  }

  private keyFor(submission: Submission): string {
    return `${submission.activityId}:${submission.studentId}:${submission.questionNumber}`;
  }
}
