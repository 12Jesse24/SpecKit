---
description: "Implementation tasks for Classroom Guided Notes Quick Response"
---

# Tasks: Classroom Guided Notes Quick Response

**Input**: Design documents from `specs/001-classroom-response-system/`

**Prerequisites**: `plan.md`, `spec.md`, `data-model.md`, `contracts/activity-contract.md`, `research.md`, `quickstart.md`, and reviewed diagrams under `diagrams/`

**Tests**: Test tasks are included for the requested two-workbook single-question import check and for the primary functional, concurrency, privacy, and write-back behaviors required by the specification and project constitution.

**Organization**: Tasks are grouped by the four P1 user stories. Story phases are ordered as a runnable vertical demo: import/create/control, join, submit/live updates, then end/results/write-back.

## Path Conventions

- Web client: `apps/web/src/`
- Express and Socket.IO server: `apps/server/src/`
- Shared TypeScript types: `packages/shared/src/`
- Server tests and mock Google Sheets workbooks: `apps/server/test/`
- Diagrams: `diagrams/`
- Feature design documents: `specs/001-classroom-response-system/`

## Phase 1: Setup

**Purpose**: Establish the planned workspace and preserve the Diagram First and credential-handling gates.

- [ ] T001 Configure the root npm workspace, development scripts, and TypeScript project references for `apps/web/`, `apps/server/`, and `packages/shared/` in `package.json`, `apps/web/package.json`, `apps/server/package.json`, `packages/shared/package.json`, and the corresponding `tsconfig.json` files. Depends on: none.
- [ ] T002 Review `diagrams/class.puml`, `diagrams/class.png`, `diagrams/component.puml`, `diagrams/component.png`, `diagrams/sequence.puml`, and `diagrams/sequence.png` against `spec.md` and `plan.md`; verify each PNG reflects its PlantUML source and resolve any mismatch before application implementation starts. Depends on: none.
- [ ] T003 Ensure `.gitignore` excludes `.env` and `secrets/`; update `.env.example` with placeholder-only settings including `GOOGLE_SERVICE_ACCOUNT_KEY_FILE=./secrets/service-account.json`, and verify no service-account key contents or real credential values are added to tracked files. Depends on: none.

---

## Phase 2: Foundational

**Purpose**: Complete shared persistence, runtime, configuration, and client communication prerequisites before the story slices.

- [ ] T004 Define shared TypeScript domain types and the initial SQLite migration in `packages/shared/src/domain.ts` and `apps/server/src/persistence/migrations/001_initial.sql`; follow `data-model.md` for `Activity.stage`, `GuidedNotes.templateType` and `GuidedNotes.importStatus`, `Question.questionNumber`, `Question.prompt` and `Question.state`, `AnswerLocation.questionNumber`, `AnswerLocation.subIndex`, `AnswerLocation.sheetName`, `AnswerLocation.row`, `AnswerLocation.column`, `AnswerLocation.isMerged` and `AnswerLocation.placeholderText`, `ActivityParticipant.displayName` and `ActivityParticipant.selectedGroup`, and `Submission.groupId`, `Submission.questionId`, `Submission.acceptanceSequence` and `Submission.isWinner` including their canonical enum, optionality, one-based-index, and uniqueness semantics. Depends on: T001.
- [ ] T005 Implement SQLite initialization, migration execution, and typed repository primitives in `apps/server/src/persistence/database.ts` and `apps/server/src/persistence/repositories/`; enforce the `data-model.md` `Submission.groupId`/`Submission.questionId` uniqueness and at-most-one `Submission.isWinner` per question within database transactions. Depends on: T004.
- [ ] T006 Create the Express application and Socket.IO server bootstrap, request validation/error middleware, and health route in `apps/server/src/app.ts`, `apps/server/src/server.ts`, and `apps/server/src/middleware/`; keep server startup usable with a temporary SQLite database for tests. Depends on: T001, T004, T005.
- [ ] T007 Implement environment validation and a Google Sheets client in `apps/server/src/config.ts` and `apps/server/src/guided-notes/google-sheets-client.ts`; resolve the service-account key file path from `.env`, load the key from the ignored `secrets/` directory, and never place key contents in source, logs, requests, or `.env.example`. Depends on: T001, T003.
- [ ] T008 Create typed HTTP and Socket.IO client helpers for the React application in `apps/web/src/shared/api-client.ts` and `apps/web/src/shared/socket-client.ts`; expose explicit server errors rather than success-shaped fallbacks. Depends on: T001, T004, T006.

---

## Phase 3: User Story 1 - Import Guided Notes and Prepare an Activity (Priority: P1)

**Goal**: A teacher imports a supported single-question Guided Notes workbook, creates an activity, and manually opens or closes questions.

