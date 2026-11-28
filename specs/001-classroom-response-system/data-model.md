# Data Model

This model describes persistent and runtime concepts without prescribing ORM or
implementation-specific class names.

## Teacher

- **Fields**: `id`, display name
- **Relationships**: Owns activities and controls their questions, results, and
  Guided Notes write-back
- **Authorization**: Teacher-only operations are restricted to the activity owner

## Student

- **Fields**: `id`, activity, display name
- **Relationships**: Joins one activity and selects one group for that activity
- **Join input**: Activity invite code and display name
- **Identity boundary**: A display name is a session identity; no existing roster
  lookup or preassigned group is required

## Activity

- **Fields**: `id`, teacher, invite code, name, stage, created/started/ended times
- **Relationships**: Has participants, groups, questions, one Guided Notes source,
  and submissions
- **Stages**: `Preparing`, `Running`, `Ended`
- **Transitions**: `Preparing → Running → Ended`
- **Rules**: Only a Running activity accepts answers. Ending the activity prevents
  further submissions and makes results visible to students.
- **Not modeled**: Semester retention metadata, audit-event history, or a persisted
  activity snapshot

## Group

- **Fields**: `id`, activity, name
- **Relationships**: Has students who selected it and submissions
- **Validation**: A participant belongs to one selected group in an activity. Group
  choice is not based on a teacher-preloaded individual roster.

## ActivityParticipant

- **Fields**: `id`, activity, display name, selected group, joined time
- **Relationships**: Represents a student's participation in one activity
- **Validation**: Join requires a valid activity invite code, a display name, and a
  group choice.
- **Privacy**: Student-facing data contains only the participant's own group's
  submission status and answer before activity end.

## GuidedNotes

- **Fields**: `id`, activity, original Google spreadsheet identifier, template type,
  import status, created time
- **Template types**: `SingleQuestion`; `QuestionSetAndSingleQuestion`
- **Relationships**: Has numbered questions and their dynamically scanned answer
  locations
- **Workbook scan**: Search every worksheet for a row containing both 「題號」 and
  「作答」. Record the worksheet name and derive the columns from the detected
  header; worksheet names and cell coordinates are never fixed.
- **Supported scope**: Single-question template is supported. A question-set
  template is rejected with 「題組範本尚未支援」 before creating a writable
  activity or performing any answer write. Model the template type and scan status
  so the rejection is explicit and cannot fall through to write-back.
- **Source rule**: Keep the original spreadsheet identifier so write-back updates
  that same Google Sheet.
- **Credentials**: Google API credentials are external configuration in `.env`, not
  model fields or database records.
- **Out of scope**: PDF, Word, OCR, local document uploads, and document export.

## Question

- **Fields**: `id`, activity, numeric question number, optional prompt/reference,
  order, state (`Closed` or `Open`), state update time
- **Relationships**: Belongs to one activity; has one or more `AnswerLocation`
  records and multiple group submissions
- **Question-number source**: Scan all worksheets for the `題號` column below the
  detected table header. A numeric cell starts a question. That question extends
  through the rows before the next numeric question number; rows with text in the
  question-content area between `題號` and `作答` identify answer-bearing
  question/subquestion rows. The scan determines question numbers and count. The
  teacher may provide only question numbers to define/confirm activity questions;
  prompt text is optional.
- **Validation**: Missing headers, duplicate/non-consecutive question numbers, or
  count mismatch with the Guided Notes reject import with explicit errors.
- **Question-set handling**: Multiple answer-bearing rows for one question,
  vertically merged question-number cells, or subquestion labels identify a
  question-set layout. It is rejected with 「題組範本尚未支援」 in the current
  release, but the model retains multiple answer locations per question.
- **Initial state**: `Closed`
- **Transitions**: Teacher manually changes `Closed ↔ Open`; no automatic timer
  transition is defined.
- **Eligibility**: A submission is accepted only when the activity is `Running` and
  the question is `Open`.

## AnswerLocation

- **Fields**:
  - `questionNumber`: numeric question number
  - `subIndex`: optional subquestion index; empty for a single-question row
  - `sheetName`: worksheet name discovered during the workbook scan
  - `row`: dynamically scanned answer row
  - `column`: dynamically scanned answer column
  - `isMerged`: whether the answer cell belongs to a merged range
  - `placeholderText`: existing answer-cell label, such as 「（1）」; empty when
    the answer cell is blank
- **Cardinality**: A question has one `AnswerLocation` in the supported
  single-question template. The model permits multiple locations for a question-set
  question so each subquestion can retain its own `subIndex` and answer location.
- **Header discovery**: Search every worksheet for a row containing both 「題號」
  and 「作答」. Derive worksheet, question-number column, and answer column from
  scanned values. Do not rely on fixed sheet names or coordinates.
- **Question/row discovery**: A numeric `題號` cell starts a question. Until the
  next numeric question number, each row with text in the question-content cells
  between the discovered `題號` and `作答` columns identifies a question/subquestion
  answer location in the `作答` column.
- **Index convention**: `row` and `column` use one-based sheet indexes. They are
  results of the current scan, not fixed mappings.
- **Merged-cell rule**: If the answer cell is in a merged range, resolve `row` and
  `column` to that range's top-left cell and set `isMerged = true`.
- **Refresh rule**: Rescan every worksheet when writing answers so `sheetName`, row,
  and column reflect the current layout.
- **Placeholder behavior**: The supported single-question template has blank answer
  cells and requires no placeholder. For a retained subquestion location, derive
  `subIndex` from the label (for example, `1` from 「（1）」), preserve the exact
  label in `placeholderText`, and append the answer after it (for example,
  「（1）CPU」) when question-set support is implemented. Until then, question-set
  import is rejected and no answer is written.
- **Write mode**: Use Google Sheets `RAW` input mode so formula-like text is stored
  as a literal answer.

## Submission

- **Fields**: `id`, activity, question, group, submitting participant, answer
  content, server accepted time/sequence, winner flag
- **Relationships**: At most one accepted answer per group/question; different
  groups may each have one accepted answer for the same question.
- **Database invariants**:
  - Unique `(group_id, question_id)` for accepted submissions; a later submission by
    the same group is rejected and does not replace the first answer.
  - At most one winner per question, enforced by a unique constraint/index.
  - Validate activity/question state, group participation, insert the answer, and
    assign the winner in one SQLite transaction.
  - Transaction commit order is authoritative; client timestamps are not used to
    select the winner.
- **Winner rule**: The earliest accepted answer is the sole quick-response winner.
  No separate teacher correctness assessment is performed.
- **Visibility**: The teacher receives new submissions in real time. Before activity
  end, students receive only their own group's answer/status. Results are available
  to students after activity end.

## Persistence Boundary

SQLite stores only the data needed for the active feature: activities, participants,
groups, questions, Guided Notes metadata/locations, and accepted submissions. The
design does not retain audit events, activity snapshots, or semester-retention
metadata.

