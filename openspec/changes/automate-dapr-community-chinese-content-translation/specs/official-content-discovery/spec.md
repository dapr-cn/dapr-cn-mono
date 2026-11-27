# Spec Delta

## Purpose

Defines how the Dapr Chinese community site (`cn.dapr.io`) finds official Dapr content that has no Chinese version yet, or whose Chinese version is out of date, and records what has been translated, so a scheduled run always knows which official article to translate next.

## ADDED Requirements

### Requirement: Official sources are read from their public origin
The scan SHALL read official pages from the `content/` tree of the `dapr/website` repository and official blog posts from `blog.dapr.io` (its RSS feed for recent posts and its sitemap for the full history). It SHALL NOT require a local checkout of either source and SHALL NOT write to either.

#### Scenario: Pages and posts are both discovered
- **WHEN** the scan runs with network access
- **THEN** it lists one item per Markdown page under `dapr/website` `content/` and one item per post URL of the blog sitemap, each with a source URL and a content hash

#### Scenario: Source is unreachable
- **WHEN** a source cannot be read
- **THEN** the scan reports that source as unavailable with the reason, still reports the other source, and exits non-zero without changing any file

### Requirement: Translation state is kept in a manifest
The site repository SHALL keep a manifest that records, for each official item, its kind (`page` or `blog`), source URL, source reference and hash, target file, status and the time of the last translation. Only the sync script SHALL write the manifest.

#### Scenario: Manifest entry after a translation
- **WHEN** a translated item is placed in the site content
- **THEN** its manifest entry holds the source hash that was translated and the target file path

#### Scenario: Hand-edited manifest
- **WHEN** the manifest differs from what the script would write for the recorded state
- **THEN** the status command reports the manifest as inconsistent and names the entry

### Requirement: Items are classified against the manifest
The scan SHALL classify each official item as `new` (official, newer than the recorded baseline, no translation), `backfill` (older than the baseline, no translation), `changed` (translated, and the source hash differs), `fresh`, `adopted` (translated before the manifest existed), `skipped` (excluded with a reason) or `blocked` (failed three times). It SHALL pick work from `new`, `backfill` and `changed` only.

#### Scenario: New official post
- **GIVEN** a blog post published after the baseline date and absent from the manifest
- **WHEN** the scan runs
- **THEN** the post is classified `new` and listed ahead of every `backfill` item

#### Scenario: Old official post never translated
- **GIVEN** a blog post published before the baseline date and absent from the manifest
- **WHEN** the scan runs
- **THEN** the post is classified `backfill`

#### Scenario: Official page updated
- **GIVEN** an adapted page whose recorded source hash differs from the current source
- **WHEN** the scan runs
- **THEN** the page is classified `changed` and is not retranslated unless it is picked for work

#### Scenario: Blocked item
- **WHEN** an item has failed three times
- **THEN** the scan classifies it `blocked`, never picks it, and lists it for a person

### Requirement: Existing translations are adopted without rewriting
The first run of the sync SHALL record the twelve adapted pages in `src/content/site/` and the posts that cite an official original as `adopted`, pairing each with its source from its own front matter or original link, and SHALL NOT modify any content file while doing so. A pairing that cannot be derived SHALL be reported and left unrecorded.

#### Scenario: Adapted page is adopted
- **GIVEN** `src/content/site/learn.md` with `source: "https://dapr.io/learn/"`
- **WHEN** adoption runs
- **THEN** the manifest records it against the `dapr/website` source page and the content file is byte-identical afterwards

#### Scenario: Reprint without a derivable official original
- **WHEN** a translated post names no official original
- **THEN** adoption lists it as unpaired and creates no entry

### Requirement: The scan and status never write
The scan and status commands SHALL NOT create, modify or delete any file, and SHALL print the counts per class and the ordered work list.

#### Scenario: Scan leaves the tree unchanged
- **WHEN** the scan runs
- **THEN** the working tree of the site repository is identical before and after

### Requirement: Work order and size are bounded
The work list SHALL order `new` before `changed` before `backfill`, and within a class newest first, and SHALL be limited to the configured number of items and source bytes per run.

#### Scenario: Backlog larger than the limit
- **WHEN** more items are pending than the per-run limit allows
- **THEN** only the first items by that order are picked, and the rest stay pending for the next run
