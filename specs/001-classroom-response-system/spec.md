# Feature Specification: Classroom Guided Notes Quick Response

**Feature Branch**: `001-classroom-response-system`  
**Created**: 2026-11-26  
**Status**: Draft

## Summary

A teacher imports a Google Sheets Guided Notes file, whose question table has
「題號」 and 「作答」 headers. The teacher opens and closes numbered questions,
starts and ends a group quick-response activity, views submissions, and writes the
winning answers back to the original Sheet. Students join with an invite code and
display name, choose a group, and submit one answer per question for that group. The
first accepted group submission wins each question. Students cannot see other groups'
answers before the activity ends; the teacher sees new submissions in real time.

## Users and Scope

- **Teacher**: Imports Guided Notes, creates and controls an activity, views
  submissions and results, and writes winning answers to the source Sheet.
- **Student**: Joins with an invite code and display name, chooses a group, submits
  group answers, and views results after the activity ends.
- The activity and synchronized stages are demonstrated locally. Live updates
  between clients use the local application; no cloud-hosted activity service is
  required.

### In scope

- Google Sheets Guided Notes import and writing winning answers to the original Sheet.
- Single-question Guided Notes import and dynamic answer-location discovery.
- Explicit rejection of the currently unsupported question-set template.
- Group answer submission, real-time teacher updates, and synchronized stages.
- React + Vite + TypeScript, Express, Socket.IO, and SQLite.

### Explicitly removed or changed from earlier artifacts

| Earlier scope or rule | Updated scope |
|---|---|
| PDF/Word import or export, document parsing, and OCR | Removed; Google Sheets Guided Notes only |
| Students matched against a preloaded roster or assigned group | Removed; join by invite code and display name, then choose a group |
| Teacher decides correctness by reviewing submissions | Removed; the earliest accepted group submission is the winner |
| Semester-long retention, audit events, and persisted activity snapshots | Removed |
| Required question-specific answer-cell placeholder | Removed; locate answers from scanned table headers and question rows |

## Guided Notes Table Format

- Scan every worksheet in the spreadsheet for a header row containing both 「題號」
  and 「作答」. Derive their columns from the matching header cells. Worksheet
  names, header rows, and columns MUST NOT be hard-coded.
- The observed example places the headers on row 4 in columns B and G. This is
  descriptive only; scanning, not these example positions, determines their
  locations.
- Numeric values in the discovered question-number column mark the start of a
  question. A question spans rows up to (but not including) the next numeric
  question number. Within that span, each row with text in the question-content
  cells between the discovered 「題號」 and 「作答」 columns is a question/subquestion
  row with an answer cell in the same row.
- The single-question template has one question-content row per question. Its
  answer cell is a blank merged range (such as G:H in the observed example); write
  to the dynamically discovered merged range's top-left cell.
- The question-set template can have multiple subquestion rows for one question.
  Its question number may be a vertically merged cell and each subquestion answer
  cell may contain a label such as 「（1）」 or 「（2）」.
- The core release supports the single-question template. If scanning detects a
  question-set/multiple-subquestion template and that functionality is unsupported,
  import MUST fail with the explicit message 「題組範本尚未支援」 and MUST NOT
  create a writable activity or write answers.
- Question numbers and question count are derived from the scan and must match the
  Guided Notes. Missing headers, duplicate or non-consecutive question numbers, or
  a question-count mismatch fail import with a specific reason.
- Teacher input for activity-question definition is limited to question numbers;
  prompt text is optional.
- The template does not require placeholders. For a supported blank answer cell,
  write the answer directly. In the retained question-set model, preserve an
  existing subquestion label in `placeholderText` and append the answer after it
  (for example, 「（1）CPU」) when that feature is supported.
- If an answer cell is merged, write to the top-left cell of its merged range.
- Write answer values using Google Sheets `RAW` input mode so text beginning with
  `=` is not interpreted as a formula.

## User Scenarios & Testing

### User Story 1 - Import Guided Notes and Prepare an Activity (P1)

A teacher imports a Google Sheets Guided Notes file and the system discovers
question numbers and answer cells from the table structure.

**Independent Test**: Import a valid single-question table and cases with missing
headers, duplicate or non-consecutive question numbers, a count mismatch, and a
question-set template.

**Acceptance Scenarios**:

1. **Given** the table is on any worksheet and has a row containing 「題號」 and
   「作答」, **When** the spreadsheet is scanned, **Then** the system discovers
   that header and its columns without fixed sheet names or coordinates.
2. **Given** numeric question values below the header, **When** the worksheet is
   scanned, **Then** each numeric row begins a question, and text-bearing question
   rows up to the next number provide that question's answer locations.
3. **Given** no matching header, duplicate/non-consecutive question numbers, or a
   count mismatch, **When** import validation runs, **Then** import fails with an
   explicit reason and no inconsistent activity is created.
