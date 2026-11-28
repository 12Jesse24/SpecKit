# Activity Contract

This contract defines planned HTTP and Socket.IO boundaries for the local
Express/Socket.IO application. Exact payload schemas and validation errors are
finalized during implementation; behavior here follows [spec.md](../spec.md).

## Guided Notes Location Contract

The spreadsheet is scanned across all worksheets. Worksheet names, header rows,
and column coordinates are discovered from the current Sheet contents and are never
hard-coded.

```text
AnswerLocation {
  questionNumber: number
  subIndex: number | null
  sheetName: string
  row: number
  column: number
  isMerged: boolean
  placeholderText: string | null
}
```

- A header row contains both 「題號」 and 「作答」; their positions identify the
  question-number and answer columns.
- In the observed example those headers are at B4 and G4. This is descriptive only;
  the import and write-back paths MUST discover current positions by scanning.
- A numeric value in the question-number column starts a question. The question
  includes following rows up to (but not including) the next numeric question number.
- Each row in that range with text in the question-content cells between the
  discovered question-number and answer columns creates an `AnswerLocation` for its
  「作答」 cell.
- If an answer cell is merged, its `row` and `column` resolve to the merged range's
  top-left cell and `isMerged` is true.
- In the single-question template, `subIndex` and `placeholderText` are null.
- A question-set location retains its subquestion index and placeholder text such
  as 「（1）」. When question-set support exists, write-back preserves that text and
  appends the answer (for example, 「（1）CPU」).

## HTTP Operations

### Import Guided Notes

- `POST /api/guided-notes/import`
- **Input**: Google spreadsheet identifier, optional template selection, activity
  question numbers, and optional prompt text. Google API credentials are loaded from
  `.env`, never from the request body.
- **Supported in this release**: Single-question template.
- **Server behavior**:
  1. Read all worksheets and merged-range metadata from the original spreadsheet.
  2. Scan all worksheets for header rows containing both 「題號」 and 「作答」.
  3. If no header is found, fail with a specific missing-header error.
  4. Derive worksheet name and question/answer columns from the matching header;
     do not use fixed sheet names or coordinates.
  5. Treat numeric question-number cells as question starts. Within each question's
     rows, use text-bearing question-content rows to discover answer locations.
  6. Derive question numbers and count from the scan. Validate they are unique and
     continuous and match the supplied activity question numbers/count. Prompt text
     is optional.
  7. Resolve answer-cell merges to their top-left row/column.
  8. Detect a question-set layout when a question number spans multiple subquestion
     rows, the question-number cell is vertically merged, or answer cells contain
     subquestion labels such as 「（1）」.
- **Question-set handling**: If a question-set template is detected before it is
  supported, reject import with the explicit message 「題組範本尚未支援」. Do not
  create a writable activity and do not write answers.
- **Success**: Imported single-question Guided Notes, scanned question list, and
  dynamically discovered `AnswerLocation` records.
- **Errors**: Access denied, unsupported template, missing/ambiguous header,
  duplicate/non-consecutive question numbers, question number/count mismatch,
  question-set-not-supported, or Sheets API failure. Import errors MUST identify
  the reason, and question-set rejection MUST use the explicit message above.
- No placeholder is required for import or location discovery.

### Create and Manage an Activity

- `POST /api/activities`: create a Preparing activity from imported single-question
  Guided Notes, assign an invite code, and define the available group choices.
- `GET /api/activities/:activityId`: return teacher-authorized activity state,
  question states, group choices, and submission/results data appropriate to the
  activity stage.
- `POST /api/activities/:activityId/stage`: teacher starts or ends the activity.
- **Stages**: `Preparing`, `Running`, `Ended`.
- **Success**: Updated persisted stage and current activity data.
- **Errors**: Invalid transition, unauthorized teacher, invalid activity, or
  persistence failure.
- Pause/resume, semester retention, audit events, and persisted activity snapshots
  are not supported.

### Open or Close a Question

- `PUT /api/activities/:activityId/questions/:questionNumber/state`
- **Input**: Teacher request to set state to `Open` or `Closed`.
- Every question starts `Closed`. The teacher manually opens and closes it.
- **Success**: Committed question state.
- **Errors**: Unauthorized teacher, unknown question/activity, invalid state, or
  activity already Ended.
- Submission eligibility checks and question state changes are serialized through
  SQLite transactions. A submission committed before a close remains accepted; a
  submission checked after close is rejected.
- A committed state change is broadcast as `question:state-changed`.

### Join and Choose a Group

- `POST /api/activities/join`
- **Input**: Invite code, display name, and selected group identifier/name.
- **Success**: Joined participant identity, selected group, available question
  states, and the caller's permitted activity data.
- **Errors**: Invalid invite code, blank display name, invalid group choice, or
  activity not accepting participants.
- No preloaded student roster or preassigned student-to-group match is required.

### Submit an Answer

