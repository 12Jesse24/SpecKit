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
answer locations, and submissions in SQLite. Accept at most one answer per
group/question. Assign the first accepted group as the sole winner inside the same
transaction.

**Rationale**: A transaction and unique constraints prevent same-group duplicates
and multiple winners when submissions race. The committed transaction order is
authoritative, not client time or socket arrival order.

**Alternatives considered**: In-memory locks and client-side timestamps do not
provide durable database-enforced uniqueness.

## Decision: Scan all worksheet tables

**Decision**: Search every worksheet for a row containing both 「題號」 and
「作答」, derive the columns from those headers, and find numeric question starts
and text-bearing question rows below them. Worksheet names and coordinates are not
fixed.

**Rationale**: This matches the single-question Guided Notes format and allows the
sheet/tab and table position to change. A single-question row has one answer
location; its merged range resolves to the top-left cell.

**Validation**: Missing headers, duplicate or non-consecutive question numbers,
question-count mismatch, and unsupported question-set layouts fail explicitly.
Question-set imports return 「題組範本尚未支援」 and perform no writes.

**Data model boundary**: Keep one-to-many `AnswerLocation` records per question
with question number, optional subIndex, sheet name, row, column, merged state, and
placeholder text. This preserves question-set subanswer structure while the
question-set import/submission flow remains unsupported.

**Write-back**: The current single-question template writes a winning answer into
its scanned answer cell; merged cells use their top-left cell. For future supported
question-set answers, preserve labels such as 「（1）」 and append the answer.
Use Google Sheets `RAW` input mode.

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

