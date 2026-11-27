# Design

## Context

See `proposal.md` for the motivation and scope. Facts that shape the approach:

- `repos/dapr-cn-site` is an Astro 7 site (public origin `https://cn.dapr.io`), Node 24, pnpm. Its tests run with `node --test tests/*.test.mjs tests/*.test.ts`, and `pnpm run verify` builds the site, then checks URL parity and content (front matter, authors, links, local images, ASCII URLs and anchors). It already depends on `yaml`.
- Official adapted pages live in `src/content/site/*.md` (`title`, `description`, optional `intro`, required `source`); the README says they are "a source snapshot, not an automatic sync", pinned to `dapr/website` `460d369`. Translated blog posts live in `src/content/post/<folder>/index.md`, titled "[译]…", tagged "博客翻译", with a blockquote naming the original; `authors` must reference an existing profile.
- `dapr/website` `content/` currently holds exactly 12 Markdown files, the same twelve pages. `blog.dapr.io` serves RSS at `/index.xml` and a sitemap at `/sitemap.xml` with 67 `/posts/` URLs. Neither source is a checkout in this workspace.
- The docs flow's `.hagicode/plans/v1.19-quota-translation.yaml` and `.hagicode/prompts/v1.19-quota-translation-*.md` show the HAGI plan shape (payload, targets with `accessType`, `schedule`, `agentPool`) and the Super Commit local-commit pattern. They must not change.
- The docs glossary is at `repos/v1.19_zh/translations/locales/zh-CN/glossary/glossary.json` (with `style.md`); it already records terms kept in English by decision.
- Guarded operations (`AGENTS.md`): pushes, branches and PRs are never part of an unattended run.

## Goals / Non-Goals

**Goals:**
- A scheduled session translates the next few official items, and the result is verified by the site's own checks before it is committed.
- What is translated, and from which source hash, is recorded in one manifest.
- Backlog is ordered: new, then changed, then older untranslated.
- A failed run leaves the content tree as it found it.

**Non-Goals:**
- No change to the docs-version translation flow, its skills, plans or prompts.
- No parallel worker pool: the backlog is small (a handful of articles per run), so one sequential session is simpler and avoids a lock protocol between sessions.
- No translation of homepage data, artwork, navigation or legal pages; no menu or route edits.
- No publishing: the run never pushes, opens a PR or deploys.
- No automatic discovery of official sources other than `dapr/website` and `blog.dapr.io`.

## Decisions

### D1. The script set lives in `dapr-cn-site`, in plain Node

`scripts/official-sync/` uses Node built-ins (`fetch`, `crypto`, `fs`) and the existing `yaml` package, like the repository's other scripts, and is tested with `node --test` and fixtures, so no test needs the network. Commands: `scan`, `status`, `adopt`, `check`, `place`, `rollback`.

*Alternatives:* put it in `agent-skills` (rejected: that repository must not carry site facts and the docs flow stays untouched); a new mono script (rejected: the manifest, content and verification all live in the site repository).

### D2. Read sources from their public origin, no checkout

Pages: `GET https://api.github.com/repos/dapr/website/git/trees/<sha>?recursive=1` for the file list and blob hashes (one call), `raw.githubusercontent.com` for the file text. Posts: `blog.dapr.io/index.xml` for recent posts, `sitemap.xml` for the full history, and the post HTML or Markdown only for items that get picked. The hash of an item is the sha256 of its normalized text, so "changed" does not depend on upstream commit churn.

