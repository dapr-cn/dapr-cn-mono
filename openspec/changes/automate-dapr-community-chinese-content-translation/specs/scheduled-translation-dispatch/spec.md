# Spec Delta

## Purpose

Defines the contract of a scheduled, parallel translation run: one master session holds the run lock and writes state, worker sessions only translate, and the run ends with a local commit and no push, so a backlog can be translated unattended without racing on state.

## ADDED Requirements

### Requirement: Only the master holds the lock and writes state
A scheduled run SHALL have one master session that acquires the run lock before any job is issued and releases it on every exit path. Only the master SHALL write the state snapshot, ledger and glossary, and only through `tr.mjs` and `statectl.mjs`.

#### Scenario: Lock is held by another run
- **WHEN** lock acquisition reports that another run holds the lock
- **THEN** the master exits without writing the ledger, does not remove or take over the lock, and reports the holder's run id and start time

#### Scenario: Run fails midway
- **WHEN** the master meets an error after acquiring the lock
- **THEN** it still records the end of the run and releases the lock before it reports

### Requirement: Work is split into small jobs per worker
The master SHALL issue a self-contained job per document and SHALL give each worker at most two jobs. A document SHALL be held by one worker at a time and SHALL NOT be reissued within the same run after a second failure.

#### Scenario: Backlog larger than the pool
- **WHEN** the backlog holds more documents than the workers can take
- **THEN** each worker receives at most two jobs, no document is in two workers' hands, and the remaining documents wait for a free slot

#### Scenario: Odd number of documents
- **WHEN** one document is left
- **THEN** a worker is created with that single job

### Requirement: Workers translate only
A worker SHALL only translate its jobs, run the check, and write a draft and a `result.json`. It SHALL NOT finalize, fail or scan documents, take the lock, sync data, commit, push or create sessions.

#### Scenario: Draft fails the hard checks
- **WHEN** a draft still fails the check after two repair rounds
- **THEN** the worker writes `result.json` with `ok: false` and the reason, and continues with its other job

#### Scenario: Quota is exhausted
- **WHEN** a worker cannot continue because its quota ran out
- **THEN** it stops, reports which jobs have a result and which do not, and does not report the unfinished ones as failed

### Requirement: Results are accounted serially as workers finish
The master SHALL treat a worker as finished only when its status is completed on two reads about fifteen seconds apart, its last message is its own summary, and each job has a result or will not get one. It SHALL then finalize or fail each of the worker's jobs one at a time, take the pending count from `tr.mjs status` and not from the worker's report, and fill the freed slot without waiting for other workers.

#### Scenario: Status briefly shows completed
- **WHEN** a worker shows completed and then receives a new message
- **THEN** the master does not finalize its jobs until the status holds on the second read and the last message is the summary

#### Scenario: Worker result does not pass finalize
- **WHEN** finalize rejects a job whose `result.json` says `ok: true`
- **THEN** the master records the job as failed with the reason, leaves the draft in place and does not edit or retranslate it

### Requirement: Finished worker sessions are archived, never deleted
The master SHALL archive a worker session it created after its jobs are accounted for, SHALL NOT archive any other session, and SHALL NOT delete sessions. A failed archive SHALL be reported and SHALL NOT stop the run.

#### Scenario: Worker finished and accounted
- **WHEN** all jobs of a worker are finalized or failed
- **THEN** the master archives that worker's session and removes it from the active set

#### Scenario: Job not yet accounted
- **WHEN** a worker has finished but one of its jobs is not finalized or failed
- **THEN** its session is not archived

### Requirement: Drain mode rules unattended questions itself
In `drain` mode the master SHALL end only when the backlog is empty or cannot progress, SHALL decide the listed situations by the ruling table without asking anyone, and SHALL record each ruling with its situation, basis and action. Documents that need a human decision SHALL NOT be translated, adopted or changed.

#### Scenario: Document reaches the third failed attempt
- **WHEN** a document is blocked after its third failed attempt
- **THEN** the master does not select it again, does not edit the snapshot or ledger to free it, and lists it for a person

#### Scenario: Only human-decision documents remain
- **WHEN** the scan returns no document but the status still shows edited, untracked or orphan documents
- **THEN** the master ends the run as unable to progress and lists those documents

### Requirement: Quota and trigger belong to the plan
The master and worker prompts SHALL NOT read quota or decide from the time of day whether to start. Whether a run starts SHALL be decided only by the plan's schedule.

#### Scenario: Worker stops for quota
- **WHEN** a worker stops because of quota
- **THEN** the master stops filling slots, accounts the results that exist, and does not mark the unfinished documents as failed

### Requirement: The run ends with a local commit and no push
After all workers are accounted and the run end is recorded, the master SHALL commit the target repository locally through the HAGI Code commit session, with the lock still held, and SHALL NOT push, create branches, open pull requests, use `--no-verify` or run `--execute --confirm`. Translations and synced data SHALL be in separate commits.

#### Scenario: Commit session reports incomplete
- **WHEN** the commit session reports its commits as incomplete
- **THEN** the master reports it as it is, retries at most once through the same session, and does not commit by hand

#### Scenario: Nothing changed
- **WHEN** the target repository has no changes at the end of the run
- **THEN** no commit session is started

### Requirement: Writes stay inside the target repository's scope
A scheduled run SHALL write only to the entry's `_zh` repository: `translations/`, `translated_content/` and the data that `zh:data:sync` produces. It SHALL NOT edit the upstream source repository, `translations/profile.yaml`, `snapshot.json`, `ledger.jsonl` or `glossary.json` by hand, and SHALL NOT run `reset`, `clean`, `stash` or `checkout` in the target repository.

#### Scenario: Glossary hint during a run
- **WHEN** a scan prints a glossary hint about entries that are not terms
- **THEN** the master ignores it for protected entries and does not apply a glossary audit or edit the glossary file
