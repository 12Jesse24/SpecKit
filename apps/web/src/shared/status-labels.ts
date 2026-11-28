import type {
  ActivityStage,
  QuestionState,
  SubmissionState,
} from "@classroom/shared";

const activityStageLabels: Record<ActivityStage, string> = {
  Preparing: "準備中",
  Running: "進行中",
  Settled: "已結算",
};

const questionStateLabels: Record<QuestionState, string> = {
  Closed: "尚未開放",
  Open: "搶答中",
};

const submissionStateLabels: Record<SubmissionState, string> = {
  Queued: "已送出",
  Submitted: "已送出",
  Closed: "已截止",
  Invalid: "未計入",
};

export function activityStageLabel(stage: ActivityStage): string {
  return activityStageLabels[stage];
}

export function questionStateLabel(state: QuestionState): string {
  return questionStateLabels[state];
}

export function submissionStateLabel(state: SubmissionState): string {
  return submissionStateLabels[state];
}