4. **Given** an imported single-question Guided Notes file, **When** the teacher creates or confirms
   its activity questions, **Then** question numbers alone are sufficient and prompt
   text is optional.
5. **Given** an imported question-set template in the current release, **When** the
   system detects multiple subquestion rows for a question, **Then** it reports
   「題組範本尚未支援」 and performs no write-back.
6. **Given** the activity is prepared, **When** the teacher opens a question,
   **Then** it changes from Closed to Open; every question starts Closed.

### User Story 2 - Join and Choose a Group (P1)

A student joins the teacher's activity with its invite code and display name and
chooses one of the activity's groups.

**Independent Test**: Join with a valid invite code, choose a group, and verify an
invalid code is rejected without requiring a preloaded roster.

**Acceptance Scenarios**:

1. **Given** an activity is accepting participants, **When** a student submits its
   invite code and display name and chooses a group, **Then** the student joins that
   group.
2. **Given** an invalid invite code or missing display name/group selection,
   **When** the student attempts to join, **Then** the system rejects the request
   with a clear reason.
3. **Given** a student has joined, **When** the activity or question stage changes,
   **Then** the student's client receives the same current stage as other connected
   participants.

### User Story 3 - Submit Group Answers and Determine the Winner (P1)

A student submits an answer for the chosen group while the activity is running and
the question is open. The first accepted group submission wins the question.

**Independent Test**: Submit from two groups and submit twice for one group/question;
verify the first group wins, the duplicate is rejected, and another group's answer
does not replace the first submission.

**Acceptance Scenarios**:

1. **Given** an activity is Running and a question is Open, **When** a group submits,
   **Then** its first answer is accepted.
2. **Given** a group has already submitted to that question, **When** it submits
   again, **Then** the later submission is rejected and the original answer remains.
3. **Given** another group submits to the same question, **When** the first group
   has already submitted, **Then** the second group's first answer is also accepted,
   but only the earliest accepted group is the winner.
4. **Given** a question is Closed or the activity is not Running, **When** a student
   submits, **Then** the submission is rejected.
5. **Given** submissions are accepted, **When** they commit, **Then** the teacher
   sees each new submission and group status in real time.
6. **Given** an activity is still Running, **When** a student views it, **Then**
   that student cannot see another group's answer content.

### User Story 4 - End, View Results, and Write Back Winning Answers (P1)

The teacher ends the activity, participants see the results, and the teacher writes
winning answers to the original Guided Notes Sheet.

**Independent Test**: End an activity with submissions, verify result visibility,
write single-question answers back, and confirm source cells receive literal values.

**Acceptance Scenarios**:

1. **Given** the activity is Running, **When** the teacher ends it, **Then** all
   connected clients receive the Ended stage and no new answer is accepted.
2. **Given** the activity has ended, **When** a student views results, **Then** the
   results, including the winning group for each answered question, are visible.
3. **Given** a winning answer's target cell is merged, **When** the teacher writes
   answers back, **Then** the value is written to the merged range's top-left cell.
4. **Given** an answer cell is blank or merged, **When** its winning answer is
   written, **Then** the answer goes to the dynamically found cell or merged
   range's top-left cell using RAW input mode.
5. **Given** a question-set worksheet has subquestion labels, **When** it is
   imported by the current release, **Then** import fails with
   「題組範本尚未支援」 and no answer is written.

## Functional Requirements

- **FR-001**: The system MUST provide teacher and student roles.
- **FR-002**: The teacher MUST be able to import the single-question Google Sheets
  Guided Notes template. If the imported file is identified as a question-set
  template that is not supported, the system MUST reject it with the explicit
  message 「題組範本尚未支援」 and MUST NOT write answers.
- **FR-003**: The system MUST scan all worksheets for a header row containing
  「題號」 and 「作答」 and derive the worksheet name and both columns dynamically.
  It MUST NOT use fixed worksheet names or fixed cell coordinates.
- **FR-004**: A numeric question-number cell below a detected header MUST start a
  question. That question includes rows up to the next numeric question number;
  rows with text in the question-content area identify question/subquestion answer
  locations in the same row.
- **FR-005**: The system MUST derive question count and numbers from the scan.
  Missing headers, duplicate or non-consecutive question numbers, and a question
  count mismatch MUST fail import with an explicit reason.
- **FR-006**: Question numbers alone MUST be sufficient to define activity
  questions; prompt text is optional. The question count MUST match the Guided Notes.
- **FR-007**: The data model MUST allow a question to have multiple answer locations.
  Each `AnswerLocation` MUST include `questionNumber`, `subIndex`, `sheetName`,
  `row`, `column`, `isMerged`, and `placeholderText`. For a single-question row,
  `subIndex` and `placeholderText` are empty.
