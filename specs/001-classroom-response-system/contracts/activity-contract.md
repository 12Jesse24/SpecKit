# Activity Contract

This contract defines the planned HTTP and Socket.IO boundaries for the local application.

## Authentication

### Teacher Login

- `POST /api/auth/teacher/login`
- Credentials come from `TEACHER_USERNAME` and `TEACHER_PASSWORD` in `.env`.
- The values must not be hard-coded or included in source/repository files.
- Success creates an authenticated teacher session.
- Every teacher HTTP route and teacher Socket.IO event rejects unauthenticated requests.

## Current Activity

There is exactly one current activity. There is no invite code or student group list.

### Guided Notes Import

- `POST /api/guided-notes/import`
- Teacher authentication required.
- Input: original Google spreadsheet identifier only; no fixed sheet name or coordinates.
- Import scans every worksheet for `題號` / `作答`.
- A new import creates Preparing activity data.
- If current activity records exist, the API/UI first asks for confirmation and, after
  confirmation, clears previous submissions, rankings and write-back state.
- Question numbers and count come from the scan.
- Missing header, duplicate/non-consecutive numbers or count mismatch returns an explicit error.
- Question-set layout returns `題組範本尚未支援` and does not create/overwrite an activity.

### Activity Stage

- `POST /api/activities/start`
- `POST /api/activities/settle`
- Stages: `Preparing`, `Running`, `Settled`.
- Teacher-only.
- Start changes Preparing to Running.
- Settle closes open questions, stops receipt, drains the queue and confirms winners.

## Student Login and Reconnect

- `POST /api/students/login`
- Input: `studentId`, `groupName`.
- Trim and uppercase both values.
- Same student ID with the same group: reconnect and return server-restored state.
- Same student ID with a different group: reject and do not change original group.
- Unknown/blank student ID or group text: explicit validation error.
- If no question is Open, return `等待老師發布題目`.

## Question State

- `PUT /api/activities/questions/:questionNumber/state`
- Input: `Open` or `Closed`.
- Teacher-only.
- Only the selected question changes.
- All questions start Closed.
- Every committed question-state change is synchronized to users.
- F-21: `PUT /api/activities/questions/:questionNumber/countdown` selects
  `Unlimited`, `30`, `60`, `120`, `180`, or `Custom` seconds for that question; `Custom`
  input includes `customSeconds` from 1 through 3600. The route is teacher-only; the teacher
  sets the value before opening the question.
- On opening, the server records `Question.openedAtNs`; timed questions also receive
  `Question.deadlineAtNs`. Timer state is server-authoritative and synchronized to teacher and
  student views. `Unlimited` has no deadline.
- Expiry closes only that question and runs the existing stop-receipt, queue-drain and winner
  confirmation path; it does not settle the activity. Manual close cancels the timer, reopening
  starts the full duration, and reconnect uses server timestamps to restore remaining time.

## Submit

- `POST /api/activities/questions/:questionNumber/submissions`
- Input: normalized student context and answer text.
- The server resolves group and participant identity; clients do not supply authority data.

Receive path:

1. Before the first await, capture `receivedAtNs = process.hrtime.bigint()` and increment
   a process sequence.
2. If the question is Closed, return `已截止`; do not queue.
3. If Open, enqueue the submission and return `已送出`.
4. Duplicate `(studentId, questionNumber)` is handled as an already-known request and is
   idempotent. The original valid record remains authoritative.

No student receives rank, received position or winner identity in the submit response.
`傳送中` is client UI state. `已送出` and `已截止` are explicit server states.

## Queue and Ranking

- A single worker processes entries by increasing sequence.
- It ignores duplicate student+question entries.
- Core `judgedAtNs = receivedAtNs`; optional fairness delay is out of core scope.
- Sort first by judged nanoseconds; for equal times, lower sequence first.
- Student-facing background invalidation returns `未計入：<reason>` and permanently locks that
  student/question.
- Running rank is provisional. Close/settlement stops receipt and drains before confirmation.

## Privacy and Results

- Before settlement, a student receives only its own submitted/closed/invalid/locked state.
- No student event contains other students' answers or other groups' answers.
- Settlement broadcasts that all questions are Settled.
- Student results list every confirmed question winner as `學號・組別`.
- Student results also indicate whether the caller's group won that question.
- Teacher receives rank, student ID, group and answer.

