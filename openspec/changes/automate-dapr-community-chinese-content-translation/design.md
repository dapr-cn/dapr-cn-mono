# Design

## Context

See `proposal.md` for the motivation. Current state that shapes the approach:

- The engine (`repos/agent-skills/dapr-docs-translation`: `tr.mjs`, `statectl.mjs`, `check-translation.mjs`) already provides `scan`, `next`, `check`, `finalize`, `fail`, a run lock and an append-only ledger. It allows one lock holder; workers act as the engine's "subagent" and must not write state.
- `.hagicode/prompts/v1.19-quota-translation-{master,worker}.md` (master v1.7) already implement the rolling pool of at most 5 workers with two documents each, serial finalize, archive-after-confirm, a Super Commit local commit and a drain mode. They are hand-written, v1.19 only, and hard-code the project ID, hero IDs, paths and branch.
- `.hagicode/plans/` holds two byte-identical plan files for v1.19 (schedule mode `quotaReset`, window `claudeFiveHour`, `minRemainingPercent: 30`, `maxMinutesBeforeReset: 60`).
- `repos/agent-skills` must use Node built-ins only and carry no repository facts. The mono root already depends on `js-yaml` and resolves versions through `scripts/lib/default-version.mjs` and `.hagicode/monospecs.yaml`.
- `repos/v1.17_zh` already has `translations/` (profile, release config, state), so a historical plan needs no bootstrap.
- `incremental-translation-run` describes the single-session skill, which commits only `translations/` and `translated_content/` with `git commit -- <path>`. The scheduled flow commits through the HAGI Code commit session and may place synced `data/` in a separate commit. The two flows differ on purpose; see decision D5.

## Goals / Non-Goals

**Goals:**
- One config and shared templates produce every plan and prompt; adding a version or backlog is a config entry.
- A read-only check makes an unsafe or drifted plan fail before a schedule runs it.
- The parallel contract has one written source in the engine docs and one set of specs.
- Worker output quality rules are stated once and reach every worker prompt.

**Non-Goals:**
- No change to the engine's state model, `profile.yaml` content or glossary data.
- No creation or editing of HAGI Code schedules on the server; the generator writes plan files only, and loading them is the operator's step.
- No translation of dated blog posts or site pages, and no edit of the site repositories.
- No new quota logic: the plan's `schedule` decides when a run starts.

## Decisions

### D1. Render from templates instead of keeping prompts by hand

A config file `.hagicode/schedule/translation-schedule.yaml` lists entries `{id, version, scope, mode, projectId, masterHero, workerHero, parallel, docsPerWorker, runMinutes, lockMinutes, schedule}`. Repository paths and branch come from `monospecs.yaml` through `repoPathsForVersion`, not from the config, so they cannot drift from the registry. Templates use a small `{{name}}` substitution with no logic; a missing value is an error.

*Alternatives:* keep copy-and-edit per version (rejected: this already produced two duplicate plans and v1.19-only prompts); a general template engine such as Handlebars (rejected: new dependency for plain substitution).

### D2. Generator and check live in the mono root, in plain Node

`scripts/translation-schedule/` follows the existing mono pattern (Node, `node --test`, temporary mono roots in tests, `js-yaml` already installed). `render` defaults to a dry run and needs `--write`; `check` re-renders in memory and compares, so "drift" is a byte comparison with no separate hash file.

*Alternatives:* put the generator in `agent-skills` (rejected: that repo must not carry repository facts, and plans are mono facts); store a hash in each generated file (rejected: a second source of truth).

### D3. Check rules are fixed code, not config

The safety rules (write target is only the `_zh` repository, sources and `agent-skills` read-only, forbidden-operations text present in the master prompt, referenced prompts exist) are implemented in the check, not in `translation-schedule.yaml`, so editing a config entry cannot switch them off.

*Alternative:* rules in config (rejected: the thing being guarded would own its guard).

### D4. Historical scope is a config value, not a second flow

`scope: historical` selects a prompt paragraph that states the older version and its role (previous-version baseline, no active development) and the same repositories pattern. The master and worker contract is the same, so one template pair serves both scopes. A `historical` entry may use lower `parallel` and a plan schedule that avoids the active version's windows; both are config values.

*Alternative:* a separate template set (rejected: two copies of the same safety rules to keep in step).

### D5. The scheduled flow is a separate capability from the single-session skill

