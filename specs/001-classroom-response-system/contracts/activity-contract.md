# Activity Contract

This contract defines planned HTTP and Socket.IO boundaries for the local
Express/Socket.IO application. Exact payload schemas and validation errors are
finalized during implementation; behavior here follows [spec.md](../spec.md).

## HTTP Operations

### Import Guided Notes

- `POST /api/guided-notes/import`
- **Input**: Google spreadsheet identifier and the supported template selection or
  auto-detection request. Google API credentials are loaded from `.env`, never from
  the request body.
- **Supported templates**: Single-question; question-set-plus-single-question.
- **Server behavior**:
  1. Read the original Google Sheet.
  2. Identify numbered question entries and markers such as `{{ANSWER:Q12}}`.
  3. Validate that question numbers are unique, complete, and match the Guided Notes
     question count.
  4. Return the detected question list and marker-to-question mapping.
- **Success**: Imported Guided Notes metadata and numbered questions.
- **Errors**: Access denied, unsupported template, invalid/missing/duplicate
  question numbers, count mismatch, missing/ambiguous answer marker, or Sheets API
  failure. Import errors MUST be explicit.
- Cell coordinates MUST NOT be a fixed template mapping or be used in place of
  marker discovery.

### Create and Manage an Activity

- `POST /api/activities`: create a Preparing activity from imported Guided Notes,
  assign an invite code, and define the available group choices.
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
- **Input**: No caller-supplied cell addresses. The server uses the source Sheet
  identifier and question-numbered markers captured during import.
- **Server behavior**:
  1. Resolve each answer marker in the original Google Sheet by its marker text.
  2. Select the winning group's accepted answer for each question.
  3. Replace each uniquely matched winner marker with its answer.
  4. Leave unanswered and non-winning question markers unchanged.
- **Success**: Write-back summary listing updated question numbers.
- **Errors**: Activity has not ended, missing or ambiguous marker, permission
  failure, or Sheets API write error. Unanswered questions are skipped and left
  unchanged. Do not write to a guessed or hard-coded cell.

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

- Import and write-back use the original Google spreadsheet identifier.
- Find answer cells using question-numbered marker text such as
  `{{ANSWER:Q12}}`; do not store a fixed coordinate mapping as the location rule.
- The single-question and question-set-plus-single-question templates are supported.
- Google API credentials are read from `.env`, which must be excluded by
  `.gitignore`.
- PDF/Word processing, OCR, local file uploads, and document export are not
  supported.