*Alternatives:* register `dapr/website` as a managed clone in `.hagicode/monospecs.yaml` (rejected: adds a repository outside this change's confirmed scope and a sync step); scrape rendered `dapr.io` pages (rejected: Markdown sources are cleaner and carry front matter).

### D3. A manifest instead of new front matter fields

State goes in `official-sync/manifest.json`, so `content.config.ts` and the site's schemas do not change and no existing page needs editing for bookkeeping. Each entry: `id` (`page:learn`, `blog:2022/07/08/dapr-v1.8-is-now-available`), `kind`, `sourceUrl`, `sourceRef`, `sourceHash`, `targetPath`, `status`, `attempts`, `translatedAt`. Only the script writes it. The baseline date (the date of the pinned snapshot, 2026-11-06 for pages; the newest already-translated post date for the blog) splits `new` from `backfill`.

*Alternative:* `sourceCommit` and `sourceHash` in each page's front matter (rejected: a schema change plus edits to twelve reviewed pages).

### D4. Adoption pairs existing content with sources and never rewrites it

`adopt` reads each `src/content/site/*.md` `source` URL and each post's "英文原文" or `blog.dapr.io` link, maps it to an official item (`https://dapr.io/<path>/` to `content/<path>/`), and records `adopted`. Pairs it cannot derive are reported. `adopt` is idempotent and, like `scan`, tested to leave all content byte-identical.

### D5. One sequential session with a per-run bound

Config sets `maxItems` (default 3) and `maxSourceBytes`. The prompt picks from the scan's ordered list, translates each item to a draft in a scratch directory, and calls `check` then `place`. A blog post is far longer than the docs chunks, so long items are translated by section when over the byte bound, and assembled before `check`.

*Alternative:* the docs flow's master/worker pool (rejected: needs a lock protocol and Super Commit sequencing for an amount of work one session handles).

### D6. Place, verify, roll back

`place` writes the file and the manifest entry and appends the file to a run journal (`official-sync/runs/<runId>.journal.json`). After the last placement the session runs `pnpm run verify`. On failure `rollback --run <id>` deletes only journaled new files and restores journaled `changed` files and manifest entries from the journal's saved copies. Nothing uses `git reset`, `clean`, `stash` or `checkout`, consistent with the repository rules for translation work.

*Alternative:* rely on `git checkout` to discard (rejected: forbidden for translation repositories and risks removing unrelated edits).

### D7. Clean-start rule and local commit

The run stops unless `git status` is clean on the default branch (a commit session would otherwise sweep in unrelated edits). It then commits through the HAGI Code commit session (`--repository-path repos/dapr-cn-site --target-branch-mode current`, no `--need-push`), the same mechanism the v1.19 prompt uses, and reports the commit hash. Publishing the commit is the guarded flow's job and not part of this change.

### D8. Content rules are enforced by `check`, not only by the prompt

`check` validates a draft before placement: front matter keys and types against the target collection, author exists, heading level sequence equals the source, code blocks equal apart from comments, link targets preserved, original-source note present, "[译]" title and "博客翻译" tag for posts, no `<script>`, `<form>` or `<iframe>`. Terminology uses the docs glossary read at run time. Soft concerns (external images, glossary conflicts) are flags, not failures.

### D9. Translation author profile

One profile (folder name fixed by config, for example `ai-translation`) is added to `src/content/authors/` for AI-assisted translations; its wording is a maintainer decision (see Open Questions). Posts list only that author.

### D10. Plan and prompt are committed files, guarded by a read-only test

The plan copies the shape of the existing v1.19 plan with one writable target, `repos/dapr-cn-site`, and read targets for `repos/v1.19_zh` (glossary). `scripts/tests/site-translation-plan.test.mjs` parses the plan and prompt and asserts the single writable target, the existence of the prompt path, and that the prompt contains the forbidden-operations rule. No generator is added: there is one plan.

### Data flow

```mermaid
flowchart LR
    subgraph OFFICIAL["Official sources"]
        WEBS["dapr/website content"]
        BLOGS["blog.dapr.io"]
    end
    subgraph SITE["repos/dapr-cn-site"]
        SYNC["scripts/official-sync (new)"]
        MAN["official-sync/manifest.json (new)"]
        CONT["src/content/site and post"]
        RUNS["official-sync/runs (new)"]
    end
    subgraph MONO["Main Repository (.)"]
        PLAN["plan and prompt (new)"]
    end
    subgraph ZH["repos/v1.19_zh"]
        GLOSS["glossary.json"]
    end
    WEBS --> SYNC
    BLOGS --> SYNC
    MAN <--> SYNC
    GLOSS -->|"read only"| PLAN
    PLAN -->|"drives"| SYNC
    SYNC -->|"place"| CONT
    SYNC -->|"report"| RUNS
```

*Caption: official sources are read only, the sync script is the sole writer of manifest, content and reports in the site repository, and the glossary is read from the docs repository. Supports D1 to D3 and D6.*

### Item lifecycle

```mermaid
stateDiagram-v2
    [*] --> new : published after baseline
    [*] --> backfill : published before baseline
    [*] --> adopted : adopt pairs existing translation
    new --> translated : place
    backfill --> translated : place
    new --> failed : check fails twice
    backfill --> failed : check fails twice
    failed --> new : retry in a later run
    failed --> blocked : third failure
    adopted --> changed : source hash differs
    translated --> changed : source hash differs
    changed --> translated : place
    translated --> [*]
```

*Caption: every state move has a trigger; `blocked` is a dead end that only a person releases. Supports the classification requirement of `official-content-discovery`.*

## Code Change Inventory

| File Path | Change Type | Change Description | Affected Module |
|-----------|-------------|--------------------|-----------------|
| `repos/dapr-cn-site/scripts/official-sync/scan.mjs` | Add | Read sources, classify against manifest, ordered bounded list, no writes | Discovery |
| `repos/dapr-cn-site/scripts/official-sync/status.mjs` | Add | Counts and manifest consistency check, no writes | Discovery |
| `repos/dapr-cn-site/scripts/official-sync/adopt.mjs` | Add | Pair existing translations with sources, write manifest only | Discovery |
| `repos/dapr-cn-site/scripts/official-sync/check.mjs` | Add | Validate a draft against content rules and the target collection | Content format |
| `repos/dapr-cn-site/scripts/official-sync/place.mjs` | Add | Write target file, manifest entry and journal | Run |
| `repos/dapr-cn-site/scripts/official-sync/rollback.mjs` | Add | Undo one run from its journal | Run |
| `repos/dapr-cn-site/scripts/official-sync/lib/{sources,manifest,classify,hash,glossary}.mjs` | Add | Source readers, manifest IO, classification, hashing, glossary reader | Shared |
| `repos/dapr-cn-site/official-sync/config.yaml` | Add | Sources, baseline dates, `maxItems`, `maxSourceBytes`, exclusions, author id | Config |
| `repos/dapr-cn-site/official-sync/manifest.json` | Add | State, created by `adopt` | State |
| `repos/dapr-cn-site/official-sync/runs/` | Add | Reports and journals | Review trail |
| `repos/dapr-cn-site/src/content/authors/<translation-author>/index.md` | Add | Translation author profile | Content |
| `repos/dapr-cn-site/tests/official-sync-*.test.mjs` and `tests/fixtures/official-sync/` | Add | Fixture-based behavior tests | Tests |
| `repos/dapr-cn-site/package.json` | Modify | `official:*` scripts | Commands |
| `repos/dapr-cn-site/README.md` | Modify | "Official Dapr content" section rewritten for the scheduled flow | Docs |
| `.hagicode/plans/dapr-cn-site-official-translation.yaml` | Add | Plan | Scheduling |
| `.hagicode/prompts/dapr-cn-site-official-translation.md` | Add | Prompt | Run session |
| `scripts/tests/site-translation-plan.test.mjs` | Add | Plan and prompt safety test | Main tests |
| `package.json` (main), `README.md` (main) | Modify | `site:plan:test` and a README section | Main docs |

## Traceability

```mermaid
flowchart LR
    subgraph SPEC["Requirements"]
        R1["Sources read from origin"]
        R2["Manifest and classification"]
        R3["Draft, check, place"]
        R4["Verify gate and rollback"]
        R5["Local commit only"]
        R6["Attribution and structure"]
    end
    subgraph DEC["Decisions"]
        D2["D2 public origin"]
        D3["D3 manifest"]
        D6["D6 place and rollback"]
        D7["D7 clean start, local commit"]
        D8["D8 check enforces rules"]
    end
    subgraph TASK["Tasks"]
        T1["2.x discovery"]
        T2["3.x check and place"]
        T3["4.x plan and prompt"]
    end
    R1 --> D2 --> T1
    R2 --> D3 --> T1
    R3 --> D8 --> T2
    R4 --> D6 --> T2
    R5 --> D7 --> T3
    R6 --> D8
```

*Caption: each requirement group reaches a decision and a task group. Supports the Decisions section.*

## Risks / Trade-offs

- [Unreviewed machine translation reaches the site] → The run never pushes; the commit and the run report are reviewed by a person before the guarded publish step, and flags list doubtful passages.
- [GitHub API rate limit (60 requests per hour unauthenticated)] → One tree call plus raw file fetches only for picked or changed items; `GITHUB_TOKEN` is used when present.
- [Blog markup changes break extraction] → The blog reader is tested on saved fixtures; an unreadable post is `skipped` with a reason and does not stop the run.
- [Blog source has no Markdown, only HTML] → Convert the post body to Markdown in a tested step; if a post cannot be converted cleanly it is skipped and listed, not guessed.
- [Backlog crowds the run with long posts] → `maxSourceBytes` and `maxItems` bound a run; ordering puts `new` and `changed` first.
- [Verification fails because of an unrelated broken page] → Rollback removes only this run's files; the report names the failing check so a person can fix the cause.
- [A new page has no menu entry] → Reported as needing a menu decision; the run never edits navigation.
- [Plan competes for quota with the docs flow] → Separate plan with its own schedule values, adjustable in the plan file.

## Migration Plan

1. Land the scripts and tests with fixtures; run `adopt` once and review the manifest it writes.
2. Run `scan` by hand to review the first work list and counts before any schedule exists.
3. Add the plan and prompt; the operator loads the plan into HAGI Code and enables it.
4. Rollback: disable the plan; the script set and manifest are inert without it. Content added by earlier runs is reverted with ordinary version control by a person.

## Open Questions

- Wording and display name of the AI-assisted translation author profile (maintainers' decision; does not change the specs or tasks).
- Whether new translations should later be published as `draft: true` first; the default here is published, gated by human review of the local commit before any push.
- Exact schedule values for the plan (reusing the v1.19 quota-window values is the starting point).