- `POST /api/activities/:activityId/questions/:questionNumber/submissions`
- **Input**: Answer text and joined participant context. Group identity is resolved
  from the participant's activity membership, not trusted as an arbitrary
  client-supplied group.
- **Server behavior**:
  1. Begin an SQLite transaction.
  2. Verify the activity is `Running`, the question is `Open`, and the participant
     has joined a group in this activity.
  3. Reject if this group already has an accepted answer for the question.
  4. Insert this group's answer.
  5. If no winner is assigned for the question, assign this submission as winner
     within the same transaction.
  6. Commit, then notify the teacher and the submitting group.
- **Success**: Accepted status for the submitting group. Teacher event data includes
  the answer and winner status; the student's response includes only its own group's
  status and does not reveal competitor answers or winner identity.
- **Errors**: Activity/question not open, invalid participant/group, duplicate
  group answer, or transaction failure. Rejections MUST be explicit and MUST NOT
  look successful.
- **SQLite invariants**: Unique accepted `(group_id, question_id)` and at most one
  winning submission per question. Both transaction and database constraints are
  required; client timestamps or in-memory locks are not authoritative.
- The winner is the first accepted group submission by server transaction order.
  No teacher correctness assessment is involved.

### View Results

- `GET /api/activities/:activityId/results`
- **Success**: Accepted answers and winning group per question after the activity
  ends.
- **Errors**: Unauthorized teacher, unknown activity, or activity not ended when
  requested by a student.
- Before end, students can retrieve only their own group's status/answer; no other
  group's answer content or winner identity is returned.

### Write Winning Answers to the Original Sheet

- `POST /api/activities/:activityId/guided-notes/write-back`
- **Input**: No caller-supplied sheet name or row/column coordinates.
- **Server behavior**:
  1. Confirm this activity was imported from the supported single-question template.
     If a question-set template is detected, return 「題組範本尚未支援」 and make
     no writes.
  2. Rescan every worksheet for the 「題號」 / 「作答」 header, derive current
     columns, and match numeric question rows to their winners.
  3. Resolve merged answer cells to their current merged range's top-left cell.
  4. Write the winning answer directly into the blank answer cell. For any future
     supported subquestion location with non-empty `placeholderText`, preserve the
     placeholder and append the answer.
  5. Send writes using Google Sheets `RAW` input mode so formula-like answer text is
     treated as literal data.
- **Success**: Write-back summary listing updated question numbers.
- **Errors**: Activity has not ended, unsupported question-set template, missing or
  ambiguous header/question location, permission failure, or Sheets API write error.
  Unanswered questions are skipped and left unchanged. Never write to a guessed or
  hard-coded coordinate.

## Socket.IO Events

| Direction | Event | Data purpose | Audience/privacy |
|---|---|---|---|
| Client → Server | `activity:join` | Join after invite-code and group validation | Server validates activity, invite code, display name, and selected group |
| Client → Server | `teacher:activity-stage` | Request start or end | Authorized teacher only; server persists before broadcast |
| Client → Server | `teacher:question-state` | Request `Open` or `Closed` | Authorized teacher only; questions initially Closed |
| Server → Client | `activity:stage-changed` | Committed activity stage | All joined participants |
| Server → Client | `question:state-changed` | Committed question state | All joined participants |
| Server → Teacher | `teacher:submission-received` | New accepted answer, group, question, winner status | Teacher only; emitted after SQLite commit |
| Server → Submitting group | `group:submission-status` | Accepted status for that group's answer | Members of submitting group only; no other group answer or winner identity |
| Server → Client | `results:available` | Final result notification/data | After activity end; student results may contain all groups' answers |
| Server → Requester | `operation:error` | Actionable failure code/message | Requesting client only |

Clients MUST NOT publish authoritative stage, group, acceptance, or winner state.
Socket.IO commands use the same server-side validation and SQLite transaction rules
as HTTP. The server broadcasts stage changes to all participants. A teacher sees
every new accepted answer live, while students do not see competitor answer content
or winner identity until the activity ends.

## Google Sheets Boundaries

- Import and write-back use the original spreadsheet identifier and scan every
  worksheet; worksheet names are not fixed.
- Discover the question/answer columns from the 「題號」 / 「作答」 header and rows
  from numeric question starts and text-bearing question-content rows.
- Single-question template is supported. A question-set template MUST fail with
  「題組範本尚未支援」 and MUST NOT be written.
- The `AnswerLocation` model supports multiple locations per question and records
  question number, subIndex, sheetName, row, column, merged status, and placeholder
  text for future question-set support.
- For a future supported subquestion, preserve its label such as 「（1）」 and append
  the answer after it. In this release, no question-set answer is written.
- Use `RAW` input mode for writes.
- Google API credentials are read from `.env`, which must be excluded by
  `.gitignore`.
- PDF/Word processing, OCR, local file uploads, and document export are not
  supported.