**Independent Test**: Import two different single-question workbook fixtures with different worksheet names, header positions, question content, and answer locations; verify both are discovered by scanning rather than fixed coordinates. Then create and start an activity, confirm every question starts Closed, and open and close a question as the teacher.

### Tests and Implementation

- [ ] T009 [P] [US1] Add two distinct mock Guided Notes workbook fixtures and import tests in `apps/server/test/fixtures/guided-notes/single-note-a.json`, `apps/server/test/fixtures/guided-notes/single-note-b.json`, and `apps/server/test/guided-notes/import.test.ts`; cover dynamic worksheet/header/column discovery, single-question answer locations, merged-cell metadata, missing header, duplicate or non-consecutive question numbers, count mismatch, and explicit question-set rejection. Depends on: T001, T004.
- [ ] T010 [US1] Implement workbook-wide header scanning, numeric question-start detection, text-bearing answer-row discovery, merge resolution, continuous-number/count validation, and explicit `題組範本尚未支援` rejection in `apps/server/src/guided-notes/workbook-scanner.ts` and `apps/server/src/guided-notes/guided-notes-service.ts`; satisfy T009 without assuming worksheet names or cell coordinates. Depends on: T007, T009.
- [ ] T011 [US1] Implement `POST /api/guided-notes/import` with request validation, scanned question/location response, and actionable error mapping in `apps/server/src/guided-notes/guided-notes-routes.ts` and `apps/server/src/app.ts`; do not create a writable activity for invalid or unsupported workbooks. Depends on: T006, T010.
- [ ] T012 [US1] Implement activity creation from a successful import, invite-code generation, teacher-selected group choices, question creation with initial Closed state, and the teacher's Preparing-to-Running transition in `apps/server/src/activity/activity-service.ts` and `apps/server/src/activity/activity-routes.ts`; broadcast the committed start stage and test initial state/start behavior in `apps/server/test/activity/create-and-start.test.ts`. Follow `data-model.md` for `Activity.stage`, `Question.state`, and `Group.activity`/`Group.name`. Depends on: T005, T011.
- [ ] T013 [US1] Build the teacher Guided Notes import, activity-creation, and start flow, including question-number confirmation with optional prompts and visible import errors, in `apps/web/src/teacher/GuidedNotesImportPage.tsx` and `apps/web/src/teacher/ActivitySetupPage.tsx`. Depends on: T008, T011, T012.
- [ ] T014 [US1] Implement teacher-authorized question state changes between Closed and Open, persist the change before broadcasting `question:state-changed`, and reject changes for unknown or Ended activities in `apps/server/src/questions/question-service.ts` and `apps/server/src/questions/question-routes.ts`. Depends on: T006, T012.
- [ ] T015 [US1] Add teacher controls to manually open and close each question and display its committed state in `apps/web/src/teacher/QuestionControls.tsx`; verify initial Closed state and both transitions. Depends on: T013, T014.

**Checkpoint**: Import, create, and operate a teacher activity before proceeding to student joining.

---

## Phase 4: User Story 2 - Join and Choose a Group (Priority: P1)

**Goal**: A student joins a prepared activity with its invite code and display name, then selects a group without a preloaded roster.

**Independent Test**: With a prepared activity, join using a valid invite code and selected group, verify the participant and synchronized current stage, then verify invalid codes and missing/invalid join inputs are explicitly rejected.

### Tests and Implementation

- [ ] T016 [P] [US2] Add join API tests for valid invite code/display name/group selection and invalid code or missing join data in `apps/server/test/activity/join.test.ts`; assert no roster lookup is required and failed joins do not create participants. Depends on: T001, T012.
- [ ] T017 [US2] Implement participant join validation and persistence in `apps/server/src/activity/join-service.ts` and `apps/server/src/activity/join-routes.ts`; enforce `data-model.md` `ActivityParticipant.displayName`, `ActivityParticipant.selectedGroup`, and `Group.activity` membership rules and return only the joining student's permitted activity data. Depends on: T005, T006, T016.
- [ ] T018 [US2] Build the student invite-code, display-name, and group-selection flow in `apps/web/src/student/JoinActivityPage.tsx`; render explicit join errors and subscribe to the current synchronized activity/question stages after joining. Depends on: T008, T017.

**Checkpoint**: A student can join the activity created in User Story 1 and see the same current stages as other clients.

---

## Phase 5: User Story 3 - Submit Group Answers and Determine the Winner (Priority: P1)

**Goal**: A joined group submits once per open question, the first accepted group is the sole winner, and the teacher sees accepted submissions live without exposing other groups' answers to students.

