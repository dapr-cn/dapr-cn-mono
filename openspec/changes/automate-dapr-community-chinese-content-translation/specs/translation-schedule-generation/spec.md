# Spec Delta

## Purpose

Defines how HAGI Code scheduled-task plans and their master and worker prompts for Chinese documentation translation are rendered from one config and checked, so a new version or backlog is added by configuration and an unsafe or drifted plan is caught before it runs.

## ADDED Requirements

### Requirement: Plans and prompts are rendered from one config
The system SHALL render each plan under `.hagicode/plans/` and each master and worker prompt under `.hagicode/prompts/` from `.hagicode/schedule/translation-schedule.yaml` and the shared templates. An entry SHALL name a version, a scope (`current` or `historical`), a run mode (`window` or `drain`), and the schedule and parallelism values.

#### Scenario: Entry for a registered version is rendered
- **GIVEN** a config entry for version `v1.19`, scope `current`, mode `window`
- **WHEN** the operator runs the render command
- **THEN** one plan file and one master and one worker prompt are produced for that entry, and their target repositories are `repos/v1.19_zh` (write) and `repos/v1.19` and `repos/agent-skills` (read)

#### Scenario: Version is not registered
- **WHEN** an entry names a version whose source or `_zh` repository is not registered in `.hagicode/monospecs.yaml`
- **THEN** rendering fails with an error naming the entry and the missing repository, and no file is written

### Requirement: Rendering defaults to a dry run
The render command SHALL print, per target file, whether it is new, changed or unchanged, and SHALL write nothing unless `--write` is given. Writes SHALL be limited to paths under `.hagicode/plans/` and `.hagicode/prompts/`.

#### Scenario: Dry run
- **WHEN** the render command runs without `--write` and one plan differs from its rendered output
- **THEN** the output marks that file as changed, shows what differs, exits with code 0 and leaves every file unmodified

#### Scenario: Write stays inside the allowed paths
- **WHEN** the render command runs with `--write`
- **THEN** every created or changed file is under `.hagicode/plans/` or `.hagicode/prompts/`, and no file elsewhere in the repository is touched

### Requirement: Rendering is deterministic and parameter complete
Rendering twice from the same config and templates SHALL give byte-identical files. A rendered file SHALL NOT contain an unresolved placeholder.

#### Scenario: Second render changes nothing
- **WHEN** the render command runs with `--write` twice in a row
- **THEN** the second run reports every file as unchanged

#### Scenario: Missing parameter
- **WHEN** a template placeholder has no value in the config entry
- **THEN** rendering fails naming the placeholder and the entry, and writes nothing

### Requirement: Check reports drift from the rendered output
The check command SHALL be read-only and SHALL fail when a plan or prompt differs from what the config and templates render, or when a plan or prompt exists in the managed folders without a config entry.

#### Scenario: Hand-edited prompt
- **WHEN** a generated prompt was edited by hand after rendering
- **THEN** the check exits non-zero and names the file and that it differs from the rendered output

#### Scenario: Unmanaged duplicate plan
- **WHEN** `.hagicode/plans/` holds a plan that no config entry produces
- **THEN** the check exits non-zero and names the file as unmanaged

### Requirement: Check enforces the safety rules of a plan
The check command SHALL fail a plan unless its only write target is the entry's `_zh` repository, its sources and `agent-skills` are read targets, its prompt files exist, and its master prompt forbids push, branch creation, pull requests and `--no-verify`.

#### Scenario: Plan writes to an upstream source
- **WHEN** a plan lists `repos/v1.19` with write access
- **THEN** the check exits non-zero and names the plan and the repository

#### Scenario: Prompt allows pushing
- **WHEN** a master prompt lacks the forbidden-operations rule or tells the session to push
- **THEN** the check exits non-zero and names the prompt

#### Scenario: Referenced prompt is missing
- **WHEN** a plan points to a prompt file that does not exist
- **THEN** the check exits non-zero and names the plan and the missing path

### Requirement: Check never modifies anything
The check command SHALL NOT create, modify or delete any file, run `git`, start a HAGI Code session or contact the network.

#### Scenario: Clean run leaves the tree unchanged
- **WHEN** the check runs on a passing configuration
- **THEN** it exits 0 and the working tree is identical before and after

### Requirement: Historical scope reuses the flow with another target
A `historical` entry SHALL render the same plan structure as a `current` entry, with the older version's repositories as targets and a prompt that states the scope, and SHALL NOT enable any operation that a `current` entry forbids.

#### Scenario: v1.17 historical entry
- **GIVEN** an entry for version `v1.17`, scope `historical`
- **WHEN** it is rendered and checked
- **THEN** the plan targets `repos/v1.17_zh` for writing and `repos/v1.17` for reading, and the check passes with the same safety rules as for `v1.19`
