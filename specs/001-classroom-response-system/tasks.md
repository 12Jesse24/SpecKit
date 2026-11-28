---
description: "Implementation tasks for Classroom Guided Notes Quick Response"
---

# Tasks: Classroom Guided Notes Quick Response

**Input**: `spec.md`, `plan.md`, `data-model.md`, `contracts/activity-contract.md`, `research.md`, `quickstart.md`, and `diagrams/*.puml`/`*.png`

**Tests**: Implement test-first tasks for authentication, import, reconnect, receive/queue/ranking, privacy, settlement, write-back, and the F-18 stress script.

## Phase 1: Setup

- [X] T001 Create the npm workspace and TypeScript projects for `apps/web`, `apps/server`, and `packages/shared` in `package.json` and per-project `tsconfig.json` files.
- [X] T002 Add React/Vite dependencies in `apps/web/package.json`, Express/Socket.IO/SQLite dependencies in `apps/server/package.json`, and Vitest/Supertest dependencies in root or server test configuration.
- [X] T003 Review all six diagram artifacts against F-01–F-19 and verify `diagrams/class.puml`, `diagrams/component.puml`, `diagrams/sequence.puml` have matching current PNG files before implementation starts.
- [X] T004 [P] Add `.env.example` teacher, Google credential and test database placeholders in `.env.example`; no real credentials or test secrets.
- [X] T005 [P] Verify `.gitignore` excludes `.env`, `.env.*`, `secrets/`, `credentials.json`, and test database artifacts in `.gitignore`.

## Phase 2: Foundational

- [X] T006 [P] Add shared domain types in `packages/shared/src/domain.ts`, referencing `data-model.md` `Activity.stage`, `Question.state`, submission accepted/winner fields and queue/write-back statuses.
- [X] T007 Create `apps/server/src/persistence/migrations/001_initial.sql` with entities and exact fields referenced from `data-model.md`: `Activity.stage`, `Question.state`, `Student.studentId`, `Student.groupName`, `Submission.studentId`, `Submission.groupName`, `Submission.questionNumber`, `Submission.receivedAtNs`, `Submission.sequence`, `Submission.judgedAtNs`, `Submission.acceptedState`, `Submission.confirmedWinner`, `ReconnectState.activityStage`, `ReconnectState.questionStates`, `ReconnectState.ownSubmissions`, `WriteBackJob.status`, and `WriteBackJob.attemptCount`.
- [X] T008 Implement SQLite connection/migration setup and temporary test database support in `apps/server/src/persistence/database.ts` (F-18).
- [X] T009 [P] Implement typed repositories for activity, question, student, submission, queue, settlement and write-back in `apps/server/src/persistence/repositories/`.
- [X] T010 Implement Express, Socket.IO, structured error middleware and test server startup in `apps/server/src/app.ts`, `apps/server/src/server.ts`, and `apps/server/src/middleware/`.
- [X] T011 Implement environment loading and validation for `TEACHER_USERNAME`, `TEACHER_PASSWORD`, `GOOGLE_SERVICE_ACCOUNT_KEY_FILE`, `STRESS_TEST_PORT=3101`, and `STRESS_TEST_DB_PATH=./test-data/stress-test.sqlite` in `apps/server/src/config.ts`; reject formal/development database paths for stress tests (F-01, F-18, F-19).
- [X] T012 [P] Create React HTTP and Socket.IO helpers with reconnect hooks for `data-model.md` `ReconnectState.activityStage`, `ReconnectState.questionStates`, and `ReconnectState.ownSubmissions` in `apps/web/src/shared/api.ts` and `apps/web/src/shared/socket.ts` (F-16).
- [X] T013 Add Google service-account client and credential loader in `apps/server/src/guided-notes/google-sheets-client.ts` (F-17, F-19).

## Phase 3: US1 — Teacher Login, Guided Notes Import, and Question Control

**Goal**: A teacher logs in, imports one supported Guided Notes template, creates the sole activity, and controls each question.

**Independent Test**: Reject unauthenticated teacher operations, import two differently located sheets, confirm old-record clearing, and open/close individual questions.