**Independent Test**: Open a question in a Running activity, submit concurrently from different groups and twice from one group, and verify independent group acceptance, explicit same-group duplicate rejection, exactly one transaction-selected winner, live teacher updates, and no competing answer in student events.

### Tests and Implementation

- [ ] T019 [P] [US3] Add SQLite concurrency tests in `apps/server/test/submissions/submission-concurrency.test.ts` using a temporary database; verify one accepted submission per group/question, independent submissions across groups, one winner per question, and explicit rejection of same-group duplicates. Depends on: T005, T014, T017.
- [ ] T020 [US3] Implement the submission service and HTTP route in `apps/server/src/submissions/submission-service.ts` and `apps/server/src/submissions/submission-routes.ts`; in one SQLite transaction validate Running/Open eligibility and group membership, insert only the group's first answer, assign a winner only if absent, and return explicit rejection errors. Follow `data-model.md` for `Submission.groupId`, `Submission.questionId`, `Submission.acceptanceSequence`, and `Submission.isWinner`. Depends on: T005, T014, T017, T019.
- [ ] T021 [P] [US3] Add realtime privacy tests in `apps/server/test/realtime/submission-privacy.test.ts`; assert committed accepted answers reach the teacher, only the submitting group receives its own answer/status, and other groups receive no answer content or winner identity before activity end. Depends on: T006, T020.
- [ ] T022 [US3] Implement post-commit Socket.IO submission notifications and role/group audience filtering in `apps/server/src/realtime/submission-events.ts` and `apps/server/src/realtime/socket-gateway.ts`; emit `teacher:submission-received` to the teacher and `group:submission-status` only to the submitting group. Depends on: T006, T020, T021.
- [ ] T023 [P] [US3] Build the student answer form and submission/duplicate feedback in `apps/web/src/student/AnswerSubmission.tsx`; submit only for the joined group and display that group's status without rendering other groups' answers. Depends on: T018, T022.
- [ ] T024 [P] [US3] Build the teacher live submission list and per-group status in `apps/web/src/teacher/LiveSubmissions.tsx`; append accepted submission events immediately and show answer/winner data only in the teacher view. Depends on: T013, T022.

**Checkpoint**: Concurrent submissions are transactionally settled and live updates preserve student answer privacy.

---

## Phase 6: User Story 4 - End, View Results, and Write Back Winning Answers (Priority: P1)

**Goal**: The teacher ends the activity, all clients synchronize the Ended stage, students can view final results, and winning answers are written to the original Google Sheet.

**Independent Test**: End an activity after submissions; verify no further submissions are accepted, students can view final results, and winning answers are written to the original single-question workbook after rescanning, using merged-range top-left cells and RAW input mode.

### Tests and Implementation

- [ ] T025 [P] [US4] Add end-stage and results access tests in `apps/server/test/activity/end-and-results.test.ts`; verify Ended is broadcast, further submissions are rejected, results become visible to students only after end, and teacher results include submissions and winners. Depends on: T020, T022.
- [ ] T026 [US4] Implement teacher activity ending and role-appropriate results retrieval in `apps/server/src/activity/activity-service.ts`, `apps/server/src/activity/activity-routes.ts`, and `apps/server/src/activity/results-routes.ts`; persist and broadcast Ended before returning results, reject post-end submissions, and enforce the `Activity.stage` visibility rules in `data-model.md`. Depends on: T006, T020, T025.
- [ ] T027 [P] [US4] Add write-back tests in `apps/server/test/guided-notes/write-back.test.ts` using mock Sheets responses; verify workbook-wide rescan, changed table positions, merged-cell top-left writes, RAW mode, unanswered-cell preservation, and that unsupported question-set detection performs zero writes. Depends on: T007, T010, T026.
- [ ] T028 [US4] Implement original-Sheet write-back in `apps/server/src/guided-notes/write-back-service.ts` and `apps/server/src/guided-notes/write-back-routes.ts`; require an Ended activity, rescan all worksheets, resolve current answer locations, write winners only to merged-range top-left cells with RAW mode, and abort unsupported question-set layouts before any write. Depends on: T007, T010, T026, T027.
- [ ] T029 [US4] Build the teacher results and write-back controls plus the student final-results view in `apps/web/src/teacher/ActivityResults.tsx` and `apps/web/src/student/ActivityResults.tsx`; show actionable write-back success/errors and gate student results until Ended. Depends on: T024, T026, T028.

**Checkpoint**: The complete classroom demo flow is available from import through original-Sheet write-back.

---

## Phase 7: Polish and Cross-Cutting Concerns

**Purpose**: Make the integrated demo reproducible and document safe local credential setup.