`scheduled-translation-dispatch` owns the master/worker contract, including the local commit through the HAGI Code commit session. `incremental-translation-run` stays as it is and keeps describing `dapr-docs-translate-incremental`. The README states which path is used when. This avoids editing a spec whose behavior the single-session skill still has.

*Alternative:* modify `incremental-translation-run` to allow Super Commit (rejected: it would change the single-session skill's contract without changing that skill).

### D6. The contract is stated in the engine docs, templated prompts link to it

`repos/agent-skills/dapr-docs-translation/references/parallel-workers.md` states the lock, job, result and serial-finalize contract with no repository facts. The master template names the repository-specific values (IDs, paths) and refers to the reference for the rules. A test in `agent-skills` guards that the reference exists and `SKILL.md` links it. The master template still lists the operative steps, because the session reads one prompt at run time.

### D7. Quality rules are a fragment included in the worker template

`fragments/translation-quality.md` holds the rules of `translation-quality-prompting`. The renderer includes it by an explicit `{{include fragments/translation-quality.md}}` marker. Hard rules (structure, front matter, code, links) map to checks the engine already runs; soft rules (terms, flags) are reported in `result.json` so the master can list them. No new engine check is added.

### Data flow

```mermaid
flowchart LR
    subgraph MONO["Main Repository (.)"]
        CFG["translation-schedule.yaml (new)"]
        TPL["templates and fragments (new)"]
        REG["monospecs.yaml"]
        GEN["render.mjs / check.mjs (new)"]
        OUT["plans and prompts"]
    end
    subgraph SK["repos/agent-skills"]
        ENG["tr.mjs / statectl.mjs"]
        REF["parallel-workers.md (new)"]
    end
    subgraph ZH["repos/v1.19_zh and v1.17_zh"]
        ST["translations/ state"]
        TC["translated_content/"]
    end
    CFG --> GEN
    TPL --> GEN
    REG --> GEN
    GEN -->|"--write"| OUT
    OUT -->|"master reads at run time"| ENG
    REF -.->|"contract"| OUT
    ENG -->|"finalize"| ST
    ENG -->|"finalize"| TC
```

*Caption: the generator reads config, templates and the repository registry and writes only plans and prompts; at run time the master drives the engine, which is the only writer of state and translated content. Supports D1, D2 and D6.*

### Run lifecycle

```mermaid
stateDiagram-v2
    [*] --> Prepared : plan fires, pre-sync done
    Prepared --> Locked : lock acquire ok
    Prepared --> [*] : lock held by another run
    Locked --> Dispatching : jobs issued
    Dispatching --> Dispatching : worker finished, account and refill
    Dispatching --> Draining : no refill allowed
    Draining --> Closing : all workers accounted
    Closing --> Committed : run end recorded, local commit
    Closing --> Unlocked : nothing to commit
    Committed --> Unlocked : lock release
    Unlocked --> [*]
```

*Caption: every exit path passes through Closing and ends with the lock released, except when another run already holds the lock. Supports the lock and local-commit requirements in `scheduled-translation-dispatch`.*

## Code Change Inventory

| File Path | Change Type | Change Description | Affected Module |
|-----------|-------------|--------------------|-----------------|
| `.hagicode/schedule/translation-schedule.yaml` | Add | Entries `v1.19-current-window`, `v1.19-current-drain` (optional, manual), `v1.17-historical-window` | Generator input |
| `.hagicode/prompts/templates/master.md.tmpl` | Add | Master prompt body from `v1.19-quota-translation-master.md` v1.7 with placeholders for version, scope, mode, IDs, limits | Prompts |
| `.hagicode/prompts/templates/worker.md.tmpl` | Add | Worker prompt from the v1.1 worker with quality include | Prompts |
| `.hagicode/prompts/templates/fragments/translation-quality.md` | Add | Terminology, protected terms, structure, links, source-as-data, flags | Prompts |
| `.hagicode/prompts/templates/plan.yaml.tmpl` | Add | Plan skeleton: payload, targets, schedule, agent pool | Plans |
| `scripts/translation-schedule/render.mjs` | Add | CLI: load config, resolve repositories, render, dry run or `--write` | Generator |
| `scripts/translation-schedule/check.mjs` | Add | CLI: re-render in memory, compare, apply safety rules, exit code | Check |
| `scripts/translation-schedule/lib/config.mjs` | Add | Parse and validate config, resolve entries against `monospecs.yaml` | Generator |
| `scripts/translation-schedule/lib/template.mjs` | Add | `{{name}}` substitution and `{{include}}`, error on missing value | Generator |
| `scripts/translation-schedule/lib/plan.mjs` | Add | Build the plan object and its YAML text | Generator |
| `scripts/translation-schedule/lib/rules.mjs` | Add | Safety rules used by the check | Check |
| `scripts/tests/translation-schedule.test.mjs` | Add | Scenario tests for both specs of the generator, in temporary mono roots | Tests |
| `.hagicode/plans/v1.19-quota-translation.yaml` | Modify | Regenerated; content equal to today's apart from the generated header | v1.19 schedule |
| `.hagicode/plans/v1-19-s55-h55-worker.yaml` | Delete | Duplicate | v1.19 schedule |
| `.hagicode/plans/v1.17-historical-translation.yaml` | Add | Historical plan | v1.17 schedule |
| `.hagicode/prompts/v1.19-quota-translation-{master,worker}.md` | Modify | Regenerated | v1.19 runs |
| `.hagicode/prompts/v1.17-historical-translation-{master,worker}.md` | Add | Rendered | v1.17 runs |
| `package.json` | Modify | `schedule:render`, `schedule:check`, `schedule:test` | Mono commands |
| `README.md` | Modify | Scheduled flow section, commands, safety rules, which flow to use when | Operators |
| `repos/agent-skills/dapr-docs-translation/references/parallel-workers.md` | Add | Lock, job, result, finalize, archive, commit contract; no repository facts | Engine docs |
| `repos/agent-skills/dapr-docs-translation/SKILL.md` | Modify | Link the new reference | Engine docs |
| `repos/agent-skills/tests/parallel-workers-reference.test.mjs` | Add | Reference exists, linked, built-ins-only rule still holds | Skill tests |

## Traceability

```mermaid
flowchart LR
    subgraph SPEC["Requirements"]
        R1["Rendered from one config"]
        R2["Check enforces safety rules"]
        R3["Only master holds lock"]
        R4["Local commit, no push"]
        R5["Worker prompts carry quality layer"]
    end
    subgraph DEC["Decisions"]
        D1["D1 render from templates"]
        D3["D3 fixed check rules"]
        D5["D5 separate capability"]
        D6["D6 contract in engine docs"]
        D7["D7 quality fragment"]
    end
    subgraph TASK["Tasks"]
        T1["2.x generator"]
        T2["3.x check"]
        T3["4.x templates and plans"]
        T4["5.x engine reference"]
    end
    R1 --> D1 --> T1
    R2 --> D3 --> T2
    R3 --> D6 --> T4
    R4 --> D5 --> T3
    R5 --> D7 --> T3
```

*Caption: every requirement group reaches a decision and a task group; the full per-requirement mapping is in `tasks.md` headings. Supports the Decisions section.*

## Risks / Trade-offs

- [Generated prompts diverge in behavior from the proven v1.7 master] → Task 4.1 renders v1.19 first and a test compares its rules (lock, two jobs per worker, max 5 workers, no push) with the committed prompt before the old file is replaced; the plan's schedule values must stay equal.
- [A plan file is edited by hand for an urgent fix and the check then fails every run] → The failure message names the file and says to change the config or template instead; this is the intended pressure.
- [Substitution leaves a literal `{{` that is valid prompt text] → Placeholders use a reserved `{{name}}` form; prompt text containing `{{` is escaped by the template tool and covered by a test.
- [The historical backlog competes with the active version for quota] → `historical` entries default to lower `parallel` and are separate plans, so the operator can enable them independently.
- [The README and the single-session skill describe a different commit path than the scheduled flow] → README states both and when to use each (D5).
- [Repository IDs in the config are real project and hero IDs] → They already exist in committed plans; the config adds none and holds no credentials.

## Migration Plan

1. Land the generator and check with tests, with no plan changed.
2. Render the v1.19 entry to a scratch location and compare with the current plan and prompts; fix templates until only the generated header and the quality layer differ.
3. Replace the v1.19 plan and prompts with generated output and remove the duplicate plan.
4. Add the `v1.17` historical entry; the operator enables its schedule separately.
5. Rollback: restore the previous plan and prompt files from version control; the generator and config are inert without the plan files.

## Open Questions

- Which `v1.17` backlog size and priority order should the historical plan start with? It is answered by the engine's `scan` at run time and does not change specs or tasks.
- Whether the historical schedule should use the same `quotaReset` mode or a fixed nightly cron is an operator setting in the config entry and does not change the design.
