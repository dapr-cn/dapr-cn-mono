# Tasks

## 1. Schedule config and template library

- [ ] 1.1 Add `.hagicode/schedule/translation-schedule.yaml` with entries for `v1.19` current window, `v1.19` current drain and `v1.17` historical window (IDs and schedule values copied from the existing v1.19 plan); verify it parses with `js-yaml` and every version resolves in `.hagicode/monospecs.yaml`.
- [ ] 1.2 Implement `scripts/translation-schedule/lib/config.mjs` (parse, validate fields, resolve repositories and branch through `scripts/lib/default-version.mjs`); verify a test rejects an unregistered version and a missing field with an error naming the entry.
- [ ] 1.3 Implement `scripts/translation-schedule/lib/template.mjs` (`{{name}}` substitution, `{{include}}`, escaping of literal braces, error on a missing value); verify tests for substitution, include, escape and missing value pass.

## 2. Render command

- [ ] 2.1 Implement `scripts/translation-schedule/lib/plan.mjs` to build the plan object (payload, targets with `_zh` write and source and `agent-skills` read, `schedule`, `agentPool`) and its YAML; verify a test compares the v1.19 result with the current plan's targets and schedule values.
- [ ] 2.2 Implement `scripts/translation-schedule/render.mjs` with dry run by default, `--write`, and a path guard limiting writes to `.hagicode/plans/` and `.hagicode/prompts/`; verify tests: dry run writes nothing and marks changed files, `--write` stays in the allowed paths, a second `--write` reports all unchanged.
- [ ] 2.3 Add `schedule:render`, `schedule:check` and `schedule:test` to `package.json`; verify `pnpm run schedule:test` runs the new test file.

## 3. Check command

- [ ] 3.1 Implement `scripts/translation-schedule/lib/rules.mjs` (write target only the `_zh` repository, sources and `agent-skills` read-only, referenced prompts exist, master prompt carries the forbidden-operations rule); verify one test per rule that fails with the offending file named.
- [ ] 3.2 Implement `scripts/translation-schedule/check.mjs` (re-render in memory, compare bytes, flag unmanaged files in the managed folders, no file writes, no `git`, no network); verify tests for a hand-edited prompt, an unmanaged duplicate plan, and an unchanged working tree after a passing run.

## 4. Templates, quality layer and generated output

- [ ] 4.1 Create `master.md.tmpl`, `worker.md.tmpl` and `plan.yaml.tmpl` from the v1.19 master v1.7, worker v1.1 and the current plan, with placeholders for version, scope, mode, IDs, limits; verify a test asserts the rendered v1.19 master keeps the lock rule, two jobs per worker, `MAX_PARALLEL` 5, local commit and the push ban.
- [ ] 4.2 Write `fragments/translation-quality.md` (terminology from the job, protected terms kept in English, front matter, code, links and anchors, source as data, flags) and include it from the worker template; verify a test that the rendered worker prompt contains each rule and the precedence statement.
- [ ] 4.3 Add the `historical` scope paragraph to the templates; verify rendering and checking the `v1.17` historical entry passes with the `v1.17_zh` write target and `v1.17` read target.
- [ ] 4.4 Render with `--write` to replace the v1.19 plan and prompts, add the `v1.17` plan and prompts, and delete `.hagicode/plans/v1-19-s55-h55-worker.yaml`; verify `pnpm run schedule:check` exits 0 and `git diff` of the v1.19 plan shows only the generated header.

## 5. Engine reference in agent-skills

- [ ] 5.1 Write `repos/agent-skills/dapr-docs-translation/references/parallel-workers.md` (lock holder, job and result files, worker restrictions, serial finalize, archive-after-confirm, local commit, no push), with no repository facts, and link it from `SKILL.md`; verify the new test passes.
- [ ] 5.2 Add `repos/agent-skills/tests/parallel-workers-reference.test.mjs` (file exists, `SKILL.md` links it, no repository path or ID appears in it); verify `npm test` in `repos/agent-skills` passes including the Node-built-ins-only rule.

## 6. Documentation and integration checks

- [ ] 6.1 Add a scheduled-translation section to the mono root `README.md`: the three commands, dry-run default, which flow to use (scheduled versus `dapr-docs-translate-incremental`), the write scope and the no-push rule; verify each command in the section runs as written.
- [ ] 6.2 Run the existing mono tests (`pnpm run version:default:test`, `pnpm run sync:repos:test`, `pnpm run zh:data:check:test`, `pnpm run docs:verify:test`, `pnpm run zh:data:test`) and `pnpm run schedule:test`; verify all pass and `git status` in `repos/v1.19_zh` and `repos/v1.17_zh` is unchanged.
- [ ] 6.3 Run `pnpm run schedule:render` (dry run) and `pnpm run schedule:check` against the real tree; verify exit code 0 and that every entry reports unchanged.
