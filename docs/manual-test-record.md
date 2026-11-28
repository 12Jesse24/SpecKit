# Manual Demo and Test Record

**Run date**: 2026-11-29  
**Environment**: Local Windows development; stress test uses its isolated server and SQLite file.  
**Live Google Sheets write**: Not run as part of this verification. Write-back was tested with injected mock clients to avoid changing a user spreadsheet.

## Functional evidence

| Requirement | Scenario / evidence | Result |
|---|---|---|
| F-01 | `apps/server/test/auth/teacher-auth.test.ts` — configured login and unauthenticated rejection | PASS |
| F-02 | `apps/server/test/students/student-login.test.ts` — normalized student ID and group | PASS |
| F-03 | `apps/server/test/students/student-login.test.ts` — same-ID reconnect and group mismatch | PASS |
| F-04 | `apps/server/test/guided-notes/import.test.ts` — two different fixtures and dynamic header/merged-cell scanning | PASS |
| F-05 | `apps/server/test/questions/question-state.test.ts` — teacher opens/closes selected question | PASS |
| F-06 | `apps/server/test/submissions/submit.test.ts` — student/question idempotency | PASS |
| F-07 | `apps/web/src/shared/retry.test.ts` and `status-labels.test.ts`; `AnswerForm.tsx` provides blank-answer validation and locked/sending feedback | PASS (automated helper/status tests; no separate browser interaction test) |
| F-08 | `apps/server/test/submissions/submit.test.ts` — duplicate request returns the first receipt | PASS |
| F-09 | `apps/server/test/submissions/worker.test.ts` — receipt sequence capture; `submit.test.ts` — Closed question is not queued | PASS |
| F-10 | `apps/server/test/submissions/worker.test.ts` — single-worker processing and duplicate handling | PASS |
| F-11 | `apps/server/test/submissions/worker.test.ts` and `apps/server/test/activity/settlement.test.ts` — ranking order and settlement | PASS |
| F-12 | `apps/server/test/realtime/privacy.test.ts` and `settlement.test.ts` — pre-settlement answer privacy | PASS |
| F-13 | `apps/server/test/realtime/ranking.integration.test.ts` — authenticated teacher ranking | PASS |
| F-14 | `apps/server/test/realtime/ranking-aggregation.test.ts` — 300 ms aggregation | PASS |
| F-15 | `apps/server/test/activity/settlement.test.ts` and `apps/server/test/realtime/settlement.test.ts` — queue drain and student results | PASS |
| F-16 | `apps/server/test/realtime/reconnect.test.ts` — restored state after reconnect | PASS |
| F-17 | `apps/server/test/guided-notes/write-back.test.ts` and `write-back-security.test.ts` — rescan, RAW batch update, retries and caller-coordinate rejection | PASS with mock Sheets client; live API not run |
| F-18 | `npm run test:stress` — 100 generated students, long-answer burst, sequence and winner verification | PASS; see run output |
| F-19 | `git check-ignore` — `.env`, `credentials.json`, and stress-test database ignored; `.env.example` remains trackable | PASS |

## Automated suite

- `npm test`: PASS; server 36 passed / 1 skipped, web 5 passed
- `npm run typecheck`: PASS; server, web, and shared workspaces
- `npm run test:stress`: PASS; 100 virtual students, 100 submissions, request bodies sent in 45 ms, queue drained and ranking checks passed

The live browser/Google Sheets demo remains a user-operated manual check because it writes
to an external spreadsheet. No real credentials or spreadsheet identifiers are recorded here.
