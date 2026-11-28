# Data Model

This model describes persistent and runtime concepts without prescribing ORM or
implementation-specific class names.

## Teacher

- **Fields**: `id`, display name
- **Relationships**: Owns activities and controls their questions, results, and
  Guided Notes export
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
- **Relationships**: Defines the activity's numbered questions and answer markers
- **Import rules**: Question numbers are the required question identifiers. The
  question count and number set must match the Guided Notes; reject missing,
  duplicate, malformed, or unexpected numbering.
- **Source rule**: Keep the original spreadsheet identifier so export updates the
  same Google Sheet.
- **Credentials**: Google API credentials are external configuration in `.env`, not
  model fields or database records.
- **Out of scope**: PDF, Word, OCR, local document uploads, and document export.

## Question

- **Fields**: `id`, activity, question number, prompt/reference if present, order,
  state (`Closed` or `Open`), state update time
- **Relationships**: Belongs to one activity; may have one answer marker and multiple
  group submissions
- **Initial state**: `Closed`
- **Transitions**: Teacher manually changes `Closed ↔ Open`; no automatic timer
  transition is defined.
- **Validation**: A submission is eligible only when the activity is `Running` and
  the question is `Open`.

## AnswerMarker

- **Fields**: `id`, Guided Notes source, question number, marker key
- **Marker format**: A named marker such as `{{ANSWER:Q12}}` in the source Sheet.
- **Location rule**: Search the Sheet for the marker at import/export time. A
  coordinate is never persisted as a mapping or used as the location source of truth.
- **Validation**: Each marker must uniquely identify one question's answer cell.
  Missing or ambiguous markers are reported; export must not guess a location.

## Submission

- **Fields**: `id`, activity, question, group, submitting participant, answer
  content, server accepted time/sequence, winner flag
- **Relationships**: At most one accepted answer per group/question; different groups
  may each have one accepted answer for the same question.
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
groups, questions, Guided Notes metadata/markers, and accepted submissions. The
design does not retain audit events, activity snapshots, or semester-retention
metadata.

