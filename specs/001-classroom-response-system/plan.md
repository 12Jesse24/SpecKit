# Implementation Plan: Classroom Guided Notes Quick Response

**Branch**: `001-classroom-response-system`  
**Date**: 2026-11-28

## Summary

Build a local React/Vite/TypeScript, Express, Socket.IO and SQLite application.
Teacher authentication uses `TEACHER_USERNAME` and `TEACHER_PASSWORD` from `.env`.
The only current activity is recreated from a Guided Notes import after explicit confirmation
if older records exist. Students log in with normalized student ID and group text.

The submission pipeline is:

1. Capture `process.hrtime.bigint()` and an incrementing sequence before any await.
2. If the question is Open, enqueue and return `已送出`; if Closed, return `已截止`.
3. A single background worker consumes sequence order, ignores duplicate student+question keys,
   validates, and stores the server judgment record.
4. Core judgment time equals receipt time. Equal times use the lower sequence.
5. Settlement closes open questions, stops receipt, drains the queue, and confirms winners.

## Architecture

```text
React + Vite + TypeScript
├── Teacher: login, import, question control, live rank, settle, write-back
└── Student: student/group login, answer, lock/status, reconnect, settled result
                         HTTP + Socket.IO
                                ▼
Express + TypeScript server
├── Teacher authentication
├── Current-activity service
├── Student login/reconnect
├── Question state service
├── Submission receipt and queue
├── Single worker / ranking / settlement
├── Privacy-filtered realtime gateway
└── Guided Notes scan/write-back service
             ├── SQLite
             └── Google Sheets API
```

## Activity and Authentication

- Activity stages: `Preparing`, `Running`, `Settled`.
- Question stages: `Closed`, `Open`.
- Every question begins `Closed`.
- Only teacher-authenticated HTTP and Socket.IO operations may import, start, open/close,
  settle or write back.
- Guided Notes import creates the sole current activity. Existing records require explicit
  teacher confirmation and are cleared before import.
- No invite code, preloaded roster or student-selectable group list is present.

## Student Identity and Submission

- Login input is `studentId` and `groupName`.
- Trim whitespace and uppercase both values before identity/group persistence.
- A repeated `studentId` is reconnect, retaining submissions and locks.
- A mismatched group is rejected; a reconnect cannot change group.
- Submission uniqueness is `(studentId, questionNumber)` for the current activity.
- Same group members submit separately.

## Receipt and Queue

- Reception must execute timing and sequence capture synchronously before any `await`.
- The receipt timestamp uses `process.hrtime.bigint()`.
- The sequence is incremented once per received HTTP/Socket request.
- Open question: enqueue and immediately respond `已送出`.
- Closed question: immediately respond `已截止`, without queueing.
- A single worker consumes queue entries by sequence.
- Duplicate keys are ignored, retaining the first worker-valid record.
- Core judging has zero delay: `judgedAtNs = receivedAtNs`.
- Ranking uses judged time first and lower sequence second.
- Display timestamps use milliseconds.

## Settlement and Privacy

- Settlement automatically closes all open questions.
- Receipt is stopped and the queue is drained before winners are confirmed.
- Running/provisional ranking may be shown to the teacher.
- Students receive only their own status before settlement.
- After settlement, students receive each confirmed first place and whether their group won.
- Refresh or reconnect returns server state and locks.

## Teacher Realtime Aggregation

- The teacher sees question rank, student ID, group, and answer.
- The server aggregates updates every 300 milliseconds before Socket.IO push.
- It does not push a full update for every individual submission.

## Google Sheets

- Credential path is configured by `.env` and the existing ignored `secrets/` directory.
- Scan all worksheets for the header row containing `題號` and `作答`.
- Numeric question-number rows define questions. No fixed sheet name or coordinates are used.
- Merged answer cells write to the top-left.
- Blank or placeholder-bearing answer locations follow the confirmed scan/placeholder rules.
- Write-back occurs only after settlement and batches values with
  `spreadsheets.values.batchUpdate`, `RAW` input mode.
