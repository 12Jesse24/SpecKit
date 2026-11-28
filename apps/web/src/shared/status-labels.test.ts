import { describe, expect, it } from "vitest";
import {
  activityStageLabel,
  questionStateLabel,
  submissionStateLabel,
} from "./status-labels.js";

describe("Traditional Chinese status labels", () => {
  it("translates activity stages", () => {
    expect(activityStageLabel("Preparing")).toBe("準備中");
    expect(activityStageLabel("Running")).toBe("進行中");
    expect(activityStageLabel("Settled")).toBe("已結算");
  });

  it("translates question states", () => {
    expect(questionStateLabel("Closed")).toBe("尚未開放");
    expect(questionStateLabel("Open")).toBe("搶答中");
  });

  it("translates student submission states", () => {
    expect(submissionStateLabel("Queued")).toBe("已送出");
    expect(submissionStateLabel("Submitted")).toBe("已送出");
    expect(submissionStateLabel("Closed")).toBe("已截止");
    expect(submissionStateLabel("Invalid")).toBe("未計入");
  });
});
