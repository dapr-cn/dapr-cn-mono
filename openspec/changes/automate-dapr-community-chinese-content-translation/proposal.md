# Proposal

## Why

The Chinese Dapr documentation still has many English-only pages, and new upstream pages keep arriving. The translation engine (`tr.mjs`) and the first scheduled flow already exist, but they are one hand-written, v1.19-only setup. The master and worker prompts hard-code IDs and paths, two committed plan files are byte-identical copies, there is no plan for older (historical) versions, nothing checks the prompts or plans, and the parallel run contract is written down only inside a prompt. The flow therefore cannot be repeated for another version or backlog without copy-and-edit, and it cannot be trusted to stay safe (no push, write scope, single lock holder) when edited.

## What Changes

- Add a template-driven **schedule generator** at the mono root that renders the HAGI Code scheduled-task plans (`.hagicode/plans/*.yaml`) and their master and worker prompts (`.hagicode/prompts/*.md`) from one declarative config and shared templates, for any registered version and either scope (`current` for the active translation target, `historical` for a previous version's backlog) and either run mode (`window`, `drain`).
- Add a **schedule check** that validates every rendered plan and prompt without side effects: write scope, forbidden operations, resolved parameters, referenced files and skills exist, and no hand-edited drift from the rendered output.
- Define the **parallel master/worker run contract** as a spec and as an engine reference document: one lock holder, two-document jobs, workers that only translate, serial finalize, archive-after-confirm, a local-only commit, no push.
- Add a **translation quality layer** to the worker prompt: glossary and protected-term rules, front matter and code handling, link and anchor preservation, source text treated as data, and structured `flags` for review.
- Add the `historical` scope: a plan and prompts for the `v1.17` backlog, so documents without a Chinese translation in older versions are translated by the same flow.
- Replace the two duplicate plan files with one generated file per version and scope.
- Document the scheduled flow, the commands and the safety rules in the mono root `README.md`.
- No **BREAKING** change: the existing v1.19 plan keeps its schedule, target repositories and prompt behavior; only its source becomes the generator.

### Flow

```mermaid
flowchart TD
    CFG["translation-schedule.yaml (new)"] --> GEN["schedule:render (new)"]
    TPL["prompt templates (new)"] --> GEN
    GEN --> PLAN[".hagicode/plans/*.yaml"]
    GEN --> PROMPT[".hagicode/prompts/*.md"]
    PLAN --> CHK["schedule:check (new)"]
    PROMPT --> CHK
    PLAN -->|"quota window opens"| MASTER["Master session"]
    MASTER -->|"job.json x2 per worker"| WORKER["Worker sessions (max 5)"]
    WORKER -->|"draft + result.json"| MASTER
    MASTER -->|"finalize, then local commit"| ZH["repos/vX.Y_zh"]
```

*Caption: the generator is the only writer of plans and prompts, the check guards them, and at run time only the master writes translation state. Supports the What Changes section.*

## Capabilities

### New Capabilities
- `translation-schedule-generation`: renders and checks HAGI Code plans and prompts per version, scope and run mode from one config and shared templates; defaults to a dry run and writes only under `.hagicode/`.
- `scheduled-translation-dispatch`: the parallel master/worker run contract of a scheduled translation run: locking, job splitting, rolling worker pool, serial finalize, archiving, drain-mode rulings, local-only commit and the forbidden operations.
- `translation-quality-prompting`: the quality rules every worker prompt must carry and how each rule is enforced by the engine checks or reported as a flag.

### Modified Capabilities

None. `incremental-translation-run` keeps describing the single-session skill and its own commit step; the scheduled flow is a separate capability and does not change that spec's requirements.

## Impact

- Mono root: new `scripts/translation-schedule/` (render, check, tests), new `.hagicode/schedule/translation-schedule.yaml`, regenerated `.hagicode/plans/` and `.hagicode/prompts/`, new `pnpm` scripts, README section.
- `repos/agent-skills`: one new reference document for the parallel contract plus a pointer in `dapr-docs-translation/SKILL.md`, and a test that the reference exists. The skills keep Node built-ins only and carry no repository facts.
- `repos/v1.19_zh` and `repos/v1.17_zh`: read as targets at run time through `tr.mjs`; their `translations/profile.yaml` is not edited. Translation output stays inside `translations/` and `translated_content/`.
- Run-time dependencies: the HAGI Code CLI (`npx @hagicode/cli`), `tr.mjs`, `statectl.mjs` and `incremental.mjs`. No new npm dependency; `js-yaml` is already a mono dependency.
- Assumption on scope: "historical articles" means documentation versions older than the active one that have a registered `_zh` repository (`v1.17`), plus untranslated backlog inside the active version. Dated community blog posts are not part of this change.

## Involved Repositories

| Repository Name | Path | Edit Permission | Purpose |
| --- | --- | --- | --- |
| dapr-cn-site | repos/dapr-cn-site | [editable] | Current change context |
| agent-skills | repos/agent-skills | [editable] | Current change context |
| dapr-cn.github.io | repos/dapr-cn.github.io | [editable] | Current change context |
| docs | repos/docs | [editable] | Current change context |
| fork-docs | repos/fork-docs | [editable] | Current change context |
| v1.17 | repos/v1.17 | [editable] | Current change context |
| v1.17_zh | repos/v1.17_zh | [editable] | Current change context |
| v1.19 | repos/v1.19 | [editable] | Current change context |
| v1.19_zh | repos/v1.19_zh | [editable] | Current change context |
| Main Repository | . | [editable] | Current change context |

## Code Change Table

| File Path | Change Type | Change Reason | Impact Scope |
|-----------|-------------|---------------|--------------|
| `.hagicode/schedule/translation-schedule.yaml` | Add | One declarative config for versions, scopes, modes, IDs, parallelism and schedule | Generator input |
| `.hagicode/prompts/templates/master.md.tmpl` | Add | Shared master prompt with version, scope and mode placeholders | Master sessions |
| `.hagicode/prompts/templates/worker.md.tmpl` | Add | Shared worker prompt including the quality layer | Worker sessions |
| `.hagicode/prompts/templates/fragments/translation-quality.md` | Add | Quality rules shared by all worker prompts | Translation quality |
| `scripts/translation-schedule/render.mjs` | Add | Renders plans and prompts; dry run by default, `--write` to apply | `.hagicode/plans`, `.hagicode/prompts` |
| `scripts/translation-schedule/check.mjs` | Add | Read-only validation of plans and prompts | Safety of scheduled runs |
| `scripts/translation-schedule/lib/*.mjs` | Add | Config loading, template rendering, plan assembly, rule set | Generator internals |
| `scripts/tests/translation-schedule.test.mjs` | Add | Behavior tests with temporary mono roots | Generator and check |
| `.hagicode/plans/v1.19-quota-translation.yaml` | Modify | Becomes generated output, behavior unchanged | v1.19 schedule |
| `.hagicode/plans/v1-19-s55-h55-worker.yaml` | Delete | Byte-identical duplicate of the file above | v1.19 schedule |
| `.hagicode/plans/v1.17-historical-translation.yaml` | Add | Plan for the historical `v1.17` backlog | v1.17 schedule |
| `.hagicode/prompts/v1.19-quota-translation-{master,worker}.md` | Modify | Regenerated from templates, same rules plus quality layer | v1.19 runs |
| `.hagicode/prompts/v1.17-historical-translation-{master,worker}.md` | Add | Rendered prompts for the historical scope | v1.17 runs |
| `package.json` | Modify | Add `schedule:render`, `schedule:check`, `schedule:test` | Mono commands |
| `README.md` | Modify | Document the scheduled flow, commands and safety rules | Operators |
| `repos/agent-skills/dapr-docs-translation/references/parallel-workers.md` | Add | Engine-side statement of the master/worker contract | Engine docs |
| `repos/agent-skills/dapr-docs-translation/SKILL.md` | Modify | Point to the new reference | Engine docs |
| `repos/agent-skills/tests/parallel-workers-reference.test.mjs` | Add | Guard that the reference exists and is linked | Skill tests |
| `repos/dapr-cn-site`, `repos/dapr-cn.github.io`, `repos/docs`, `repos/fork-docs`, `repos/v1.17`, `repos/v1.19` | No planned edit | In scope as context; upstream sources stay read-only by rule, the others are unrelated to the flow | None |
