# Quickstart Validation

This guide describes the planned local demonstration and validation flows. No
application code or implementation tasks are executed as part of the current
documentation update.

## Prerequisites

- Node.js LTS and npm, with versions recorded in the repository
- Google Sheets API access configured in a local `.env` file
- A Google Sheet using either supported Guided Notes template:
  - Single-question
  - Question-set-plus-single-question
- Each answer blank has a question-numbered marker such as `{{ANSWER:Q12}}`
- `.env` is excluded by the repository root `.gitignore`

## Run Locally (planned)

From the repository root:

```text
npm install
npm run dev
```

The planned development command starts the Vite teacher/student client and Express
server. SQLite stores activity, question, group, participant, and submission data.
Socket.IO synchronizes activity/question stages and submission notifications on the
local application.

## Scenario 1: Guided Notes Import

1. Import a Google Sheet using each supported template in turn.
2. Verify question numbers and answer markers are detected.
3. Try a missing, duplicate, or count-mismatched question number.

**Expected**:

- The import uses question numbers without requiring the teacher to re-enter prompt
  content.
- Question count and numbers match the Guided Notes.
- Marker cells are found by searching for marker text, not by fixed coordinates.
- Unsupported layouts and invalid numbering are rejected with a clear reason.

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

1. End the activity.
2. View results from student clients.
3. Write winning answers back to the original Google Sheet.
4. Test a missing or ambiguous marker.

**Expected**:

- Ended stage is synchronized and no new answer is accepted.
- Students can see results after end.
- Winning answers replace their matching markers in the original Sheet.
- Unanswered questions remain unchanged; missing/ambiguous markers are reported and
  never cause writes to fixed or guessed cells.

## Required Diagram Gate

Before application implementation, review the current spec, plan, data model, and
[activity-contract.md](./contracts/activity-contract.md), then review all six
diagram artifacts:

- `diagrams/component.puml` and `diagrams/component.png`
- `diagrams/class.puml` and `diagrams/class.png`
- `diagrams/sequence.puml` and `diagrams/sequence.png`

Each PNG must be regenerated from its matching PlantUML source after approved
changes. No application implementation is considered ready until this gate passes.