- Queue write jobs and execute at most 3 total attempts:
  attempt 1 is initial write, attempt 2 is the first retry, and attempt 3 is the second retry.
  Retry delay increases. After 3 failed attempts set `WriteBackJob.status = Failed`.
- `WriteBackJob.attemptCount` is the number of attempts already executed.
- UI states are `寫入中`, `完成`, `失敗`.
- The stress-test server port is `STRESS_TEST_PORT=3101`; the stress-test SQLite file is
  `STRESS_TEST_DB_PATH=./test-data/stress-test.sqlite`. The stress test must never clear or
  modify formal/development data.

## Persistence

- SQLite stores the current activity, teacher session state, student identities, questions,
  answer locations, queue records, submissions, ranking and settlement state.
- SQLite remains persistence storage but is not the primary first-arrival clock/ordering
  mechanism. Server receipt time and sequence decide ordering.
- Do not persist invite codes, group rosters, audit history, activity snapshots or
  semester-retention metadata.

## Testing

- Vitest/Supertest, Socket.IO client tests and temporary SQLite.
- Verify teacher unauthorized rejection, student normalization/reconnect, duplicate identity,
  open/closed receipt, queue order, equal-time sequence tie-break, settlement drain,
  privacy, write-back and retries.
- Add `scripts/stress-test` as a repeatable `npm run test:stress` pressure script.
  It generates 100 virtual student IDs and groups in code, sends approximately 2000-character
  answers to the same question within 3 seconds, and connects only to a test server and test
  database. It verifies sequences are unique and continuous, no receive/queue records are lost,
  and ranking follows judgment time first and sequence tie-break second.
- Test two differently located single-question Guided Notes workbooks.
- Verify no fixed worksheet names or coordinates are used.
- Add focused tests for F-28 draft preservation, F-25 CSV formatting and ordering,
  F-21 server-time expiry/reconnect, and F-22 confirmed-winner scores and ties.

## Approved Additional Feature Design

F-28, F-25, F-21 and F-22 are approved, with decisions A1–A5 confirmed in `spec.md`.

- **F-28**: Keep unsent answer text in the current student page state and do not clear or
  overwrite it in response to another student's submission or any server-pushed update.
  Do not use `localStorage`; refresh and cross-device persistence are not supported.
- **F-25**: After settlement, an authenticated teacher downloads one CSV row per saved answer.
  Use UTF-8 with BOM, comma delimiters, and standard quoting. Prefix answer values starting
  with `=`, `+`, `-`, or `@` with a single quote in the export only. Times are milliseconds
  elapsed since the question opened; delay is `0`. The final column is `第一名` or `否`.
  Sort by question number, then sequence. The CSV headers and order are exactly:
  題號、流水號、收件時間（毫秒）、學號、組別、答案、延遲、判定時間、順位、
  是否第一名／駁回.
- **F-21**: Store each question's timer mode, optional custom seconds, `openedAtNs` and
  `deadlineAtNs`. Custom values are integers from 1 through 3600. Opening records server
  monotonic time and starts the server-authoritative timer, synchronized to teachers and
  students. Expiry closes only that question; it does not settle the activity. Manual close
  cancels the timer, reopening starts the full duration again, and reconnect computes remaining
  time from server state.
- **F-22**: Derive a teacher-only group scoreboard from confirmed winners. Each confirmed
  first place adds one point; update after confirmation. Equal scores share a rank.
  F-20 remains unapproved and no question-set support is added.

No separate persistent export job or draft table is required by the function-table text;
their proposed representations are described in `data-model.md`.

## Unapproved Additional Features

F-20 question-set support, F-23 fairness delay, F-24 teacher review/replacement and F-26
per-question reveal control remain unapproved and are not implementation scope.
F-27 is satisfied by the current-activity replacement and confirmation flow.

## Constitution and Diagram Gates

Diagram First remains blocking. The class, component and sequence PlantUML sources and PNG
outputs must reflect teacher login, student ID/group login, receive time/sequence,
queue/ranking, settlement, privacy and write-back.
Task T067 has updated and reviewed all three diagram sources and PNGs for confirmed decisions
A1–A5. These diagrams remain the required gate before implementing F-28, F-25, F-21 and F-22.