- [X] T014 [P] [US1] Add teacher login and authorization contract tests in `apps/server/test/auth/teacher-auth.test.ts` (F-01).
- [X] T015 [US1] Implement teacher login and authenticated session middleware from `TEACHER_USERNAME`/`TEACHER_PASSWORD` in `apps/server/src/auth/teacher-auth.ts` and `apps/server/src/middleware/teacher-auth.ts` (F-01).
- [X] T016 [P] [US1] Add workbook scanner tests using two fixture sets with different worksheet names, headers and answer locations in `apps/server/test/guided-notes/import.test.ts` (F-04).
- [X] T017 [US1] Implement dynamic workbook scanning for every worksheet, `題號`/`作答` headers, numeric question rows, merged top-left locations and answer validation in `apps/server/src/guided-notes/workbook-scanner.ts` (F-04).
- [X] T018 [US1] Implement import API and old-current-activity confirmation/clearing in `apps/server/src/guided-notes/import-routes.ts` and `apps/server/src/activity/current-activity-service.ts` (F-04, F-27).
- [X] T019 [P] [US1] Add question-state contract tests in `apps/server/test/questions/question-state.test.ts` (F-05).
- [X] T020 [US1] Implement teacher-only transitions for `data-model.md` `Question.state` in `apps/server/src/questions/question-service.ts` and `apps/server/src/questions/question-routes.ts`; every question starts with `Question.state = Closed` (F-05).
- [X] T021 [US1] Implement teacher login/import/activity setup and question Open/Closed controls in `apps/web/src/teacher/` (F-01, F-04, F-05).
- [X] T022 [US1] Broadcast `activity:stage-changed` and `question:state-changed` only after committed changes to `data-model.md` `Activity.stage` and `Question.state` in `apps/server/src/realtime/activity-events.ts` (F-16).

**Checkpoint**: Teacher authentication, two-sheet dynamic import, current-activity reset and selected-question controls work independently.

## Phase 4: US2 — Student Login, Waiting, and Reconnect

**Goal**: A student enters student ID and group text, waits for release, reconnects, and cannot change group.

**Independent Test**: Normalize ` 115522000 ` and ` g1 `, reconnect with matching and mismatching groups, and verify waiting/status restoration.

- [X] T023 [P] [US2] Add student login/reconnect tests for `data-model.md` `Student.studentId`, `Student.groupName`, and `ReconnectState` fields in `apps/server/test/students/student-login.test.ts` (F-02, F-03, F-16).
- [X] T024 [US2] Implement trim-plus-uppercase normalization and group-lock persistence for `data-model.md` `Student.studentId` and `Student.groupName` in `apps/server/src/students/student-service.ts` (F-02, F-03).
- [X] T025 [US2] Implement `POST /api/students/login` and explicit mismatch/blank validation for `data-model.md` `Student.studentId` and `Student.groupName` in `apps/server/src/students/student-routes.ts` (F-02, F-03).
- [X] T026 [US2] Implement reconnect state restoration for `data-model.md` `ReconnectState.activityStage`, `ReconnectState.questionStates`, `ReconnectState.ownSubmissions`, and the reconnect lock fields in `apps/server/src/students/reconnect-service.ts` (F-16).
- [X] T027 [US2] Implement login/wait/reconnect UI and `等待老師發布題目` state using `data-model.md` `ReconnectState.activityStage`, `ReconnectState.questionStates`, and `ReconnectState.ownSubmissions` in `apps/web/src/student/` (F-02, F-03, F-16).
- [X] T028 [P] [US2] Add Socket.IO tests for `data-model.md` `ReconnectState.activityStage`, `ReconnectState.questionStates`, and `ReconnectState.ownSubmissions` in `apps/server/test/realtime/reconnect.test.ts` (F-16).

**Checkpoint**: Students normalize identity, reconnect safely, cannot switch group, and restore server stage/state.

## Phase 5: US3 — Submission Receive, Queue, Ranking, and Privacy

**Goal**: Implement the receive-first submission pipeline, per-student uniqueness, worker ranking and settlement-before-privacy.

**Independent Test**: Submit closed/open answers, retry duplicate keys, race submissions, verify tie-breaking and confirm no competing student answer is sent before settlement.