## Realtime Aggregation

Socket.IO stage and result events:

| Direction | Event | Data |
|---|---|---|
| Client → Server | `teacher:login` | Authenticated session/token context |
| Client → Server | `student:login` | studentId, groupName |
| Client → Server | `teacher:question-state` | questionNumber, Open/Closed |
| Client → Server | `student:submit` | questionNumber, answerText |
| Server → Client | `activity:stage-changed` | Preparing/Running/Settled |
| Server → Client | `question:state-changed` | questionNumber, Closed/Open |
| Server → Student | `student:submission-status` | own Submitted/Closed/Invalid and lock state |
| Server → Teacher | `teacher:ranking` | aggregated rank rows at 300 ms intervals |
| Server → Client | `settlement:available` | confirmed winners and own-group status |
| Server → Requester | `operation:error` | explicit reason |
| Server → Client | `question:countdown-changed` | questionNumber, countdown mode, `Question.openedAtNs`, `Question.deadlineAtNs` |
| Server → Teacher | `teacher:scoreboard` | derived group scores from confirmed winners |

Reconnect returns server-restored activity stage, question states and the caller's
submitted answer/lock state. Each question state includes its countdown mode,
`Question.openedAtNs` and `Question.deadlineAtNs` so the client can restore remaining time.

## Approved Optional Contracts

### Draft Preservation (F-28)

- The client retains the current student's unsent `AnswerDraft` when processing updates caused
  by another student's submission.
- No other student's answer or identity is added to student-facing events.
- Draft state exists only in the current student page; it is not persisted on the server or in
  `localStorage`. Reloads and cross-device use do not preserve it.

### CSV Export (F-25)

- `GET /api/activities/export.csv` is available only after settlement and requires teacher
  authentication.
- The CSV has one row per saved answer, sorted by question number and then sequence. It uses
  UTF-8 with BOM, comma delimiters, and standard CSV quoting. Column names and order are exactly:
  `題號`, `流水號`, `收件時間（毫秒）`, `學號`, `組別`, `答案`, `延遲`, `判定時間`,
  `順位`, `是否第一名／駁回`.
- Times are milliseconds elapsed since the question opened; delay is `0`. The final column is
  `第一名` or `否` only; no `駁回` value or F-24 teacher-review behavior is included.
- In the CSV output only, prefix answer values beginning with `=`, `+`, `-`, or `@` with a
  single quote to prevent spreadsheet formula interpretation.

### Group Scoreboard (F-22)

- `teacher:scoreboard` contains derived group scores calculated only from confirmed winners.
- Each confirmed first place adds one point; only teachers receive the scoreboard. Update when
  a first place is confirmed, and assign equal rank to tied groups.

## Teacher Settlement

- `POST /api/activities/settle`
- Server:
  1. Close all Open questions.
  2. Reject any later receipt.
  3. Drain queue.
  4. Confirm ranking.
  5. Update `Activity.stage` to `Settled`.
  6. Broadcast settlement.

## Write-back

- `POST /api/activities/write-back`
- Teacher-only and settlement-completed only.
- Rescan every worksheet for `題號` / `作答`; do not accept caller coordinates.
- Resolve merged ranges to top-left.
- Preserve placeholder text where applicable; in the core single-question template blank
  answer cells receive the winner answer directly.
- Batch update with `spreadsheets.values.batchUpdate`, `RAW`.
- Queue state: `Writing`, `Completed`, `Failed`.
- Execute at most 3 total attempts:
  1. Attempt 1 is the initial write.
  2. Attempt 2 is the first retry.
  3. Attempt 3 is the second retry.
- `WriteBackJob.attemptCount` records executed attempts.
- Retry delay increases between attempts.
- After 3 failed attempts set `WriteBackJob.status = Failed`.
- Unanswered questions remain unchanged.

## Google Sheets and Security Boundaries

- Credentials are loaded from `.env`.
- `credentials.json`, service-account key files, `.env` and `secrets/` are not committed.
- No fixed sheet name or cell coordinate is authoritative.
- PDF/Word/OCR and local document upload are not supported.
