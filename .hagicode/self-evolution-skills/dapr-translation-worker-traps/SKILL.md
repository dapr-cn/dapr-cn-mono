---
name: dapr-translation-worker-traps
description: "Traps for Dapr docs translation worker and master runs in dapr-cn-mono: terms-only drift repair, glossary rulings and revert, driftTerms, run stop and archive rules, and dapr-cn-site corrections. Use for terms-only, driftTerms, glossary revert, 术语表, 术语裁决, 保留英文, 漂移, 翻译 worker, v1.19, tr.mjs, 额度窗口, 归档 worker, 停止本次运行, dapr-cn-site, 首页, 卡片, 页脚. Complements dapr-docs-translate-incremental, dapr-docs-translation and dapr-docs-translation-verify, which stay the authority."
metadata:
  version: 1
---
# Dapr translation worker traps

Read the `dapr-docs-translate-incremental` skill first for the daily flow, and the `dapr-docs-translation` skill for the engine. This file lists only what sessions showed those skills or the prompts missing. `<dapr-cn-mono>` is the dapr-cn-mono root.

## When to use
- A worker is told `JOBS=[...]` and must replace drift terms in an existing translation (terms-only), or retranslate with reference.
- The user rules on a term, reverts glossary terms, or stops, pauses or wraps up a run.
- A page of `repos/dapr-cn-site` (Astro + Starlight) is edited.
Not for bootstrapping a new version (`dapr-docs-version-bootstrap`) or the pre-PR gate (`dapr-docs-translation-verify`).

## Preconditions
1. Read the worker prompt `.hagicode/prompts/v1.19-quota-translation-worker.md` and the job's `job.json`. Its `instructions` and `commands` fields are authoritative.
2. Read `repos/agent-skills/dapr-docs-translation/references/commands.md` for syntax. Do not grep `tr.mjs` source to learn behaviour. About 25 workers of one run did this; the sampled ones used 21 to 26 Bash calls.
3. A terms-only repair needs the base copy, which exists when the profile has `keepBaseSource: true` (the default). With `false`, `next` returns `retranslate-with-reference` instead (pinned by the engine tests).

## Terms-only worker steps
1. The job's `output.draft` already starts as a copy of `previous.translation`. Edit that draft; do not copy files by hand.
2. For each `driftTerms` entry `{id, old, new}`, find the source uses (plurals and hyphenated forms count; skip code and inline code) and change only the uses where `old` renders the term.
3. Ordinary senses stay byte for byte and go into `result.keptTerms`. Examples from the engine text: 主题 as theme, 协调 as a plain verb, 重试策略 used generically.
4. Check front matter (`title`, `linkTitle`, `description`) as well as body and comments.
5. A replace helper is allowed. Keep it outside the repo, run it with `python3 -I`, assert no `\r`, print a count per pair (a zero count is a miss), and add a space at a CJK/English boundary when a term is inserted. About four workers rewrote this helper from scratch; the engine has no such command (unverified).
6. Run the job's `commands.check`. Fix hard failures within two rounds. Soft flags go into `result.json` `flags`; do not iterate on them.
7. Flags seen again and again: `glossary` hits on ordinary words (Quickstart, agent, collection, turn) are false positives; say so in `flags`. An old rendering the glossary now wants in English is a master decision: keep the old text and flag it. `numbers` or `untranslated` on front-matter-only documents are usually unchanged; report and move on.
8. Write `result.json` with `ok`, `retries`, `flags`, `termCandidates`, `keptTerms`. Keep `#anchor` links as the source has them; the site's heading ids decide.
9. Time the job with `date +%s` written to a scratch file at start. Do not estimate by hand.
10. Non-interactive: never call AskUserQuestion. Two workers of one run called it and got only errors. Put the doubt in `flags`.
11. Do not finalize, fail, lock, commit or push. Your reply's first line says so.

