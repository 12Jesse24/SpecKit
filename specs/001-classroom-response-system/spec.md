# Feature Specification: Classroom Guided Notes Quick Response

**Feature Branch**: `001-classroom-response-system`  
**Created**: 2026-11-26  
**Status**: Draft

## Summary

A teacher imports a Google Sheets Guided Notes file, opens and closes its numbered
questions, and starts and ends a group quick-response activity. Students join with
an invite code and display name, choose a group, and submit one answer per question
for their group. The first accepted group submission wins that question. During the
activity, students cannot see other groups' answers; the teacher can see incoming
submissions in real time. After the activity ends, students can view the results.
The teacher can write the winning group's answers into marked blanks in the original
Guided Notes file.

## Users and Scope

- **Teacher**: Imports Guided Notes, creates and controls an activity, views
  submissions and results, and exports winning answers back to the source file.
- **Student**: Joins with an invite code and display name, chooses a group, submits
  group answers, and views results after the activity ends.
- The activity and its synchronized stage are demonstrated locally. Live updates
  between clients use the local application; no cloud-hosted activity service is
  required.

### In scope

- Google Sheets Guided Notes import and writing answers back to the original Sheet.
- The single-question template and the question-set-plus-single-question template.
- Numbered questions, group answer submission, real-time teacher updates, and
  synchronized activity/question stages.
- React + Vite + TypeScript, Express, Socket.IO, and SQLite.
- Dynamic answer-cell lookup through explicit placeholders/markers, never fixed
  spreadsheet cell coordinates.

### Explicitly removed or changed from earlier artifacts

| Earlier scope or rule | Updated scope |
|---|---|
| PDF/Word import or export, document parsing, and OCR | Removed; Google Sheets Guided Notes only |
| Students matched against a preloaded roster or assigned group | Removed; join by invite code and display name, then choose a group |
| Teacher decides correctness by reviewing submissions | Removed; the earliest accepted group submission is the quick-response winner |
| Semester-long retention, audit events, and persisted activity snapshots | Removed |
| Activity pause/resume and publication workflow | Removed; activity has preparing, running, and ended stages |

## User Scenarios & Testing

### User Story 1 - Import Guided Notes and Prepare an Activity (P1)

A teacher imports a Google Sheets Guided Notes file using either supported template,
and the system creates numbered questions corresponding to the file.

**Independent Test**: Import each template, verify question numbering and answer
markers, and confirm invalid or mismatched question sets are rejected.

**Acceptance Scenarios**:

1. **Given** a supported Guided Notes Sheet, **When** the teacher imports it, **Then**
   the system identifies the template type and numbered questions without requiring
   the teacher to re-enter question content.
2. **Given** the imported Guided Notes, **When** the teacher creates or confirms its
   activity questions, **Then** question numbers alone are sufficient; prompt text
   and answer-cell coordinates are not required, and the question count matches the
   Guided Notes.
3. **Given** missing, duplicate, or mismatched question numbers, **When** import
   validation runs, **Then** the system reports the discrepancy and does not create
   an inconsistent activity.
4. **Given** the activity is prepared, **When** the teacher opens a question, **Then**
   it changes from Closed to Open; every question starts Closed.

### User Story 2 - Join and Choose a Group (P1)

A student joins the teacher's activity with its invite code and a display name and
chooses one of the activity's groups.

**Independent Test**: Join with a valid invite code, choose a group, and verify a
missing/invalid code is rejected without requiring a preloaded roster.

**Acceptance Scenarios**:

1. **Given** an activity is accepting participants, **When** a student submits its
   invite code and display name and chooses a group, **Then** the student joins that
   group.
2. **Given** an invalid invite code or missing display name/group selection, **When**
   the student attempts to join, **Then** the system rejects the request with a clear
   reason.
3. **Given** a student has joined, **When** the activity or question stage changes,
   **Then** the student's client receives the same current stage as other connected
   participants.

### User Story 3 - Submit Group Answers and Determine the Winner (P1)

A student submits an answer for the chosen group while the activity is running and
the question is open. The first accepted group submission wins the question.

**Independent Test**: Submit from two groups and submit twice for one group/question;
verify the first group wins, the duplicate is rejected, and the other group's answer
does not replace the first submission.

**Acceptance Scenarios**:

1. **Given** an activity is Running and a question is Open, **When** a group submits,
   **Then** its first answer is accepted.
2. **Given** a group has already submitted to that question, **When** it submits
   again, **Then** the later submission is rejected and the original answer remains.
3. **Given** another group submits to the same question, **When** the first group has
   already submitted, **Then** the second group's first answer is also accepted, but
   only the earliest accepted group is the winner.
4. **Given** a question is Closed or the activity is not Running, **When** a student
   submits, **Then** the submission is rejected.
5. **Given** submissions are accepted, **When** they commit, **Then** the teacher
   sees each new submission and group status in real time.
6. **Given** an activity is still Running, **When** a student views it, **Then** that
   student cannot see another group's answer content.

### User Story 4 - End, View Results, and Write Back Winning Answers (P1)

The teacher ends the activity, participants see the results, and the teacher exports
winning answers to the original Guided Notes Sheet.

