import { ApiError } from "./api.js";

export interface SubmissionRetryKey {
  studentId: string;
  questionNumber: number;
}

function abortError(signal: AbortSignal): Error {
  return signal.reason instanceof Error
    ? signal.reason
    : new Error("Submission retry was cancelled");
}

function waitForRetry(delayMs: number, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      reject(abortError(signal));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, delayMs);
    signal.addEventListener("abort", onAbort, { once: true });
    if (signal.aborted) {
      onAbort();
    }
  });
}

export async function retrySubmission<T>(
  key: SubmissionRetryKey,
  submit: (
    retryKey: SubmissionRetryKey,
    signal: AbortSignal,
  ) => Promise<T>,
  signal: AbortSignal,
  initialDelayMs = 250,
  maxDelayMs = 2000,
): Promise<T> {
  let delayMs = initialDelayMs;
  while (true) {
    if (signal.aborted) {
      throw abortError(signal);
    }
    try {
      return await submit(key, signal);
    } catch (error) {
      if (signal.aborted || error instanceof ApiError) {
        throw error;
      }
      await waitForRetry(delayMs, signal);
      delayMs = Math.min(delayMs * 2, maxDelayMs);
    }
  }
}
