# Implementation Plan: Classroom Guided Notes Quick Response

**Branch**: `001-classroom-response-system` | **Date**: 2026-11-28 | **Spec**:
[spec.md](./spec.md)

**Scope note**: This document records design only. This stage does not implement
application code or execute implementation tasks.

## Summary

Build a local classroom response application with a React + Vite + TypeScript web
client, an Express server, Socket.IO live updates, and SQLite persistence. Teachers
import Google Sheets Guided Notes using one of two templates, operate a question
stage, inspect submissions, end the activity, and write winning answers back to the
original Sheet. Students join with an invite code and display name, choose a group,
and submit one answer per question. The first accepted group answer wins each
question; SQLite transactions are authoritative for that decision.

Guided Notes answer cells are located by scanning for question-numbered markers,
for example `{{ANSWER:Q12}}`. The import validates the template and question-number
set; export replaces the matching marker in the original Google Sheet. No fixed row,
column, or cell coordinates are part of the design. Google API credentials are read
from `.env`; the root `.gitignore` excludes `.env`.

The Component, Class, and Sequence diagrams remain a blocking Diagram First gate.
Their `.puml` sources and generated `.png` files must agree with this plan and the
specification before application implementation starts.

## Technical Context

**Language/Version**: TypeScript; Node.js LTS and npm  
**Client**: React + Vite + TypeScript  
**Server**: Express + TypeScript  
**Realtime**: Socket.IO; local network/localhost simulation  
**Storage**: SQLite for structured activity, question, group, and submission data  
**External integration**: Google Sheets API for importing Guided Notes and writing
winning answers to the original Sheet  
**Credentials**: Google API credentials in `.env`; `.env` excluded by root
`.gitignore`  
**Testing**: Vitest, Supertest, Socket.IO client integration tests, and a temporary
SQLite database for concurrency tests  
**Project Type**: Single-repository web application  
**Scale/Scope**: One local classroom deployment, two roles, group-based responses;
no cloud-hosted activity service

## Architecture and Module Responsibilities

```text
Browser (React + Vite + TypeScript)
├── Teacher UI: Sheets import, activity/question control, live submissions, export
├── Student UI: join, choose group, answer, activity stage, final results
└── Shared client: HTTP requests and role-filtered Socket.IO events
             │ HTTP + Socket.IO
             ▼
Single Node.js + Express + TypeScript server
├── Activity service: invite code, groups, Preparing/Running/Ended lifecycle
├── Question service: teacher-controlled Closed/Open state
├── Submission service: validation, first-answer acceptance, winner transaction
├── Guided Notes service: template validation, marker discovery, Sheet import/export
├── Socket.IO gateway: synchronized stage and audience-filtered updates
└── SQLite repository: persisted activity/question/group/submission state
             │
             ├── SQLite: structured data and transactional winner selection
             └── Google Sheets API: original Guided Notes read/write
```

The server is authoritative for stage, group selection, question eligibility,
submission uniqueness, and winner selection. Clients cannot choose or change a
winner. All activity/question stage changes are broadcast to connected users. The
teacher receives accepted submission contents and group status in real time; student
events expose only that student's group status and never other groups' answer
contents before activity end.

## Constitution Check

| Gate | Status | Evidence |
|---|---|---|
| Specification precedes implementation | PASS | [spec.md](./spec.md) defines scope and acceptance |
| Test-first delivery | PASS | Tests are mapped to specified observable behaviors |
| Small, reviewable changes | PASS | Single client/server deployment and bounded feature scope |
| Artifact consistency | PASS | Plan, data model, contract, and diagrams are updated together |
| Quality and reproducibility | PASS | Local stack and validation approach are specified |
| Diagram First Development | BLOCKING GATE | Component, Class, and Sequence diagrams must be reviewed before coding |
| PlantUML artifacts | BLOCKING GATE | Each `.puml` must have a matching current `.png` under `diagrams/` |
| Functional testing | PASS | Import, submission race, privacy, and export have acceptance checks |

Implementation remains blocked until all six reviewed diagram artifacts exist and
match:

- `diagrams/component.puml` and `diagrams/component.png`
- `diagrams/class.puml` and `diagrams/class.png`
- `diagrams/sequence.puml` and `diagrams/sequence.png`

## Project Structure

```text
/
├── apps/
│   ├── web/src/{teacher,student,shared}/
│   └── server/src/
│       ├── activity/
│       ├── questions/
│       ├── groups/
│       ├── submissions/
│       ├── guided-notes/
│       ├── realtime/
│       └── persistence/
├── packages/shared/src/
├── diagrams/
├── specs/001-classroom-response-system/
├── .env                  # local Google API credentials; never committed
├── .env.example          # names/placeholders only; no secrets
└── .gitignore            # excludes .env
```