## Glossary rulings land in the glossary before dispatch
- `driftTerms` are computed from the glossary and the revert records when `next` runs. A ruling that exists only in chat or a prompt never reaches a job. One same-day ruling (search store and vector store kept English) was missed, and the draft still translated them (session b19ea7f4, 2026-11-16).
- Record the ruling with `tr.mjs glossary revert --to source|remove --ids <id,...>`. Run `--dry-run` first and read the skipped, locked, `origin: human` and not-found lines. Then `scan`, then `next`.
- Never hand-edit `glossary.json`, state files, snapshots, the ledger, or a job's `driftTerms`.
- A direct term swap can produce ungrammatical Chinese (a state-store phrase did, session 2ab369b6). Read each changed sentence once. Rewording the sentence is allowed by the job instructions.
- A widened rule class (for example, all Dapr- and Kubernetes-owned terms stay English) means stop dispatching at once. Restart only after the glossary and the drift list match the new ruling.
- A glossary flag is soft. After a ruling, re-run `scan` and read the result; do not take a flag as proof the ruling landed.

## Glossary revert repair (terms-only drift after a revert)
1. Classify each term as revert, keep or unsure in a scratch TSV. Only the user decides unsure terms.
2. `glossary revert --to source --ids a,b --dry-run`, then the real run. Locked and `origin: human` entries are skipped by design.
3. `scan`, then `next --run <id>` per drifted document, then a terms-only subagent, then `check`, then `finalize` (or `fail`).
4. Keep ordinary-sense uses and give a reason for each kept use.
5. Done means `status` shows drift 0 and the agent-skills test suite passes (341 of 341 in one run, 2026-11-17).
6. Engine facts: a finished terms-only repair is not judged again. A full retranslation drops the reviewed record. Three failed terms-only attempts mark the document `blocked`.
7. Orphans: run `orphan prune --dry-run` first. Orphans whose translation is still on disk are reported only.
8. Known gap (unverified against the current engine): fresh documents without a base copy got a full retranslate job rather than terms-only, and about 25 documents were left unprocessed in one run. Check `keepBaseSource` before queuing.
9. Do not commit, push, reset or clean the translation repo unless asked.

## Run rules (master and workers)
- The master prompt `.hagicode/prompts/v1.19-quota-translation-master.md` already sets these, so do not restate them: the quota trigger belongs to the plan's `cadence: plan`, the master must not read usage limits, two documents per worker, at most five in parallel, finalize then archive each worker as it finishes, archive only its own workers, never `chat delete`, and only the master writes state.
- Older runs before the 2026-11-16 prompt revision ran `hagi usage limits` inside the master. Do not copy that flow.
- The master prompt has no section for a user stop. When the user says stop now: start no new workers or backfill; steer running workers to finish and report; finalize only documents whose result is ok; leave unfinished documents as they are (do not mark them failed); write the run record; release the run lock with `statectl lock release --dir <state dir> --run <runId>`; no commit, no push.
- When the user says wrap up: the same finalize and archive steps, then the post check, then a local commit limited to `translations/` and `translated_content/`, then lock release, then remove the scratch directory. No push.
- A lock held by another run is not yours to take. Only the master's dead-holder rule applies.

## dapr-cn-site corrections (`repos/dapr-cn-site`)
- Every public URL, path and heading anchor is ASCII only. The user asked twice. Non-ASCII headings get ASCII ids from `scripts/lib/heading-ids.mjs`, wired in `astro.config.mjs`.
- Post cards are clickable across the whole card for every card type, not just the one in the request. Tag and author links sit above the overlay.
- The footer is full width, the same width as the header. Article pages adapt to wide screens.
- Remove any route the build does not serve (the `/source/` and `/case/` pages were removed) together with its nav entries, tests and README mentions.
- On the home page, a one-line section must not sit under a large empty block. Collapse it into one row.
- Starlight adds `margin-top` to adjacent siblings and leaves a white band between full-bleed sections. Zero it with sibling selectors. `cards.css` and `home.css` already set `margin-top: 0`.
- Verify with `pnpm run check`, `pnpm test`, then `pnpm run verify` (it builds). Wrap each in `timeout -k`. A preview at port 43104 is served by a node-dev-host project host and rebuilds in about 30 s; do not start a second dev server on that port.
- Measure the gaps at 1440 and 390 px width with `getBoundingClientRect`; do not judge by eye. Leave changes uncommitted unless asked.

## What not to do
- Do not grep `tr.mjs` to learn a command; read `commands.md`.
- Do not hand-edit glossary, state, ledger, snapshot or `driftTerms`.
- Do not ask questions in a worker run.
- Do not treat a glossary flag as confirmation; re-scan.
- Do not commit, push, reset or clean the translation or site repo unless asked.
