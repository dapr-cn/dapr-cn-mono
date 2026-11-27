# Tasks

## 1. Site sync scaffolding

- [x] 1.1 In `repos/dapr-cn-site`, create `scripts/official-sync/` with `lib/{sources,manifest,classify,hash,glossary}.mjs`, `official-sync/config.yaml` (sources, baseline dates, `maxItems`, `maxSourceBytes`, exclusions, translation author id) and the `official:*` entries in `package.json`; verify `pnpm run official:test` runs a first passing test that loads the config and rejects a missing required key.
- [x] 1.2 Implement `lib/hash.mjs` and `lib/manifest.mjs` (normalized sha256, read and write of `manifest.json`, consistency check); verify tests for stable hashes across line-ending changes and for detecting a hand-edited entry.

## 2. Discovery and adoption

- [x] 2.1 Implement `lib/sources.mjs` readers for `dapr/website` `content/` (tree API and raw files, `GITHUB_TOKEN` when present) and `blog.dapr.io` (RSS and sitemap), with an unreachable-source error path; verify fixture-based tests (no network) for both readers, including one source failing while the other succeeds.
- [x] 2.2 Implement `lib/classify.mjs` and `scan.mjs` / `status.mjs` (classes `new`, `backfill`, `changed`, `fresh`, `adopted`, `skipped`, `blocked`; order new, changed, backfill; newest first; `maxItems` and `maxSourceBytes`); verify tests for each class, the ordering, the bounds and that the working tree is unchanged after a run.
- [x] 2.3 Implement `adopt.mjs` for the 12 pages and posts citing an official original, reporting unpaired items and writing only the manifest; verify a test over a copy of the real content layout that no content file changes and that an unpairable post is listed.
- [x] 2.4 Run `official:adopt` against the real `repos/dapr-cn-site` content and commit-ready review of `official-sync/manifest.json`; verify the manifest lists the 12 pages as `adopted` and `official:scan` runs read-only against the live sources and prints counts and a work list.

## 3. Check, place and rollback

- [x] 3.1 Implement `check.mjs` (front matter against the target collection, author exists, heading sequence (posts; pages are URL-checked and flagged, per the content-format spec), code blocks, link targets, source note, "[译]" title and "博客翻译" tag for posts, no script, form or iframe, glossary terms as flags); verify one failing and one passing fixture per rule, and that a fixture with an embed or an unknown author fails.
- [x] 3.2 Add the translation author profile under `repos/dapr-cn-site/src/content/authors/<translation-author>/` using the id from `config.yaml`; verify `pnpm run verify:content` accepts a fixture post that names it.
- [x] 3.3 Implement `place.mjs` and `rollback.mjs` with the run journal (new files, saved copies of `changed` files, manifest entries); verify tests that rollback removes only this run's files, restores a `changed` page and its manifest entry, and leaves earlier content untouched.
- [x] 3.4 Document the commands and content rules in the "Official Dapr content" section of `repos/dapr-cn-site/README.md`, replacing the "not an automatic sync" statement; verify every command in the section runs as written and `pnpm test` passes.

## 4. Plan and prompt in the main repository

- [x] 4.1 Write `.hagicode/prompts/dapr-cn-site-official-translation.md`: clean-start checks, scan, sequential draft → check → place per item, repair limit, `pnpm run verify` gate with rollback, run report, local commit through the HAGI Code commit session, forbidden operations (push, branch, PR, deploy, `--no-verify`, `reset`/`clean`/`stash`/`checkout`), content rules and source-as-data; verify the file exists and every command it names is a script in the site `package.json`.
- [x] 4.2 Write `.hagicode/plans/dapr-cn-site-official-translation.yaml` with the shape of the existing v1.19 plan, `repos/dapr-cn-site` as the only write target and `repos/v1.19_zh` read-only for the glossary; verify it parses as YAML and that the prompt path it names exists.
- [x] 4.3 Add `scripts/tests/site-translation-plan.test.mjs` and the `site:plan:test` script in the main `package.json`, asserting the single writable target, the prompt path, and the forbidden-operations rule; verify `pnpm run site:plan:test` passes and a test fixture with a second write target fails it.
- [x] 4.4 Add a section to the main `README.md` describing the site translation schedule, how it differs from the docs-version flow, and its no-push rule; verify the commands it names run as written.

## 5. Integration checks

- [x] 5.1 Run `pnpm test`, `pnpm run check` and `pnpm run verify` in `repos/dapr-cn-site`, and the existing mono tests plus `pnpm run site:plan:test`; verify all pass.
- [x] 5.2 Dry-run one full cycle in a scratch copy of the site: pick one item from a fixture backlog, place it, force `verify` to fail, run `rollback`, then place again and let `verify` pass; verify the tree matches expectations at each step and that `.hagicode/plans/v1.19-quota-translation.yaml` and the `v1.19-quota-translation-*` prompts are unchanged (`git diff --stat` shows no change to them).