- [X] T029 [P] [US3] Add HTTP/Socket submit tests for `data-model.md` `Submission.studentId`, `Submission.groupName`, `Submission.questionNumber`, `Submission.answerText`, and `Submission.acceptedState` in `apps/server/test/submissions/submit.test.ts` (F-06, F-07, F-09).
- [X] T030 [US3] Implement the student submit UI precheck and permanent lock state using `data-model.md` `Submission.acceptedState` and `data-model.md` `Submission.invalidReason`; render `傳送中`, `已送出`, `已截止`, and `未計入：原因` in `apps/web/src/student/AnswerForm.tsx` (F-07, F-08).
- [X] T031 [US3] Implement automatic submit retry using `data-model.md` `Student.studentId` and `data-model.md` `Submission.questionNumber` as the same idempotency key until a reply is received in `apps/web/src/shared/retry.ts` and `apps/web/src/student/AnswerForm.tsx` (F-08).
- [X] T032 [US3] Implement receipt capture for `data-model.md` `Submission.receivedAtNs` and `Submission.sequence` in `apps/server/src/submissions/receipt.ts`; both must occur before the first await (F-09).
- [X] T033 [US3] Implement Open/Closed receive branching using `data-model.md` `Question.state`, set `Submission.acceptedState = Queued|Closed`, and return `已送出`/`已截止` in `apps/server/src/submissions/submit-routes.ts` and `apps/server/src/submissions/receive-service.ts` (F-09).
- [X] T034 [US3] Implement the in-memory submission queue using `data-model.md` `Submission.sequence` and `Submission.studentId`/`Submission.questionNumber` uniqueness in `apps/server/src/submissions/submission-queue.ts` (F-09, F-10).
- [X] T035 [P] [US3] Add worker/concurrency tests for `data-model.md` `Submission.studentId` + `Submission.questionNumber` duplicate keys, `Submission.sequence` continuity and equal-time tie-breaking by `Submission.judgedAtNs` in `apps/server/test/submissions/worker.test.ts` (F-06, F-10, F-11).
- [X] T036 [US3] Implement the single worker using `data-model.md` `Submission.studentId`, `Submission.questionNumber`, `Submission.sequence`, and `Submission.acceptedState` so duplicate keys retain the first record in `apps/server/src/submissions/submission-worker.ts` (F-10).
- [X] T037 [US3] Persist `data-model.md` `Submission.receivedAtNs`, `Submission.sequence`, `Submission.judgedAtNs`, `Submission.acceptedState`, and `Submission.invalidReason` in `apps/server/src/persistence/repositories/index.ts` (F-10).
- [X] T038 [US3] Implement core ranking using `data-model.md` `Submission.judgedAtNs = Submission.receivedAtNs`, compare `Submission.sequence` on equal time, and derive `Submission.confirmedWinner` in `apps/server/src/submissions/ranking-service.ts` (F-11).
- [X] T039 [P] [US3] Add privacy tests proving student events expose only `data-model.md` `Submission.acceptedState`/`Submission.invalidReason` for the caller before settlement in `apps/server/test/realtime/privacy.test.ts` (F-12).
- [X] T040 [US3] Filter all Socket.IO student submissions and ranking events so other student/group answers are never emitted before settlement in `apps/server/src/realtime/privacy-filter.ts` (F-12).
- [X] T041 [US3] Implement queue drain and stop-receipt utilities used by close/settlement in `apps/server/src/submissions/queue-drain.ts` (F-11).

**Checkpoint**: Open/Closed receipt, idempotent duplicate handling, worker ranking and pre-settlement privacy work end to end.

## Phase 6: US4 — Teacher Live Ranking and 300ms Aggregation

**Goal**: The teacher sees provisional answer ranks without every submission causing a push.

**Independent Test**: Feed submissions rapidly and verify teacher rows contain rank/student/group/answer and pushes occur approximately every 300 ms.

- [X] T042 [P] [US4] Add aggregation tests in `apps/server/test/realtime/ranking-aggregation.test.ts` (F-13, F-14).
- [X] T043 [US4] Implement a 300 ms teacher ranking aggregator in `apps/server/src/realtime/ranking-aggregator.ts` (F-14).
- [X] T044 [US4] Add authenticated `teacher:ranking` emission containing rank plus `data-model.md` `Submission.studentId`, `Submission.groupName`, `Submission.answerText`, and confirmed/provisional winner state in `apps/server/src/realtime/ranking-events.ts` (F-13).
- [X] T045 [US4] Implement the teacher live-ranking panel from `data-model.md` `Submission.studentId`, `Submission.groupName`, `Submission.answerText`, and `Submission.confirmedWinner` in `apps/web/src/teacher/LiveRanking.tsx` (F-13).
- [X] T046 [US4] Add a Socket.IO integration test proving the teacher sees aggregated answers but not individual push-per-submit behavior in `apps/server/test/realtime/ranking.integration.test.ts` (F-13, F-14).

