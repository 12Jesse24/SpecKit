# Data Model

This model describes persistent and runtime concepts; it does not prescribe ORM classes.

## Teacher

- `id`: Identifier
- `username`: string; sourced from `.env` `TEACHER_USERNAME`, not stored from client input
- Relationships: Owns the one current activity and controls settlement/write-back.

## Student

- `studentId`: normalized identifier; trim whitespace and uppercase
- `groupName`: normalized uppercase group text
- Relationships: Belongs to the one current activity and owns submissions keyed by
  `(studentId, questionNumber)`.
- Reconnect: Same normalized `studentId` retains submissions and locked state.
  A different normalized `groupName` is rejected and cannot replace the original group.

## Activity

- Fields: `id`, `name`, `stage`, `createdAt`, `startedAt`, `settledAt`
- Stage: only `Preparing`, `Running`, `Settled`
- Relationships: Has one Guided Notes source and the current question set.
- There is only one current activity. Importing a Guided Notes workbook creates a new
  activity after the teacher confirms removal of existing records.
- Not modeled: invite code, preloaded roster, group list entity, audit log,
  semester-retention metadata, or activity snapshots.

## Question

- Fields: `id`, `activityId`, `questionNumber`, optional `prompt`, `order`,
  `state`, `stateChangedAt`
- State: only `Closed`, `Open`; initial state is `Closed`.
- Transitions: Teacher manually changes `Closed ↔ Open`; opening/closing affects only
  the selected question. No automatic timer is required by core scope.
- Relationships: Has one or more `AnswerLocation` records and submissions.

## AnswerLocation

- Fields:
  - `questionNumber`: numeric question number
  - `subIndex`: optional subquestion index; null for single-question row
  - `sheetName`: dynamically discovered worksheet name
  - `row`: dynamically discovered one-based row
  - `column`: dynamically discovered one-based column
  - `isMerged`: whether the answer range is merged
  - `placeholderText`: existing placeholder/label text; null for blank answer cells
- Scan: Find all worksheets containing a row with both `題號` and `作答`.
- Cardinality: One location for a supported single-question row; multiple locations
  remain allowed for future question-set support.
- A merged answer writes to the merged range top-left. Write-back always rescans and
  uses RAW input mode. No stored coordinate or worksheet name replaces a fresh scan.
- Placeholder text may be retained and appended only for a later-supported question-set;
  current question-set import is rejected.

## Submission

- Fields:
  - `id`
  - `activityId`
  - `questionNumber`
  - `studentId`
  - `groupName`
  - `answerText`
  - `receivedAtNs`: nanosecond server receive timestamp captured before awaits
  - `sequence`: monotonic receipt sequence; must not repeat
  - `judgedAtNs`: server judgment timestamp; core mode equals `receivedAtNs`
  - `acceptedState`: `Queued`, `Submitted`, `Closed`, `Invalid`
  - `invalidReason`: required only for invalid submissions
  - `provisionalWinner`: derived for Running views
  - `confirmedWinner`: assigned only after settlement
- Unique key: `(studentId, questionNumber)` per current activity.
- The first received valid record for the key is retained; duplicate submissions are ignored.
- Same-group and different-group members may each submit independently.
- Same judged time is ordered by lower `sequence`.
- Student-facing state is only that student's `Submitted`, `Closed`, `Invalid` or locked state.
  Other student answers and other group answers are excluded until settlement.

## SubmissionQueue

- Fields: sequence, submissionId or payload, status, acceptedAt
- Runtime: a single worker consumes in increasing sequence order.
- Core queue entry capture occurs before any await.
- Duplicate key entries are ignored.
- Core judgment: `judgedAtNs = receivedAtNs`, no delay.
- Optional fairness delay is excluded until F-23 is confirmed.

## Ranking

- Fields: questionNumber, studentId, groupName, rank, answerText,
  receivedAtMilliseconds, judgedAtMilliseconds, sequence, status
- While activity is Running and a question is open/settled in progress:
  rank is provisional.
- After the teacher closes or settles a question:
  stop receipt, drain the queue, then set confirmed first.
- Millisecond fields are display projections of nanosecond server values.

## Settlement

- Fields: `activityId`, `stage`, `settledAt`, `settledBy`
- Teacher settlement:
  1. Automatically close every open question.
  2. Stop receipt.
  3. Drain the queue.
  4. Confirm each question's first record.
  5. Reveal student-facing first-name and own-group result.

## WriteBackJob

- Fields: `id`, `activityId`, `status`, `startedAt`, `completedAt`, `lastError`,
  `attemptCount`, `nextAttemptAt`
- Status: `Queued`, `Writing`, `Completed`, `Failed`
- Trigger: only after settlement.
- Batch operation: Google Sheets `spreadsheets.values.batchUpdate`.
- Retry: up to 3 attempts with increasing delay.
- Source locations are recalculated by scan; no fixed cell or worksheet name is persisted
  as the authoritative write target.

## ReconnectState

- Fields: `studentId`, `groupName`, `activityStage`, `questionStates`, `ownSubmissions`
- Reconnect returns server-restored stage and lock state for the student.