- **FR-008**: For supported answer locations, the system MUST resolve merged answer
  cells to the merged range's top-left cell. The current single-question template
  writes its blank answer cell directly.
- **FR-009**: If a supported answer location has `placeholderText`, write-back MUST
  preserve that text and append the answer. No question-set answers are written
  while the question-set template is unsupported.
- **FR-010**: The system MUST write answer values using Google Sheets `RAW` input
  mode so answer text is not interpreted as a formula.
- **FR-011**: The teacher MUST be able to create an activity, provide its invite
  code to students, and start and end the activity.
- **FR-012**: The teacher MUST be able to manually open and close each question.
  Every question MUST start Closed.
- **FR-013**: A student MUST join using an invite code and display name and MUST
  choose a group. No teacher-preloaded individual roster or group assignment is
  required.
- **FR-014**: A student MUST be able to submit an answer only while the activity is
  Running and the question is Open.
- **FR-015**: The system MUST accept only the first submission from a group for a
  question. Later submissions from that group MUST be rejected without replacing
  the accepted answer. Other groups may each submit their own answer.
- **FR-016**: The first accepted submission for a question MUST be the sole
  quick-response winner. SQLite transaction processing MUST guarantee that
  concurrent submissions cannot create multiple winners.
- **FR-017**: All connected users MUST receive synchronized activity and question
  stages. Socket.IO supports local real-time simulation.
- **FR-018**: The teacher MUST be able to inspect group submission status and results
  and MUST see each new submission in real time.
- **FR-019**: Before the activity ends, student views MUST NOT expose other groups'
  submitted answer content. After the activity ends, students MUST be able to view
  results.
- **FR-020**: The teacher MUST be able to write each supported question's winning
  answer back to its dynamically scanned answer location in the original Sheet.
- **FR-021**: Import, validation, submission, and export failures MUST be reported
  explicitly; they MUST NOT appear as successful operations.
- **FR-022**: Google Sheets credentials MUST be stored in `.env`, and `.env` MUST be
  excluded by the repository's `.gitignore`.

## Data Concepts

- **Activity**: Teacher-owned quick-response session with invite code, stage,
  questions, and groups.
- **Teacher** and **Student**: The two user roles. Students join with a display name;
  no existing roster identity is required.
- **Group**: A selectable team in an activity that shares one submission per question.
- **Guided Notes**: Original Google Sheets workbook scanned across worksheets for
  question and answer headers.
- **Question**: A numbered item from the Guided Notes, initially Closed and manually
  opened/closed by the teacher.
- **AnswerLocation**: A dynamically discovered answer cell with question number,
  optional subIndex, sheet name, row, column, merged status, and placeholder text.
  A question may have multiple locations in the model.
- **Submission**: A group's first answer for a question, with acceptance order and
  whether it is the question's winner.

## Success Criteria

- **SC-001**: The single-question Guided Notes template imports with its header,
  worksheet, question rows, and answer locations discovered by scanning. The
  question-set template is explicitly rejected as unsupported.
- **SC-002**: Missing headers, duplicate or non-consecutive question numbers, and
  question-count mismatches fail with a clear reason.
- **SC-003**: In concurrent submissions to a question, one group and only one group
  is the winner; same-group duplicates are rejected and other groups' first answers
  remain independently accepted.
- **SC-004**: All connected teacher and student clients receive activity/question
  stage changes within 3 seconds under normal local-network conditions.
- **SC-005**: No competing-group answer content is exposed to students before the
  activity ends; results are visible after it ends.
- **SC-006**: The teacher sees each accepted new submission in real time.
- **SC-007**: Single-question winners are written to dynamically located answer
  cells; merged cells use their top-left cell and writes use RAW mode. Unsupported
  question-set imports produce no writes.
- **SC-008**: No credential file containing `.env` values is tracked by Git.

## Assumptions

- The imported Guided Notes is accessible to the configured Google Sheets integration.
- A relevant worksheet has 「題號」 and 「作答」 labels in the same header row.
- Question-content text is in cells between the discovered question-number and
  answer columns.
- Numeric question rows are starts; subsequent text-bearing question rows belong to
  that question until the next numeric question number.
- Question numbers form a continuous sequence; the scan determines their actual
  values and count.
- A question-set worksheet is detected from multiple text-bearing subquestion rows,
  a vertically merged question-number cell, or subquestion labels; the current
  release rejects it before any answer write.
- Group choices are available when students join; students, rather than a roster,
  choose their group.
- The server's committed SQLite transaction order determines the winning submission.
- The teacher can see all accepted answers during the activity; students can see
  only their own group's status until the activity ends.
- The teacher may write winning answers after the activity ends. Unanswered or
  non-winning questions do not overwrite source cells.

