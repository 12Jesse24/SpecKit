# Phase 0 Research

## Decision: Local TypeScript web application

**Decision**: Use React + Vite + TypeScript for the browser client and Express +
TypeScript for the server.

**Rationale**: This supports one teacher interface, one student interface, and a
local classroom demonstration without deployment coordination.

**Alternatives considered**: Native mobile clients and separately deployed
microservices are outside the requested scope.

## Decision: Socket.IO for synchronized activity stages

**Decision**: Use Socket.IO to distribute committed activity/question stage changes,
teacher submission notifications, and privacy-filtered group status.

**Rationale**: All connected clients can see the same stage in a local simulation.
The server remains authoritative; clients cannot assign the winner.

**Privacy rule**: The teacher receives new accepted submissions immediately.
Before activity end, a student receives only their own group's status and answer;
final results become visible after end.

## Decision: SQLite transaction selects the winner

**Decision**: Store activity, question, group, participant, Guided Notes metadata,
and submissions in SQLite. Accept at most one answer per group/question. Assign the
first accepted group as the sole winner inside the same transaction.

**Rationale**: A transaction and unique constraints prevent same-group duplicates
and multiple winners when submissions race. The committed transaction order is
authoritative, not client time or socket arrival order.

**Alternatives considered**: In-memory locks and client-side timestamps do not
provide durable database-enforced uniqueness.

## Decision: Google Sheets Guided Notes integration

**Decision**: Support Google Sheets Guided Notes with a single-question template and
a question-set-plus-single-question template. Identify questions by question number
and locate fill-in cells by named markers such as `{{ANSWER:Q12}}`.

**Rationale**: Question numbers are sufficient to connect Guided Notes to activity
questions. Searching for markers makes write-back resilient to row/column movement.
The winner's answer can be written to the original source Sheet without fixed cell
addresses.

**Validation**: Reject missing/duplicate question numbers and mismatched question
counts. Report missing/ambiguous markers instead of writing to a guessed location.

## Decision: Credentials stay local

**Decision**: Read Google Sheets API credentials from `.env` and exclude `.env` in
the repository root `.gitignore`.

**Rationale**: The integration needs credentials, but secrets must not be committed.
Any example environment file contains names/placeholders only.

## Decision: Scope exclusions

PDF/Word import/export, OCR, preloaded student rosters/group matching, teacher
correctness review, one-semester retention, audit events, and persisted activity
snapshots are not part of this feature. The activity stage is Preparing, Running, or
Ended; questions start Closed and are manually opened/closed by the teacher.

