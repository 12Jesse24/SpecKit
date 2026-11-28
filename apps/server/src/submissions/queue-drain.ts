import type { SubmissionQueue } from "./submission-queue.js";
import type { SubmissionReceiveService } from "./receive-service.js";

export async function stopQuestionReceiptAndDrain(
  receive: SubmissionReceiveService,
  queue: SubmissionQueue,
  questionNumber: number,
): Promise<void> {
  receive.stopQuestion(questionNumber);
  await queue.drain(questionNumber);
}

export async function stopAllReceiptsAndDrain(
  receive: SubmissionReceiveService,
  queue: SubmissionQueue,
): Promise<void> {
  receive.stopAllReceipts();
  await queue.drain();
}
