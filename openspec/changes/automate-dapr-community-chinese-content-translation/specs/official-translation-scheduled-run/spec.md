# Spec Delta

## Purpose

Defines the scheduled HAGI Code run that adds Chinese translations of official Dapr content to the community site, covering new articles and older ones not yet translated, with a bounded scope, a verification gate and a local-only result.

## ADDED Requirements

### Requirement: A HAGI Code plan triggers the run
The system SHALL provide a HAGI Code plan file and a prompt file in the mono repository that start a session whose only writable repository is `repos/dapr-cn-site`. The plan's schedule SHALL decide when a run starts, and the prompt SHALL NOT read quota or the time of day to decide whether to start.

#### Scenario: Plan scope
- **WHEN** the plan file is read
- **THEN** `repos/dapr-cn-site` is the only target with write access, and any other repository it lists is read-only

#### Scenario: Run with nothing to do
- **WHEN** the scan returns no `new`, `backfill` or `changed` item
- **THEN** the session records a run report that says there is no backlog, changes no content and starts no commit

### Requirement: The docs-version translation flow is unchanged
The change SHALL NOT modify the plans, prompts or scripts of the docs-version translation flow (`repos/v1.17_zh`, `repos/v1.19_zh`, the `dapr-docs-*` skills), and the site run SHALL NOT write to those repositories.

#### Scenario: Existing v1.19 plan
- **WHEN** the change is complete
- **THEN** `.hagicode/plans/v1.19-quota-translation.yaml` and the `v1.19-quota-translation-*` prompts are byte-identical to before

### Requirement: A run starts from a clean, known state
The run SHALL stop without writing if the site repository has uncommitted changes, is not on its default branch, or if another run holds its run lock.

#### Scenario: Uncommitted changes present
- **WHEN** `git status` of the site repository is not clean at the start
- **THEN** the run stops, reports the paths, and changes nothing

#### Scenario: Lock held
- **WHEN** another run holds the run lock
- **THEN** the run exits without touching the lock or any content and reports the holder's run id and start time

### Requirement: Each item goes through draft, check and placement
For each picked item the run SHALL translate it into a draft outside the content tree, check the draft, and only then place it into the site content and the manifest. An item whose draft fails the check SHALL be recorded as failed with the reason and SHALL NOT be placed.

#### Scenario: Draft passes
- **WHEN** a draft passes the checks
- **THEN** it is written to its target path, the manifest entry is updated, and the draft is removed

#### Scenario: Draft fails after repair
- **WHEN** a draft still fails after two repair rounds
- **THEN** the item is recorded as failed with attempts increased by one, nothing is written to the content tree, and the run continues with the next item

### Requirement: Writes stay inside the content scope
The run SHALL write only to `src/content/site/`, `src/content/post/`, the manifest, and the run reports of the site repository. It SHALL NOT edit navigation, routes, schemas, `src/data/official-home.ts`, `public/`, existing author profiles or any existing translated entry other than a `changed` item it was picked for.

#### Scenario: New page without a menu entry
- **WHEN** a new official page is placed in `src/content/site/`
- **THEN** the navigation configuration is not edited, and the run report lists the page as needing a menu decision

### Requirement: The site verification gate must pass
After the last placement the run SHALL run the site's own verification. If it fails, the run SHALL remove only the files that this run placed, restore the manifest entries it changed, record the items as failed, and not commit them.

#### Scenario: Build fails after placement
- **WHEN** the verification fails after three items were placed
- **THEN** exactly the files and manifest entries from this run are removed or restored, files from earlier commits are untouched, and the report names the failing check

### Requirement: Results are committed locally and never published
The run SHALL commit the placed content through the HAGI Code commit session on the current branch, and SHALL NOT push, create branches, open pull requests, deploy, or use `--no-verify`. A person reviews the commit and publishes it by the project's guarded flow.

#### Scenario: Run produces a commit
- **WHEN** items were placed and verified
- **THEN** one local commit exists on the default branch, the push result is reported as not performed, and no remote ref changed

#### Scenario: Commit session reports incomplete
- **WHEN** the commit session reports incomplete
- **THEN** the run reports it as it is and does not commit by hand

### Requirement: Every run leaves a report
The run SHALL write a report that lists the picked items, what was placed, failed or skipped, the flags raised, pages needing a menu decision, and the backlog counts before and after.

#### Scenario: Report contents
- **WHEN** a run ends for any reason after it started
- **THEN** a report file for that run exists and lists the counts and each item with its outcome
