export type ActivityStage = "Preparing" | "Running" | "Settled";
export type QuestionState = "Closed" | "Open";
export type SubmissionState = "Queued" | "Submitted" | "Closed" | "Invalid";
export type QueueState = "Pending" | "Processing" | "Done";
export type WriteBackState = "Queued" | "Writing" | "Completed" | "Failed";

export interface Activity {
  id: string;
  name: string;
  stage: ActivityStage;
  createdAt: string;
  startedAt: string | null;
  settledAt: string | null;
}

export interface Question {
  id: string;
  activityId: string;
  questionNumber: number;
  prompt: string | null;
  order: number;
  state: QuestionState;
  stateChangedAt: string | null;
}

export interface Student {
  studentId: string;
  groupName: string;
  activityId: string;
}

export interface AnswerLocation {
  questionNumber: number;
  subIndex: number | null;
  sheetName: string;
  row: number;
  column: number;
  isMerged: boolean;
  placeholderText: string | null;
}

export interface Submission {
  id: string;
  activityId: string;
  questionNumber: number;
  studentId: string;
  groupName: string;
  answerText: string;
  receivedAtNs: bigint;
  sequence: number;
  judgedAtNs: bigint;
  acceptedState: SubmissionState;
  invalidReason: string | null;
  provisionalWinner: boolean;
  confirmedWinner: boolean;
}

export interface StudentSubmissionStatus {
  questionNumber: number;
  answerText: string;
  acceptedState: SubmissionState;
  invalidReason: string | null;
  locked: true;
}

export interface SubmissionReceiptResult extends StudentSubmissionStatus {
  message: string;
}

export interface TeacherRankingRow {
  questionNumber: number;
  rank: number;
  studentId: string;
  groupName: string;
  answerText: string;
  provisionalWinner: boolean;
  confirmedWinner: boolean;
}

export interface SettlementWinner {
  questionNumber: number;
  studentId: string | null;
  groupName: string | null;
}

export interface SettlementSnapshot {
  activity: Activity;
  winners: SettlementWinner[];
}

export interface SettlementAvailable {
  activityStage: "Settled";
  winners: SettlementWinner[];
  ownGroupWins: Array<{ questionNumber: number; won: boolean }> | null;
}

export interface SubmissionQueueEntry {
  sequence: number;
  submissionId: string;
  status: QueueState;
  acceptedAt: string;
}

export interface WriteBackJob {
  id: string;
  activityId: string;
  status: WriteBackState;
  startedAt: string | null;
  completedAt: string | null;
  lastError: string | null;
  attemptCount: number;
  nextAttemptAt: string | null;
}

export interface ReconnectState {
  studentId: string;
  groupName: string;
  activityStage: ActivityStage;
  questionStates: Array<Pick<Question, "questionNumber" | "state">>;
  ownSubmissions: Array<
    Pick<
      Submission,
      | "questionNumber"
      | "answerText"
      | "acceptedState"
      | "invalidReason"
      | "confirmedWinner"
    >
  >;
}
