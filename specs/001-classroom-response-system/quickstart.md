# Quickstart Validation

This guide covers local validation. The verification record is maintained in
`docs/manual-test-record.md`; the stress scenario uses a dedicated test server/database and
does not call Google Sheets.

## Prerequisites

- Node.js LTS and npm
- Google Sheets API service account
- `.env` containing:
  - `TEACHER_USERNAME`
  - `TEACHER_PASSWORD`
  - `GOOGLE_SERVICE_ACCOUNT_KEY_FILE`
  - `STRESS_TEST_PORT=3101`
  - `STRESS_TEST_DB_PATH=./test-data/stress-test.sqlite`
- A supported single-question Google Sheet
- `.env`, `credentials.json`, service-account key files and `secrets/` excluded by Git

## Teacher Login

1. Set teacher credentials only in `.env`.
2. Log in with `TEACHER_USERNAME` and `TEACHER_PASSWORD`.
3. Attempt an unauthenticated teacher HTTP route and Socket.IO event.

**Expected**: Both are rejected.

## Guided Notes and One Current Activity

1. Import a single-question Sheet with a non-default worksheet name and moved headers.
2. Confirm import creates the only current `Preparing` activity.
3. Import a second differently located Guided Notes while the first exists.
4. Confirm import prompts for clearing old records.

**Expected**:

- Headers and answer locations are discovered dynamically.
- No fixed worksheet name or cell coordinate is used.
- Confirmation clears the old activity records before the new activity is created.
- Missing header or invalid question numbering returns a clear reason.

## Student Login and Reconnect

1. Log in with ` 115522000 ` and ` g1 `.
2. Verify server-normalized identity `115522000` and `G1`.
3. Submit before a question opens and verify `等待老師發布題目`.
4. Reconnect with the same student ID and group.
5. Attempt reconnect with the same ID and a different group.

**Expected**:

- Same ID/group reconnect retains answer and lock state.
- Same ID/different group is rejected and cannot change the original group.

## Open, Receive, Queue and Rank

1. Start the activity and confirm every question is Closed.
2. Open one question.
3. Send 100 個虛擬學生 answers within 3 seconds, including long text.
4. Submit duplicate student/question pairs and close the question.

**Expected**:

- Open questions return `已送出`; Closed questions return `已截止`.
- Receipt captures server nanosecond time plus non-repeating sequence before awaits.
- Duplicate student/question entries are ignored.
- Core judgment time equals receipt time.
- Equal judgment times sort by lower sequence.
- Running ranking is provisional; settlement only confirms after queue drain.

## Privacy and Teacher Aggregation

1. Before settlement, log in as one student and view own status.
2. Open the teacher console.

**Expected**:

- Students receive no other student's or group's answer.
- The teacher receives rank, student ID, group and answer.
- Teacher ranking is pushed approximately every 300 ms, not for every submission.

## Settlement and Write-back

1. Have the teacher press settlement.
2. Observe open questions close, receipt stop and queue drain.
3. View students' settled results.
4. Trigger write-back to the original Sheet.

**Expected**:

- Students see every confirmed first place as `學號・組別`.
- Students see whether their own group won.
- Write-back is queued and batch-updated with RAW mode.
- Merged cells write to top-left.
- Write-back uses at most 3 total attempts with increasing delay:
  - Attempt 1 is the initial write.
  - Attempt 2 is the first retry.
  - Attempt 3 is the second retry.
  - Only after all 3 attempts fail is `WriteBackJob.status` set to `Failed`.
- UI shows `寫入中`、`完成` or `失敗`.

## Repeatable Pressure Test

Run `npm run test:stress`, which executes `scripts/stress-test`.
The script generates 100 個虛擬學生 and their groups in code, sends approximately
2000-character answers to the same question within 3 seconds, and uses only the test server
at `STRESS_TEST_PORT` and the test database at `STRESS_TEST_DB_PATH`. Verify:

- sequence values are unique and continuous,
- no receive or queue records are missing,
- duplicate student/question keys retain the first record,
- ranking matches judgment time first and sequence tie-break second,
- no formal environment data or formal database records are touched.

## Recorded Verification

Run date: 2026-11-29.

| Check | Result | Evidence |
|---|---|---|
| Workspace tests | PASS | `npm test` |
| TypeScript validation | PASS | `npm run typecheck` |
| F-18 isolated pressure test | PASS | 100 個虛擬學生, 100 completed submissions, all request bodies dispatched within 3 seconds, continuous sequences and provisional winner verified |
| Secret exclusions | PASS | `.env`, `credentials.json`, and the stress-test database are ignored; `.env.example` remains trackable |
| Live Google Sheets write | NOT RUN | Write-back contract/security tests use a mock client to avoid modifying an external workbook |

Per-requirement test evidence and the manual-demo limitation are listed in
`docs/manual-test-record.md`.
