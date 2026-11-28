import type { Submission } from "@classroom/shared";
import { afterEach, describe, expect, it } from "vitest";
import { createRepositories } from "../../src/persistence/repositories/index.js";
import { ReceiptClock } from "../../src/submissions/receipt.js";
import { RankingService } from "../../src/submissions/ranking-service.js";
import { SubmissionQueue } from "../../src/submissions/submission-queue.js";
import {
  closeTestServer,
  createTestServer,
  seedActivity,
} from "../helpers.js";

function makeSubmission(sequence: number, judgedAtNs: bigint): Submission {
  return {
    id: `submission-${sequence}`,
    activityId: "activity-test",
    questionNumber: 1,
    studentId: `S${sequence}`,
    groupName: "G1",
    answerText: `answer-${sequence}`,
    receivedAtNs: judgedAtNs,
    sequence,
    judgedAtNs,
    acceptedState: "Submitted",
    invalidReason: null,
    provisionalWinner: false,
    confirmedWinner: false,
  };
}

describe("submission worker and ranking", () => {
  const servers: ReturnType<typeof createTestServer>[] = [];

  afterEach(async () => {
    await Promise.all(servers.splice(0).map(closeTestServer));
  });

  it("captures unique increasing receipt sequences before processing", () => {
    const timestamps = [101n, 101n, 103n];
    const clock = new ReceiptClock(7, () => timestamps.shift()!);

    expect(clock.next()).toEqual({ receivedAtNs: 101n, sequence: 8 });
    expect(clock.next()).toEqual({ receivedAtNs: 101n, sequence: 9 });
    expect(clock.next()).toEqual({ receivedAtNs: 103n, sequence: 10 });
  });

  it("processes queued entries serially in sequence order", async () => {
    const seen: number[] = [];
    let activeWorkers = 0;
    let maxActiveWorkers = 0;
    const queue = new SubmissionQueue(async (submission) => {
      activeWorkers += 1;
      maxActiveWorkers = Math.max(maxActiveWorkers, activeWorkers);
      await new Promise((resolve) => setTimeout(resolve, 5));
      seen.push(submission.sequence);
      activeWorkers -= 1;
    });

    queue.enqueue(makeSubmission(3, 30n));
    queue.enqueue(makeSubmission(1, 10n));
    queue.enqueue(makeSubmission(2, 20n));
    await queue.drain();

    expect(seen).toEqual([1, 2, 3]);
    expect(maxActiveWorkers).toBe(1);
  });

  it("keeps the first queued record for a duplicate student and question", async () => {
    const seen: Submission[] = [];
    const first = makeSubmission(1, 1n);
    const duplicate = {
      ...makeSubmission(2, 2n),
      studentId: first.studentId,
    };
    const queue = new SubmissionQueue((submission) => {
      seen.push(submission);
    });

    queue.enqueue(first);
    queue.enqueue(duplicate);
    await queue.drain(1);

    expect(seen).toEqual([first]);
  });

  it("uses the smaller sequence as the tie-breaker for equal judgment times", () => {
    const server = createTestServer();
    servers.push(server);
    const activityId = seedActivity(server.database);
    const repositories = createRepositories(server.database);
    const tiedLater = makeSubmission(12, 1000n);
    const tiedEarlier = makeSubmission(11, 1000n);
    tiedLater.activityId = activityId;
    tiedEarlier.activityId = activityId;
    repositories.submission.create(tiedLater);
    repositories.submission.create(tiedEarlier);

    const ranking = new RankingService(repositories.submission);
    const winner = ranking.confirmQuestion(activityId, 1);

    expect(winner?.sequence).toBe(11);
    expect(
      repositories.submission.listForQuestion(activityId, 1).map((value) => ({
        sequence: value.sequence,
        confirmedWinner: value.confirmedWinner,
      })),
    ).toEqual([
      { sequence: 11, confirmedWinner: true },
      { sequence: 12, confirmedWinner: false },
    ]);
  });
});