**Independent Test**: End an activity with submissions, verify result visibility
changes, export, and check that answers replace the corresponding markers in the
original source Sheet.

**Acceptance Scenarios**:

1. **Given** the activity is Running, **When** the teacher ends it, **Then** all
   connected clients receive the Ended stage and no new answer is accepted.
2. **Given** the activity has ended, **When** a student views results, **Then** the
   results, including the winning group for each answered question, are visible.
3. **Given** winning submissions and the original Guided Notes Sheet, **When** the
   teacher exports answers, **Then** each winning answer is written to the source
   Sheet's corresponding marked blank.
4. **Given** a marker is missing or ambiguous, **When** export is requested, **Then**
   the system reports the affected question and does not write an answer to a
   hard-coded cell.

## Functional Requirements

- **FR-001**: The system MUST provide teacher and student roles.
- **FR-002**: The teacher MUST be able to import Google Sheets Guided Notes using
  both supported templates: a single-question template and a question-set-plus-
  single-question template.
- **FR-003**: The system MUST use question numbers to identify questions. Question
  numbers alone are sufficient for the teacher to create or confirm activity
  questions; the teacher MUST NOT have to re-enter question content or answer-cell
  coordinates. The question count and numbers MUST match the Guided Notes.
- **FR-004**: Each answer blank MUST be identified dynamically from a named
  placeholder/marker in the Sheet, such as `{{ANSWER:Q<number>}}`. The system MUST
  NOT locate answer cells by fixed row, column, or cell coordinates.
- **FR-005**: The teacher MUST be able to create an activity, provide its invite
  code to students, and start and end the activity.
- **FR-006**: The teacher MUST be able to manually open and close each question.
  Every question MUST start Closed.
- **FR-007**: A student MUST join using an invite code and display name and MUST
  choose a group. No teacher-preloaded individual roster or group assignment is
  required.
- **FR-008**: A student MUST be able to submit an answer only while the activity is
  Running and the question is Open.
- **FR-009**: The system MUST accept only the first submission from a group for a
  question. Later submissions from that group MUST be rejected without replacing the
  accepted answer. Other groups may each submit their own answer.
- **FR-010**: The first accepted submission for a question MUST be the sole
  quick-response winner. SQLite transaction processing MUST guarantee that concurrent
  submissions cannot create multiple winners.
- **FR-011**: All connected users MUST receive synchronized activity and question
  stages. Socket.IO supports local real-time simulation.
- **FR-012**: The teacher MUST be able to inspect group submission status and results
  and MUST see each new submission in real time.
- **FR-013**: Before the activity ends, student views MUST NOT expose other groups'
  submitted answer content. After the activity ends, students MUST be able to view
  results.
- **FR-014**: The teacher MUST be able to write each question's winning answer back
  to the corresponding marker in the original Guided Notes Sheet.
- **FR-015**: Import, validation, submission, and export failures MUST be reported
  explicitly; they MUST NOT appear as successful operations.
- **FR-016**: Google Sheets credentials MUST be stored in `.env`, and `.env` MUST be
  excluded by the repository's `.gitignore`.

## Data Concepts

- **Activity**: Teacher-owned quick-response session with invite code, stage,
  questions, and groups.
- **Teacher** and **Student**: The two user roles. Students join with a display name;
  no existing roster identity is required.
- **Group**: A selectable team in an activity that shares one submission per question.
- **Guided Notes**: The original Google Sheets file with a supported template and
  numbered answer markers.
- **Question**: A numbered item from the Guided Notes, initially Closed and manually
  opened/closed by the teacher.
- **Submission**: The first answer submitted by a group for a question, with acceptance
  order and whether it is the question's winner.

## Success Criteria

- **SC-001**: Both supported Guided Notes templates import with their question
  numbers and answer markers mapped correctly, without fixed cell coordinates.
- **SC-002**: Every imported question number matches the source Guided Notes; missing,
  duplicate, and count-mismatched questions are rejected with an actionable error.
- **SC-003**: In concurrent submissions to a question, one group and only one group
  is the winner; duplicate submissions from that group are rejected, and other groups'
  first answers remain independently accepted.
- **SC-004**: All connected teacher and student clients receive activity/question
  stage changes within 3 seconds under normal local-network conditions.
- **SC-005**: No competing-group answer content is exposed to students before the
  activity ends; results are visible after it ends.
- **SC-006**: The teacher sees each accepted new submission in real time.
- **SC-007**: Export places every winning answer into its matching marker in the
  original Google Sheet and does not depend on fixed cell coordinates.
- **SC-008**: No credential file containing `.env` values is tracked by Git.

## Assumptions

- The imported Guided Notes is accessible to the configured Google Sheets integration.
- Supported answer markers use the question number, for example
  `{{ANSWER:Q12}}`, and identify a unique answer cell in the original Sheet.
- Group choices are available when students join; students, rather than a roster,
  choose their group.
- The server's committed SQLite transaction order determines the winning submission.
- The teacher can see all accepted answers during the activity; students can see only
  their own group's status until the activity ends.
- The teacher may export winning answers after the activity ends. Unanswered or
  non-winning questions do not overwrite source cells.

