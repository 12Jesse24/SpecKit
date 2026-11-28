# Quickstart Validation

This guide describes the planned local demonstration and validation flows. No
application code or implementation tasks are executed as part of this documentation
update.

## Prerequisites

- Node.js LTS and npm, with versions recorded in the repository
- Google Sheets API access configured in a local `.env` file
- A Google Sheet using the supported single-question Guided Notes template
- A question table with 「題號」 and 「作答」 headers on any worksheet
- `.env` excluded by the repository root `.gitignore`

## Run Locally (planned)

From the repository root:

```text
npm install
npm run dev
```

The planned development command starts the Vite teacher/student client and Express
server. SQLite stores activity, question, group, participant, answer-location, and
submission data. Socket.IO synchronizes activity/question stages and submission
notifications on the local application.

## Scenario 1: Guided Notes Workbook Scan

1. Import a spreadsheet with the supported single-question template. Put the table
   on a worksheet with a non-default name and move its header row/columns.
2. Verify 「題號」 / 「作答」 discovery and numeric question rows.
3. Try a missing header, duplicate/non-consecutive numbers, and a count mismatch.
4. Import a question-set template with vertically merged question numbers and
   「（1）」 / 「（2）」 answer labels.

**Expected**:

- All worksheets are scanned; sheet names, header rows, and columns are not fixed.
- Question numbers/count derive from numeric starts. Each question spans until the
  next numeric question number; text-bearing prompt rows identify answer locations.
- The single-question import requires only question numbers; prompt text is optional.
- Missing headers, duplicate/gapped question numbers, and count mismatch fail with
  an explicit reason.
- The question-set template is rejected with 「題組範本尚未支援」 and creates no
  writable activity or answer writes.
- The data model can represent multiple `AnswerLocation` records per question,
  including subIndex and placeholderText.

## Scenario 2: Join and Choose a Group

1. Create a Preparing activity and its group choices.
2. Join with an invite code, display name, and selected group.
3. Try an invalid invite code and a missing group selection.

**Expected**:

- Valid students join without a preloaded roster or preassigned group.
- Invalid join requests are rejected explicitly.
- Students see the synchronized activity and question stages.

## Scenario 3: Question Control and Concurrent Answers

1. Start the activity and confirm every question is initially Closed.
2. Open a question manually.
3. Submit nearly simultaneously from at least 20 groups; also submit twice from one
   group.

**Expected**:

- Only submissions while the activity is Running and question is Open are accepted.
- A group can submit only once per question; later attempts are rejected.
- Other groups may submit independently, but exactly one group is the winner.
- The winner is selected by SQLite transaction commit order.
- The teacher sees each accepted answer in real time.
- Students do not see competitor answers or winner identity before activity end.

## Scenario 4: End, Results, and Write-Back

1. End the activity and view results from student clients.
2. Write single-question winning answers back to the original Google Sheet.
3. Verify a merged answer cell writes to the merged range's top-left cell.
4. Include an answer beginning with `=` and verify it is stored literally.
5. Attempt write-back after a question-set import was rejected.

**Expected**:

- Ended stage is synchronized and no new answer is accepted.
- Students can see results after end.
- Single-question answers are written to locations rediscovered by scanning all
  worksheets and the current header row.
- Writes use RAW input mode.
- Unsupported question-set imports produce no activity write-back.

## Required Diagram Gate

Before application implementation, review the current spec, plan, data model, and
[activity-contract.md](./contracts/activity-contract.md), then review all six
diagram artifacts:

- `diagrams/component.puml` and `diagrams/component.png`
- `diagrams/class.puml` and `diagrams/class.png`
- `diagrams/sequence.puml` and `diagrams/sequence.png`

Each PNG must be regenerated from its matching PlantUML source after approved
changes. No application implementation is considered ready until this gate passes.

