# Proposal

## Why

The Dapr Chinese community site (`cn.dapr.io`, repository `repos/dapr-cn-site`) is static. Its Chinese versions of official content were added by hand: twelve adapted pages pinned to `dapr/website` commit `460d369` (2026-11-06), and a few "[译]" blog posts. Nothing watches the official sources, so new official articles are never translated, older ones stay untranslated, and an adapted page can go stale without anyone noticing. The site needs a repeatable, scheduled way to bring official content in Chinese, new and old.

## Scope

This change automates **only the community site's official-content translation**. The docs-version translation flow (`repos/v1.17_zh`, `repos/v1.19_zh`, the `dapr-docs-*` skills, the `v1.19` quota-window plans and prompts) **stays exactly as it is** and is not edited.

## What Changes

- Add an **official content sync** to `repos/dapr-cn-site`: a script set that reads official pages (`dapr/website` `content/`) and official blog posts (`blog.dapr.io` RSS and sitemap) from their public origin, compares them with a committed **manifest**, and classifies each item as `new`, `backfill`, `changed`, `fresh`, `adopted`, `skipped` or `blocked`.
- Add a **placement and rollback** step in the same script set: a checked draft is placed into `src/content/site/` or `src/content/post/` and recorded in the manifest; a failed verification removes only what the run placed.
- Add a **HAGI Code plan and prompt** in the mono repository that run the sync on a schedule in one session: scan, translate the picked items sequentially, check, place, verify with the site's own `verify`, write a run report, and commit locally through the HAGI Code commit session. No push, no branch, no PR, no deploy.
- Add the **translated-content rules** the prompt enforces: attribution to the official source, the existing "[译]" and "博客翻译" conventions, a dedicated translation author profile, structure preserved, docs-glossary terminology, nothing unverified added.
- Adopt the existing 12 pages and the posts that cite an official original into the manifest without rewriting them, so only genuinely missing or outdated items are queued.
- Document the workflow in the `dapr-cn-site` `README.md` (replacing "a source snapshot, not an automatic sync" with the scheduled flow) and in the mono `README.md`.
- No **BREAKING** change: existing content, URLs and routes are untouched; new entries use the existing content collections.

### Flow

```mermaid
flowchart TD
    PLAN["HAGI Code plan (new)"] -->|"schedule fires"| RUN["Run session"]
    RUN --> SCAN["official:scan (new)"]
    WEB["dapr/website content"] --> SCAN
    BLOG["blog.dapr.io RSS and sitemap"] --> SCAN
    MAN["manifest (new)"] --> SCAN
    SCAN -->|"new, changed, backfill list"| TR["Translate each item to a draft"]
    TR --> CHK["official:check"]
    CHK -->|"pass"| PLACE["official:place"]
    CHK -->|"fail twice"| FAIL["record failure"]
    PLACE --> VER["pnpm run verify"]
    VER -->|"pass"| COMMIT["Local commit session"]
    VER -->|"fail"| RB["official:rollback"]
```

*Caption: official sources and the manifest feed a bounded work list; only a checked draft is placed, only a verified build is committed, and nothing is pushed. Supports the What Changes section.*

## Capabilities

### New Capabilities
- `official-content-discovery`: reading official pages and blog posts, the manifest, classification into new, backfill and changed, adoption of existing translations, and the bounded work list.
- `official-translation-scheduled-run`: the scheduled HAGI Code run, its clean-start rules, draft, check and placement steps, write scope, verification and rollback, local-only commit and run report.
- `official-translation-content-format`: what a translated official article must contain and must not contain: attribution, front matter and conventions, author profile, structure, terminology, no unverified additions.

### Modified Capabilities

None. New entries use the existing `post` and `site` collections and pass the existing content verification, so `site-content-model` and the other site specs keep their requirements.

## Impact

- `repos/dapr-cn-site`: new `scripts/official-sync/`, its tests, a manifest and run-report folder, one author profile for AI-assisted translation, new `package.json` scripts, README changes; later runs add content under `src/content/site/` and `src/content/post/`.
- Main repository: a new plan under `.hagicode/plans/`, a new prompt under `.hagicode/prompts/`, a plan check test, `package.json` script, README section.
- `repos/v1.19_zh`: read-only, for the docs glossary; not edited.
- No new npm dependency: Node 24 built-ins (`fetch`, `crypto`) and the already-installed `yaml` package.
- Run-time needs: network access to `raw.githubusercontent.com`, `api.github.com` and `blog.dapr.io`; the HAGI Code CLI.
- Out of scope: the docs-version flow; the homepage data and artwork under `src/data/official-home.ts` and `public/media/official/`; menu and route changes for new pages (listed in the run report for a person); pushing, pull requests and deployment.

### Assumptions that shape the scope

- "cn.dapr.io" is the community site served by `repos/dapr-cn-site` (its `baseUrl`); `repos/dapr-cn.github.io` is the stale 2021 gh-pages output of the docs and has no planned edit.
- "Official website articles" are the Markdown pages of `dapr/website` and the posts of `blog.dapr.io`. Today `dapr/website` `content/` holds exactly the twelve pages already adapted, so near-term work comes from updates to them, new upstream pages, new blog posts, and the older blog posts (the sitemap lists 67 post URLs) not yet translated.
- "Adding translations to historical articles" means the `backfill` class: older official articles with no Chinese version on the site.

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
| `repos/dapr-cn-site/scripts/official-sync/` (`scan`, `check`, `place`, `rollback`, `adopt`, `status`, `lib/`) | Add | Discover, classify, validate, place and roll back official translations | Site tooling |
| `repos/dapr-cn-site/official-sync/config.yaml` | Add | Sources, baseline date, per-run limits, exclusions | Sync input |
| `repos/dapr-cn-site/official-sync/manifest.json` | Add | Translation state per official item; written only by the script | Sync state |
| `repos/dapr-cn-site/official-sync/runs/` | Add | One report per run | Review trail |
| `repos/dapr-cn-site/src/content/authors/<translation-author>/index.md` | Add | Author profile for AI-assisted translation | Post attribution |
| `repos/dapr-cn-site/tests/official-sync-*.test.mjs` | Add | Behavior tests for each script with fixtures and no network | Site tests |
| `repos/dapr-cn-site/package.json` | Modify | `official:scan`, `official:status`, `official:adopt`, `official:check`, `official:place`, `official:rollback`, `official:test` | Site commands |
| `repos/dapr-cn-site/README.md` | Modify | Replace "not an automatic sync" with the scheduled flow, commands, rules | Operators |
| `.hagicode/plans/dapr-cn-site-official-translation.yaml` | Add | Plan: one writable target `repos/dapr-cn-site`, schedule | Scheduling |
| `.hagicode/prompts/dapr-cn-site-official-translation.md` | Add | Run prompt: steps, content rules, forbidden operations | Run session |
| `scripts/tests/site-translation-plan.test.mjs` | Add | Read-only test of the plan scope and prompt safety rules | Main repository |
| `package.json` (main) | Modify | `site:plan:test` | Main commands |
| `README.md` (main) | Modify | Section for the site translation schedule | Operators |
| `repos/agent-skills`, `repos/docs`, `repos/fork-docs`, `repos/v1.17`, `repos/v1.17_zh`, `repos/v1.19`, `repos/v1.19_zh`, `repos/dapr-cn.github.io` | No planned edit | Docs-version flow is unchanged; `v1.19_zh` is read for the glossary only | None |