**Structure Decision**: Use one repository and one local client/server deployment.
Teacher and student experiences are separate areas of the same browser client.

## Storage and Concurrency Design

- SQLite stores activities, question numbers and states, groups, participant display
  names, and accepted submissions. Do not persist audit events, activity snapshots,
  or semester-retention records.
- An activity has `Preparing`, `Running`, and `Ended` stages. A question starts
  `Closed`; only a teacher can manually set it to `Open` or `Closed`.
- A student joins with an invite code and display name, then selects an available
  group. No preloaded individual roster or roster-to-group matching is used.
- Each group may have one accepted submission for a question. A duplicate attempt
  from that group is rejected; other groups may submit independently.
- Submission validation and insertion run in one SQLite transaction. The first
  accepted submission for a question is assigned winner status in that same
  transaction. A unique constraint on `(group_id, question_id)` prevents duplicate
  group answers; a unique constraint/index for the question winner prevents multiple
  winners. Transaction order, not client time or Socket.IO ordering, decides the
  winner.
- Only committed outcomes are broadcast. A failed or duplicate transaction returns
  an explicit rejection and never broadcasts a success.
- Google Sheets import scans the supported template for numbered questions and
  answer markers. Export uses the stored source Sheet identity and marker key to
  write winning answers back to the original Sheet. It never uses a cell address
  saved as a fixed mapping.
- Store Google integration credentials in `.env`. Commit only a placeholder-only
  `.env.example`; ensure `.env` is ignored in the root `.gitignore`.

## Guided Notes Import/Export Design

- Support two Guided Notes layouts: single-question and question-set-plus-
  single-question. Identify question entries by their question numbers.
- Validate that every required question number appears exactly once and that the
  imported question count matches the Guided Notes. Missing, duplicate, malformed,
  or unexpected numbering stops import with a clear error.
- Use a named marker such as `{{ANSWER:Q12}}` in the relevant answer cell. Discover
  the target by searching cell contents for the marker; do not infer a row, column,
  or coordinate from a template's layout.
- Retain the source Sheet identifier and marker-to-question number relationship for
  the duration of the activity so the winning answer can be written to that source.
- Export only the winner's answer for each question. Leave unanswered questions
  unchanged. If a target marker cannot be uniquely found, report the question and
  do not write to a guessed location.
- Avoid importing or exporting PDF/Word files and do not provide OCR.

## Realtime and Privacy Design

- The teacher manually starts/ends the activity and opens/closes questions. Every
  question starts `Closed`.
- Socket.IO broadcasts committed activity and question stage changes to all connected
  clients.
- On each accepted submission, the teacher receives the submitted answer and group
  status in real time. Only members of that group receive its answer/status; other
  students receive no event containing that answer.
- After the teacher ends the activity, clients can request and receive final results,
  including accepted answers and the winner for each answered question.
- Reconnecting clients request current persisted state; do not create or retain a
  separate activity snapshot entity.

## Testing Strategy

1. **Unit**: Validate both Guided Notes templates, question-number uniqueness and
   count, marker discovery, activity/question transitions, and result visibility.
2. **HTTP contracts**: Exercise import, activity creation/start/end, join and group
   selection, question open/close, submit, results, and write-back error handling.
3. **Realtime integration**: Verify all clients receive activity/question stage
   changes, the teacher sees new submissions, and other groups' answer content is
   absent from student events before end.
4. **SQLite concurrency**: Submit concurrently from multiple groups and repeatedly
   from one group. Assert one winner per question, one accepted answer per
   group/question, independent answers from different groups, and explicit duplicate
   rejection.
5. **Sheets integration**: Import both template shapes; verify count mismatch errors;
   replace marked answers in the original Sheet and confirm missing/ambiguous markers
   never result in fixed-cell writes.

## Risks and Decisions

| Concern | Decision |
|---|---|
| Google Sheets access | Use configured Google API credentials in local `.env`; never commit credentials |
| Template variation | Support only the two stated template shapes; reject unrecognized numbering/marker layouts explicitly |
| Simultaneous submissions | SQLite transaction and uniqueness constraints determine the single winner |
| Student answer privacy | Filter live events by role and group; publish results only after end |
| Google Sheets write-back | Resolve each answer by its marker in the source Sheet at export time; fail explicitly if not uniquely located |
| Out-of-scope document formats | PDF, Word, and OCR are not supported |

