# Implementation Plan: Classroom Guided Notes Quick Response

**Branch**: `001-classroom-response-system` | **Date**: 2026-11-28 | **Spec**:
[spec.md](./spec.md)

**Scope note**: This document records design only. This stage does not implement
application code or execute implementation tasks.

## Summary

Build a local classroom response application with a React + Vite + TypeScript web
client, an Express server, Socket.IO live updates, and SQLite persistence. Teachers
import the supported single-question Google Sheets Guided Notes template, operate
question states, inspect submissions, end the activity, and write winning answers
back to the original Sheet. Students join with an invite code and display name,
choose a group, and submit one answer per question. The first accepted group
submission wins each question; SQLite transactions are authoritative for that
decision.

Scan every worksheet for a header row containing 「題號」 and 「作答」. Numeric
question-number cells begin questions; text-bearing prompt rows up to the next
number determine the answer locations. No worksheet name or cell coordinate is
fixed. The supported single-question template has one answer location per question.
If the question-set/multiple-subquestion layout is detected but not supported,
reject it with 「題組範本尚未支援」 and do not write answers. The data model
preserves multiple `AnswerLocation` records per question, including subIndex and
placeholderText. Export rescans the workbook, writes merged cells to their
top-left cell, and sends values with Google Sheets `RAW` input mode. Google API
credentials are read from `.env`; the root `.gitignore` excludes `.env`.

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
├── Teacher UI: Sheets import, activity/question control, live answers, write-back
├── Student UI: join, choose group, answer, activity stage, final results
└── Shared client: HTTP requests and role-filtered Socket.IO events
             │ HTTP + Socket.IO
             ▼
Single Node.js + Express + TypeScript server
├── Activity service: invite code, groups, Preparing/Running/Ended lifecycle
├── Question service: teacher-controlled Closed/Open state
├── Submission service: validation, first-answer acceptance, winner transaction
├── Guided Notes service: workbook scan, AnswerLocation, import/export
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
  names, Guided Notes source metadata, dynamically scanned answer locations, and
  accepted submissions. A question may have multiple AnswerLocations in the model.
  Do not persist audit events, activity snapshots, or semester-retention records.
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
- The source Sheet is rescanned at export time. Current header and numeric question
  rows resolve each answer location, so stored row/column values are not fixed
  template coordinates and do not replace a fresh scan.
- Store Google integration credentials in `.env`. Commit only a placeholder-only
  `.env.example`; ensure `.env` is ignored in the root `.gitignore`.

## Guided Notes Import/Export Design

- Scan every worksheet in the spreadsheet for rows containing both 「題號」 and
  「作答」. Resolve worksheet name and question/answer columns from the matching
  header cells. Never assume a tab name, header row, or fixed column.
- The observed example has 「題號」 at B4 and 「作答」 at G4; these are not fixed
  coordinates or template assumptions.
- Numeric values in the discovered question-number column start questions. Each
  question extends to the next numeric question number. In that range, rows with
  text in question-content cells between the question-number and answer columns are
  answer-bearing rows.
- Derive the ordered question number list and question count from those numeric
  starts. Import fails explicitly if there is no header, duplicate or
  non-consecutive question number, or mismatch with the teacher's question list.
- The single-question template is supported when each question has one
  answer-bearing row. Its answer cell is usually a blank merged range; `isMerged`
  and the current top-left cell are determined from the scan.
- Detect question-set layouts when a numeric question cell is vertically merged,
  a question has multiple answer-bearing subquestion rows, or answer cells contain
  labels such as 「（1）」 / 「（2）」. Until question-set submission is supported,
  reject such imports with 「題組範本尚未支援」 before creating a writable activity
  or issuing any writes.
- `AnswerLocation` records `questionNumber`, `subIndex`, `sheetName`, `row`,
  `column`, `isMerged`, and `placeholderText`. Keep a one-to-many relationship from
  Question to AnswerLocation for future question-set support. For a single-question
  location, `subIndex` and `placeholderText` are empty.
- Rescan all worksheets during write-back. For the supported single-question
  template, write the winner's answer to the current answer cell; for a merged cell,
  use the merged range's top-left cell. Leave unanswered questions unchanged.
- For future question-set support, preserve a subquestion label such as 「（1）」 and
  append its answer, e.g. 「（1）CPU」. Current question-set imports are rejected and
  never reach write-back.
- Send all answer values using Google Sheets `RAW` input mode. Do not use a fixed
  sheet name or saved coordinates as a substitute for rescanning.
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

1. **Unit**: Validate workbook-wide header and column discovery, numeric question
   starts, text-bearing answer rows, missing headers, duplicate/non-consecutive
   numbers, question count, merged locations, question-set detection and explicit
   rejection, and RAW writes.
2. **HTTP contracts**: Exercise import, activity creation/start/end, join and group
   selection, question open/close, submit, results, and write-back error handling.
3. **Realtime integration**: Verify all clients receive activity/question stage
   changes, the teacher sees new submissions, and other groups' answer content is
   absent from student events before end.
4. **SQLite concurrency**: Submit concurrently from multiple groups and repeatedly
   from one group. Assert one winner per question, one accepted answer per
   group/question, independent answers from different groups, and explicit duplicate
   rejection.
5. **Sheets integration**: Import the single-question template across arbitrary
   worksheet names/positions; verify question-set import returns
   「題組範本尚未支援」 with no writes; confirm merged top-left writes, workbook
   rescanning, and RAW input mode. Model checks retain multiple locations and
   subquestion labels for future question-set support.

## Risks and Decisions

| Concern | Decision |
|---|---|
| Google Sheets access | Use configured Google API credentials in local `.env`; never commit credentials |
| Template variation | Support the single-question table; explicitly reject detected question-set layouts until multi-answer submission is supported |
| Question numbering | Reject missing, duplicate, non-consecutive, or count-mismatched question lists |
| Simultaneous submissions | SQLite transaction and uniqueness constraints determine the single winner |
| Student answer privacy | Filter live events by role and group; results are visible after activity end |
| Google Sheets write-back | Rescan current table, resolve merged ranges to top-left, and use RAW mode |
| Out-of-scope document formats | PDF, Word, and OCR are not supported |