- [ ] T030 Write `README.md` with Node.js/npm prerequisites, install and start commands, `.env` setup, the `GOOGLE_SERVICE_ACCOUNT_KEY_FILE` path to a service-account JSON kept under ignored `secrets/`, Google Sheet sharing/configuration steps, teacher/student demo steps, and a warning never to commit credentials. Depends on: T003, T007, T029.
- [ ] T031 Add a runnable end-to-end acceptance test in `apps/server/test/integration/classroom-demo.test.ts` that exercises import, activity creation, student join/group selection, teacher open/close, group submission and live teacher visibility, activity end, student results, and mocked Google Sheets RAW write-back. Depends on: T015, T018, T023, T024, T029.

---

## Phase 8: Optional Post-Demo Scope

**Purpose**: Defer optional features until the P1 demo is complete. These tasks define missing requirements and update design artifacts before any optional implementation is scheduled.

- [ ] T032 OPTIONAL: Define acceptance criteria and API/UI behavior for importing and submitting multiple subquestion answers, preserving `AnswerLocation.subIndex` and `AnswerLocation.placeholderText`, and safe write-back; update `spec.md`, `data-model.md`, `contracts/activity-contract.md`, and affected `.puml`/`.png` diagrams while keeping the current unsupported-template rejection until implementation is approved. Depends on: T031.
- [ ] T033 OPTIONAL: Decide whether the requested CSV capability is import or export, define its data columns, access rules, and validation/errors, then document the accepted scope in `spec.md` and `contracts/` before creating implementation tasks. Depends on: T031.
- [ ] T034 OPTIONAL: Define the meaning and observable rules of fair ranking, including how ties and the existing first-accepted winner rule interact; document the approved behavior in `spec.md`, `data-model.md`, `contracts/activity-contract.md`, and affected diagrams before creating implementation tasks. Depends on: T031.

---

## Dependencies and Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: T001, T002, and T003 have no prerequisites. T002 is a blocking review gate before application implementation.
- **Foundational (Phase 2)**: Depends on the workspace and credential setup as listed per task; all foundational tasks must be complete before user-story implementation.
- **User Stories (Phases 3-6)**: Ordered by the demo path and explicit task dependencies: US1 → US2 → US3 → US4. These stories are deliberately not parallelized because each later slice consumes the activity/participants/submissions from the earlier slice.
- **Polish (Phase 7)**: Depends on the completed demo path.
- **Optional (Phase 8)**: Depends on the demo acceptance flow; optional requirements must be approved before implementation work is added.

### User Story Dependencies

- **US1 (P1)**: Starts after foundational tasks; provides the imported Guided Notes, activity, groups, and question controls.
- **US2 (P1)**: Depends on US1's created activity and group choices.
- **US3 (P1)**: Depends on US1's open-question controls and US2's joined group membership.
- **US4 (P1)**: Depends on US3's accepted submissions and realtime behavior.

### Parallel Opportunities

- Setup tasks T001-T003 can run independently; T002 must still be completed before implementation.
- After shared prerequisites, T009 import fixtures/tests can be prepared independently from T007 credential configuration.
- T016 join tests can be prepared independently from US1 teacher UI work once the activity API shape is stable.
- Within US3, T019 concurrency tests and T021 privacy tests cover separate files and can be authored in parallel after their stated prerequisites.
- T023 student submission UI and T024 teacher live view use separate files and can be implemented in parallel after T022.
- Optional definition tasks T032-T034 concern separate scopes and may be discussed in parallel after T031.

### Parallel Example: User Story 3

```text
After T022 is ready:
Task: T023 Build student submission UI in apps/web/src/student/AnswerSubmission.tsx
Task: T024 Build teacher live submission UI in apps/web/src/teacher/LiveSubmissions.tsx
```

## Implementation Strategy

### MVP First

1. Complete Setup and Foundational tasks, including the diagram review and safe credential configuration.
2. Complete US1 so the teacher can import, create an activity, and open/close questions.
3. Continue the vertical demo in order through US2, US3, and US4; the minimum complete classroom demonstration is the full P1 flow ending in Google Sheets write-back.
4. Run T031 and use `README.md` to reproduce the demo.
5. Stop before Phase 8 unless optional requirements are explicitly approved.

### Incremental Delivery

1. Setup + Foundational → runnable client/server/database and safe Sheets configuration.
2. US1 → import and teacher activity/question controls.
3. US2 → student invite-code join and group choice.
4. US3 → one answer per group/question, transaction-selected winner, and privacy-filtered live updates.
5. US4 → end, results, and RAW write-back to the original workbook.
6. Polish → documented local startup and one integrated acceptance test.
7. Optional phase → define and approve question-set, CSV, or fair-ranking behavior before implementation.