**Checkpoint**: Teacher live view updates in bounded 300 ms batches with rank, identity, group and answer.

## Phase 7: US5 — Settlement and Student Results

**Goal**: Settlement closes open questions, stops receipt, drains the queue, confirms winners and reveals student results.

**Independent Test**: Settle with open and queued work, verify no post-settlement receipt, final first place and own-group win state.

- [X] T047 [P] [US5] Add settlement contract tests for `data-model.md` `Activity.stage = Settled` and `Submission.confirmedWinner` in `apps/server/test/activity/settlement.test.ts` (F-15).
- [X] T048 [US5] Implement settlement to close open questions, stop receipt and drain `SubmissionQueue`, then update `data-model.md` `Activity.stage` to `Settled` in `apps/server/src/activity/settlement-service.ts`; no separate settlement stage field is added (F-15).
- [X] T049 [US5] Implement `POST /api/activities/settle` with teacher authorization and persist `data-model.md` `Activity.stage = Settled` in `apps/server/src/activity/settlement-routes.ts` (F-15).
- [X] T050 [US5] Broadcast `data-model.md` `Activity.stage = Settled`, `Submission.confirmedWinner`, student ID and group win state in `apps/server/src/realtime/settlement-events.ts` (F-15).
- [X] T051 [US5] Implement settlement UI using `data-model.md` `Activity.stage`, `Submission.confirmedWinner`, and student/group win state in `apps/web/src/teacher/Settlement.tsx` and `apps/web/src/student/SettlementResult.tsx` (F-15).
- [X] T052 [P] [US5] Add privacy/result tests proving no settled state reaches students before settlement and no post-settlement reject loopholes exist in `apps/server/test/realtime/settlement.test.ts` (F-12, F-15).

**Checkpoint**: Queue-drained, confirmed settlement reveals only first-place and own-group outcome.

## Phase 8: US6 — Google Sheets Batch Write-back

**Goal**: After settlement, queue and batch first-place answers to the original Guided Notes with RAW writes and bounded retries.

**Independent Test**: Use two differently located worksheets and mock/real test Sheets; verify rescan, merged top-left writes, RAW, queued status and retry limit.

- [X] T053 [P] [US6] Add write-back contract tests using two test Guided Notes and `data-model.md` `AnswerLocation.sheetName`, `AnswerLocation.row`, `AnswerLocation.column`, `AnswerLocation.isMerged`, and `AnswerLocation.placeholderText` in `apps/server/test/guided-notes/write-back.test.ts` (F-17, F-19).
- [X] T054 [US6] Implement settlement-gated write-back job creation and `data-model.md` `WriteBackJob.status` transitions in `apps/server/src/guided-notes/write-back-service.ts` (F-17).
- [X] T055 [US6] Implement workbook rescan and dynamic resolution for `data-model.md` `AnswerLocation.sheetName`, `AnswerLocation.row`, `AnswerLocation.column`, `AnswerLocation.isMerged`, and `AnswerLocation.placeholderText` in `apps/server/src/guided-notes/write-back-resolver.ts` (F-17).
- [X] T056 [US6] Implement one `spreadsheets.values.batchUpdate` call with RAW mode using resolved `data-model.md` `AnswerLocation.sheetName`, `AnswerLocation.row`, `AnswerLocation.column`, and `AnswerLocation.isMerged` in `apps/server/src/guided-notes/batch-update.ts` (F-17).
- [X] T057 [US6] Implement write-back queue using `data-model.md` `WriteBackJob.status` and `WriteBackJob.attemptCount`, with at most 3 total attempts and increasing retry delay in `apps/server/src/guided-notes/write-back-worker.ts` (F-17).
- [X] T058 [US6] Implement `POST /api/activities/write-back` and UI updates for `data-model.md` `WriteBackJob.status = Queued|Writing|Completed|Failed`, including `Failed` after 3 failed attempts, in `apps/server/src/guided-notes/write-back-routes.ts` and `apps/web/src/teacher/WriteBack.tsx` (F-17).
- [X] T059 [P] [US6] Add Sheets integration tests verifying no fixed sheet name/cell/row/column is accepted from callers and credentials stay out of repository logs in `apps/server/test/guided-notes/write-back-security.test.ts` (F-17, F-19).

