# Phase 0 Research

## Decision: Server-received submission order

At receive time, the server captures `process.hrtime.bigint()` and an increasing sequence
before the first await. Open questions enqueue and return `已送出`; Closed questions return
`已截止`. SQLite persists records but does not independently decide first arrival.

Core judgment time equals receipt time. Equal judgment times sort by lower sequence.

## Decision: Student identity

Students log in with normalized student ID and group text. Both are trim and uppercase.
A repeated student ID is reconnect and retains submission/lock state. A different group
is rejected and cannot change the original group.

## Decision: Single worker and deduplication

A single background worker consumes queue entries in sequence order. The worker ignores
duplicate `(studentId, questionNumber)` keys, retaining the first worker-valid record.

## Decision: Activity and settlement

Only one current activity exists. Importing a Guided Notes workbook creates a new activity
after confirmation that older activity records will be cleared.

Stages are `Preparing`, `Running`, `Settled`; question states are `Closed`, `Open`.
Settlement closes open questions, stops receive, drains queued records and confirms winners.

## Decision: Privacy and teacher aggregation

Before settlement, students receive only their own status. The server sends teacher ranking
rows at approximately 300 ms intervals. Teacher rows include rank, student ID, group and
answer. After settlement, students see confirmed winners and whether their own group won.

## Decision: Write-back

Settlement unlocks teacher-triggered batch write-back. The server rescans all worksheets,
uses RAW mode and merged top-left locations, batches with `spreadsheets.values.batchUpdate`,
and retries failed jobs at most 3 times with increasing delay.

## Decision: Credentials

Teacher credentials come from `TEACHER_USERNAME` and `TEACHER_PASSWORD` in `.env`.
Google credentials come from the configured service-account key file. `.env`,
`credentials.json`, service-account keys and `secrets/` remain untracked.

## Removed or superseded decisions

- Invite codes and student-selected group lists were removed.
- Display-name join identity was removed.
- Per-group/per-question submission limits were removed.
- SQLite transaction commit order is not the primary winner mechanism.
- Semester retention, audit events and activity snapshots remain out of scope.
