<!--
Sync Impact Report:
- Version change: 1.1.0 → 1.2.0
- Modified principles: none
- Added principles:
  - VI. Diagram First Development
  - VII. PlantUML Design Artifacts
  - VIII. Design-Code Consistency
  - IX. Team Collaboration
  - X. Functional Testing
- Added principles:
  - XI. Server-Ordered Submission
  - XII. Authentication and Secret Isolation
- Added sections: none
- Removed sections: none
- Follow-up TODOs: none
-->
# Vibe Coding Classroom Response System Constitution

## Core Principles

### I. Specification-Driven Development
Every feature MUST begin with a written specification that defines the user need,
scope, acceptance criteria, and measurable success criteria. Implementation MUST
remain traceable to those requirements, and uncovered assumptions MUST be recorded
for clarification before design proceeds.

### II. Test-First Delivery
Tests MUST be identified or written before implementation when feasible, and they
MUST cover the behavior and edge cases described by the specification. New behavior
MUST remain uncommitted until its targeted tests pass; existing behavior MUST not be
broken by unrelated changes.

### III. Small, Reviewable Changes
Implementation MUST favor the smallest complete change that satisfies the
requirements. Public interfaces and architectural decisions MUST be explicit,
documented, and justified when they introduce avoidable complexity.

### IV. Artifact Consistency
Specifications, plans, tasks, and implementation artifacts MUST agree. When
requirements change, the affected artifacts MUST be updated together, and conflicting
instructions MUST be resolved or escalated before implementation continues.

### V. Quality and Reproducibility
Generated workflows and commands MUST be reproducible from the repository. Validation
MUST use the smallest relevant test or build command, with clear success criteria,
and failures MUST be reported with actionable diagnostics rather than suppressed.

### VI. Diagram First Development
System design diagrams MUST be completed and reviewed before implementation begins.
The implementation MUST NOT start until the relevant Component, Class, and Sequence
Diagrams are available and approved through the project review process.

### VII. PlantUML Design Artifacts
The project MUST maintain PlantUML source files and generated PNG images for its
Component Diagram, Class Diagram, and Sequence Diagram under `./diagrams/`. Each
`.puml` source file MUST have a corresponding `.png` output that reflects the source
at the time of review.

### VIII. Design-Code Consistency
Requirements specifications, PlantUML design diagrams, development plans, tasks,
and actual implementation MUST remain consistent. Any code or requirement change
that alters a design decision MUST update every affected artifact before that change
is considered complete.

### IX. Team Collaboration
The team MUST use GitHub for version control and collaboration. Work MUST use
branches, meaningful commits, and Pull Requests so changes can be reviewed and
merged with traceable approval.

### X. Functional Testing
The primary functions of the Vibe Coding classroom response system MUST have
corresponding test cases and acceptance criteria. Tests MUST verify observable
behavior and MUST use only requirements confirmed for the project; unspecified
features MUST NOT be invented for test coverage.

### XI. Server-Ordered Submission

Submission first-arrival order MUST be captured by the server receive path before any
await using `process.hrtime.bigint()` and an incrementing sequence. SQLite persistence
and transactions MUST NOT replace server receive timing as the primary winner mechanism.
Duplicate `(studentId, questionNumber)` submissions MUST be first-record wins and
student-facing answers MUST remain private until settlement.

### XII. Authentication and Secret Isolation

Teacher authentication MUST load `TEACHER_USERNAME` and `TEACHER_PASSWORD` from `.env`.
Unauthenticated teacher HTTP and Socket.IO operations MUST be rejected.
Google credentials, service-account keys, `.env`, `credentials.json` and `secrets/` MUST
be excluded from Git.

## Project Constraints

- The project MUST preserve the Spec Kit template and workflow structure under
  `.specify/`.
- Constitution updates MUST change only `.specify/memory/constitution.md`; resolved
  templates and application source files MUST remain unmodified by constitution
  commands.
- System design diagrams and their generated images MUST remain under `./diagrams/`;
  source and image versions MUST stay synchronized.
- GitHub branch, commit, and Pull Request practices MUST provide traceable review
  history for implementation changes.
- Markdown artifacts MUST use stable heading hierarchies and avoid unexplained
  placeholders or trailing whitespace.
- Platform-specific instructions MUST remain compatible with the installed integration
  and scripts.

## Development Workflow

- Specifications MUST define acceptance criteria and independently verifiable
  outcomes.
- Plans MUST identify affected components, data contracts, dependencies, validation
  steps, and deliberate complexity.
- Tasks MUST be actionable, dependency-ordered, and scoped to observable outcomes.
- Component, Class, and Sequence diagrams MUST be completed and reviewed before
  implementation of the designed behavior begins.
- Functional test cases and acceptance criteria MUST be defined together with the
  requirements for each primary feature.
- Pull Requests MUST verify design consistency, test coverage, and compliance with
  the constitution before merge.
- Reviews MUST verify requirement coverage, test evidence, constitution compliance,
  and artifact consistency before approval.

## Governance

This constitution supersedes conflicting repository practice for Spec Kit workflows.
Amendments require a documented change to the constitution, a semantic version
increment, and confirmation that dependent templates or commands have been assessed
for consistency. A MAJOR increment is required for backward-incompatible governance
or principle removals or redefinitions, a MINOR increment for new or materially
expanded principles or sections, and a PATCH increment for clarifications or
non-semantic refinements.

Every implementation review MUST verify compliance with the Core Principles,
Project Constraints, and Development Workflow. Violations require correction or a
documented rationale approved by the repository maintainers. Ratification and
amendment dates MUST use the ISO 8601 format `YYYY-MM-DD`.

**Version**: 1.2.0 | **Ratified**: 2026-11-26 | **Last Amended**: 2026-11-28
