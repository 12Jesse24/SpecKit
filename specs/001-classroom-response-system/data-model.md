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
  `state`, `stateChangedAt`, `countdownMode`, optional `customSeconds`,
  optional `openedAtNs`, optional `deadlineAtNs`
- State: only `Closed`, `Open`; initial state is `Closed`.
- Transitions: Teacher manually changes `Closed ↔ Open`; opening/closing affects only
  the selected question. No automatic timer is required by core scope.
- F-21 countdown choices: `Unlimited`, `30`, `60`, `120`, `180`, or `Custom` seconds.
  `customSeconds` is an integer from 1 through 3600 when mode is `Custom`. `openedAtNs` records
  each opening using server monotonic time and is the start of that question's countdown and
  CSV elapsed-time origin. `deadlineAtNs` is server monotonic time; it is absent for `Unlimited`.
  Manual close cancels the timer, reopening resets `openedAtNs` and starts the full duration
  again, and expiry closes the question without settling the activity.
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

## WriteBackJob

- Fields: `id`, `activityId`, `status`, `startedAt`, `completedAt`, `lastError`,
  `attemptCount`, `nextAttemptAt`
- Status: `Queued`, `Writing`, `Completed`, `Failed`
- Trigger: only after settlement.
- Batch operation: Google Sheets `spreadsheets.values.batchUpdate`.
- Retry: exactly at most 3 total attempts. Attempt 1 is the initial write,
  Attempt 2 is the first retry, and Attempt 3 is the second retry.
- `attemptCount` is the number of attempts already executed.
- After all 3 attempts fail, set `WriteBackJob.status = Failed`.
- Retry delay increases between attempts.
- Source locations are recalculated by scan; no fixed cell or worksheet name is persisted
  as the authoritative write target.

## ReconnectState

- Fields: `studentId`, `groupName`, `activityStage`, `questionStates`, `ownSubmissions`
- Reconnect returns server-restored stage and lock state for the student.
- With F-21 enabled, `questionStates` also restores each question's countdown configuration
  plus `Question.openedAtNs` and `Question.deadlineAtNs` so remaining time is correct after
  page refresh.

## Approved Optional Feature Projections

These are runtime or derived views, not new persistent entities unless a later confirmed
design requires persistence.

### AnswerDraft (F-28)

- Fields: `studentId`, `questionNumber`, `answerText`
- State exists only in the current student's frontend page while it remains open.
- Other students' submissions and server-pushed updates must not clear or overwrite it.
- Do not persist it in `localStorage`, on the server, or across page reloads/devices.

### GroupScore (F-22)

- Derived fields: `groupName`, `score`, `rank`
- Each `Submission.confirmedWinner` adds one point; provisional winners do not contribute.
- Update the score when a first place is confirmed. Groups with equal scores share the same rank.
- Only the teacher can view the scoreboard.
- The current single-question model uses `Question.questionNumber` as its scoring unit. Mapping
  future question-set entries to one shared unit remains outside unapproved F-20.

### CsvExportRow (F-25)

- One derived row per exported answer, with the exact function-table columns in this order:
  `題號`, `流水號`, `收件時間（毫秒）`, `學號`, `組別`, `答案`, `延遲`, `判定時間`,
  `順位`, `是否第一名／駁回`.
- Values are projected from the corresponding `Question` and `Submission` fields.
- Download is available only to an authenticated teacher after settlement. Rows sort by
  `questionNumber`, then `sequence`.
- Format is UTF-8 with BOM, comma-delimited, with standard CSV quoting. For exported `answerText`
  only, prefix values beginning with `=`, `+`, `-`, or `@` with a single quote.
- `receivedAtMilliseconds` is
  `(Submission.receivedAtNs - Question.openedAtNs) / 1,000,000`;
  `judgedAtMilliseconds` is `(Submission.judgedAtNs - Question.openedAtNs) / 1,000,000`.
  `delay` is always `0`; the final column is `第一名` or `否`, never `駁回`.
