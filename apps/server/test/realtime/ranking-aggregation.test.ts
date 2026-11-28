import { afterEach, describe, expect, it, vi } from "vitest";
import {
  RankingAggregator,
  type TeacherRankingRow,
} from "../../src/realtime/ranking-aggregator.js";

const firstRow: TeacherRankingRow = {
  questionNumber: 1,
  rank: 1,
  studentId: "S001",
  groupName: "G1",
  answerText: "first answer",
  provisionalWinner: true,
  confirmedWinner: false,
};

describe("teacher ranking aggregation", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("publishes snapshots every 300 ms rather than on each submission", async () => {
    vi.useFakeTimers();
    const readRows = vi.fn(() => [firstRow]);
    const publish = vi.fn();
    const aggregator = new RankingAggregator(readRows, publish);
    aggregator.start();

    expect(publish).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(299);
    expect(publish).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenLastCalledWith([firstRow]);

    await vi.advanceTimersByTimeAsync(300);
    expect(publish).toHaveBeenCalledTimes(2);
    expect(readRows).toHaveBeenCalledTimes(2);

    aggregator.stop();
    await vi.advanceTimersByTimeAsync(600);
    expect(publish).toHaveBeenCalledTimes(2);
  });
});