**Checkpoint**: Only settlement-completed winners are batch-written to freshly scanned locations, with bounded retry/status feedback.

## Phase 9: US7 — F-18 Pressure Test

**Goal**: Provide repeatable test-server/test-database pressure validation.

**Independent Test**: Run `npm run test:stress` and verify 100 generated students, 3-second long-answer burst, continuous unique sequence and correct rank.

- [X] T060 [P] [US7] Add generated virtual `data-model.md` `Student.studentId` and `Student.groupName` identities using no external data in `scripts/stress-test/generate-load.js` (F-18).
- [X] T061 [US7] Implement approximately 2000-character same-question submission burst, using `STRESS_TEST_PORT=3101` and `STRESS_TEST_DB_PATH=./test-data/stress-test.sqlite`, with a guard rejecting formal/development database targets in `scripts/stress-test/run.js` (F-18).
- [X] T062 [US7] Add assertions for `data-model.md` `Submission.sequence`, `Submission.receivedAtNs`, `Submission.judgedAtNs`, no missing records, and rank tie-break in `scripts/stress-test/verify.js` (F-18).
- [X] T063 [US7] Add `test:stress` npm script and test environment safeguards for `STRESS_TEST_PORT=3101` and `STRESS_TEST_DB_PATH=./test-data/stress-test.sqlite` in `package.json`, `.env.example`, and `scripts/stress-test/config.js` (F-18).

**Checkpoint**: `npm run test:stress` is repeatable and touches no formal server/database data.

## Phase 10: Polish

- [X] T064 Write `README.md` with prerequisites, `.env` setup for `TEACHER_USERNAME`, `TEACHER_PASSWORD`, Google service-account key path, test server/database setup, startup commands and credential exclusion warnings (F-01, F-19).
- [X] T065 Add manual demo/test recording in `docs/manual-test-record.md`, covering F-01/F-04/F-05 import and login, F-02/F-03/F-16 reconnect, F-13/F-14 live rank, F-15 settlement and F-17 write-back.
- [X] T066 Run quickstart scenarios and document pass/fail evidence for F-01–F-19 in `specs/001-classroom-response-system/quickstart.md` and `docs/manual-test-record.md`.

## Phase 11: Approved Additional Features

F-28, F-25, F-21 and F-22 are approved. Implementation tasks below are gated on confirmation
of the confirmed A1–A5 decisions in `spec.md` and completion of the diagram gate; do not
implement features outside their confirmed scope.

- [X] T067 [P] [F-28, F-25, F-21, F-22] Update `diagrams/class.puml`, `diagrams/component.puml`, and `diagrams/sequence.puml` and regenerate their PNGs. Show Question countdown fields and synchronized countdown behavior, CSV export flow and confirmed formatting, teacher-only GroupScore data, and AnswerDraft existing only in student frontend page state; keep F-20/F-23/F-24/F-26 excluded. This gate must finish before implementation tasks.

### F-28 — Preserve Unsent Draft

- [ ] T068 [P] [F-28] Add a student UI test proving another student's submission update does not clear the current student's `data-model.md` `AnswerDraft.studentId`, `AnswerDraft.questionNumber`, or `AnswerDraft.answerText` in `apps/web/src/student/AnswerForm.test.tsx`.
- [ ] T069 [F-28] Preserve `data-model.md` `AnswerDraft.answerText` across realtime updates caused by another student's submission in `apps/web/src/student/AnswerForm.tsx`; retain only in the open page and do not persist across reloads or devices.

### F-25 — CSV Export

- [ ] T070 [P] [F-25] Add export contract tests proving settled-only access and exact `data-model.md` `CsvExportRow` field order with one row per exported answer in `apps/server/test/exports/csv-export.test.ts`.
- [ ] T071 [F-25] Implement the teacher-authorized settled-only `GET /api/activities/export.csv` and a teacher download control using `data-model.md` `CsvExportRow`, exact function-table columns, confirmed A2/A3 formatting, ordering and formula-safety rules in `apps/server/src/exports/csv-export-route.ts`, `apps/server/src/exports/csv-export-service.ts`, and `apps/web/src/teacher/CsvExport.tsx`.

### F-21 — Per-Question Countdown

- [ ] T072 [P] [F-21] Add tests for `data-model.md` `Question.countdownMode`, `Question.customSeconds`, `Question.openedAtNs`, `Question.deadlineAtNs`, and `Question.state`, verifying refresh restoration and server-time expiry closes only the selected question and drains its queue without settling the activity in `apps/server/test/questions/countdown.test.ts`.
- [ ] T073 [F-21] Implement server-authoritative independent countdowns for `data-model.md` `Question.countdownMode`, `Question.customSeconds`, `Question.openedAtNs`, `Question.deadlineAtNs`, and `Question.state`, broadcasting timer state, rendering countdowns in teacher/student question views, restoring remaining time after refresh, and using the existing stop-receipt/queue-drain path in `apps/server/src/questions/countdown-service.ts`, `apps/server/src/realtime/activity-events.ts`, `apps/web/src/teacher/`, and `apps/web/src/student/`.

### F-22 — Group Scoreboard

- [ ] T074 [P] [F-22] Add tests proving `data-model.md` `GroupScore.score` counts only `Submission.confirmedWinner` entries, aggregates by `GroupScore.groupName`, and counts each current `Question.questionNumber` scoring unit once in `apps/server/test/activity/group-scoreboard.test.ts`.
- [ ] T075 [F-22] Implement the derived `data-model.md` `GroupScore.groupName`, `GroupScore.score`, and tied-rank projection, teacher-only scoreboard update and display from confirmed winners only in `apps/server/src/activity/group-scoreboard-service.ts`, `apps/server/src/realtime/scoreboard-events.ts`, and `apps/web/src/teacher/GroupScoreboard.tsx`; do not implement F-20.

## Phase 12: Unapproved Optional Features — Do Not Implement

- [ ] T076 OPTIONAL [F-20] Define question-set import/submission/write-back acceptance and data shape; keep `題組範本尚未支援` unless explicitly approved.
- [ ] T077 OPTIONAL [F-23] Define fairness-delay settings and tie/settlement behavior; no implementation assumptions.
- [ ] T078 OPTIONAL [F-24] Define teacher rejection/replacement and reversal workflows; no implementation assumptions.
- [ ] T079 OPTIONAL [F-26] Define per-question reveal control and hidden-state behavior; no implementation assumptions.

## Dependencies

- T001–T013 foundational setup; T003/T011/T013 must preserve the Diagram First and secret-isolation gates.
- US1 depends on T006–T013.
- US2 depends on T010–T012 and US1 activity state.
- US3 depends on T024–T028 and T032 receive foundation.
- US4 depends on US3 queue/ranking and T010 Socket.IO.
- US5 depends on US3 queue drain and US4 aggregator.
- US6 depends on US5 settlement and T013 Google client.
- US7 depends on US3 receive/queue plus test server/database from T008/T010.
- Polish depends on US1–US7. Approved optional tasks have the feature-specific dependencies
  below; unapproved T076–T079 remain blocked.
- T067 must complete before T069, T071, T073 and T075.
- T068 depends on T027 and T040; T069 depends on T067 and T068.
- T070 depends on T015, T037 and T052; T071 depends on T021, T067 and T070.
- T072 depends on T020, T022 and T041; T073 depends on T021, T027, T067 and T072.
- T074 depends on T038 and T052; T075 depends on T021, T067 and T074.
- T076–T079 remain blocked until their respective F-20/F-23/F-24/F-26 features are approved.

## Parallel Opportunities

- T004 and T005 can run in parallel after setup.
- T006, T009 and T012 can run in parallel once project structure exists.
- Within US1, T014/T016/T019 are independent test-authoring tasks.
- Within US3, T029, T035 and T039 can be authored in parallel.
- T042 and T047 can be authored independently for US4 and US5 after foundation.
- T053 and T060 can be started in parallel in US6 and US7.
- T068, T070, T072 and T074 can be authored independently after their listed core dependencies;
  each feature implementation follows its own test task and the T067 diagram gate.

## Implementation Strategy

### MVP

Complete Setup and Foundational, then US1→US2→US3; this yields teacher import/control and student receipt/ranking core. Continue US4→US5→US6, then US7 before Polish.

### Optional

After core stories pass and T067 is complete, implement approved F-28, F-25, F-21 and F-22
in dependency order. A1–A5 are confirmed; do not implement unapproved F-20, F-23, F-24 or F-26.
