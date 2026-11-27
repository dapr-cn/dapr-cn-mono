// Checks the scheduled site translation plan and its run prompt: one writable repository, a prompt that exists,
// and a forbidden-operations section that names every operation the run must never perform.

import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import yaml from 'js-yaml'

const MONO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const PLAN_PATH = '.hagicode/plans/dapr-cn-site-official-translation.yaml'
const SITE_REPO = 'repos/dapr-cn-site'
const FORBIDDEN_SECTION = '## 禁止的操作'
// Each token must appear in the forbidden-operations section of the prompt.
const FORBIDDEN_TOKENS = ['git push', '--no-verify', 'git reset', 'git clean', 'git stash', 'git checkout', '建分支', '开 PR', '部署']

/** Problems with a parsed plan. `root` is the directory the prompt path is relative to. */
export function planProblems(plan, root = MONO_ROOT) {
  const problems = []
  const preset = plan?.payload?.presetTaskInput
  const repositories = preset?.targets?.targetRepositories ?? []
  const writable = repositories.filter((repository) => repository.accessType === 'write')
  if (writable.length !== 1) {
    problems.push(`expected exactly one writable target, found ${writable.length}`)
  } else if (writable[0].path !== SITE_REPO) {
    problems.push(`the writable target must be ${SITE_REPO}, found ${writable[0].path}`)
  }
  const promptPath = preset?.fileInputs?.normalSessionInput?.path
  if (!promptPath) {
    problems.push('the plan names no prompt path')
  } else if (!existsSync(path.join(root, promptPath))) {
    problems.push(`prompt not found: ${promptPath}`)
  }
  return problems
}

/** Problems with the prompt text: the forbidden-operations section must exist and name every forbidden token. */
export function forbiddenProblems(promptText) {
  const start = promptText.indexOf(FORBIDDEN_SECTION)
  if (start === -1) return [`prompt has no "${FORBIDDEN_SECTION}" section`]
  const rest = promptText.slice(start + FORBIDDEN_SECTION.length)
  const next = rest.search(/\n## /)
  const section = next === -1 ? rest : rest.slice(0, next)
  return FORBIDDEN_TOKENS.filter((token) => !section.includes(token)).map((token) => `forbidden section does not name: ${token}`)
}

const loadPlan = (text) => yaml.load(text)
const realPlanText = readFileSync(path.join(MONO_ROOT, PLAN_PATH), 'utf8')
const realPlan = loadPlan(realPlanText)
const realPrompt = readFileSync(path.join(MONO_ROOT, realPlan.payload.presetTaskInput.fileInputs.normalSessionInput.path), 'utf8')

test('the site plan parses and has exactly one writable target, the site repository', () => {
  assert.deepEqual(planProblems(realPlan), [])
})

test('the run prompt exists and its forbidden-operations section names every forbidden operation', () => {
  assert.deepEqual(forbiddenProblems(realPrompt), [])
})

test('a fixture plan with a second writable target fails', () => {
  const plan = structuredClone(realPlan)
  plan.payload.presetTaskInput.targets.targetRepositories.push({
    path: 'repos/v1.19_zh',
    name: 'v1.19_zh',
    displayName: 'v1.19_zh',
    accessType: 'write',
  })
  assert.match(planProblems(plan).join('\n'), /expected exactly one writable target, found 2/)
})

test('a fixture plan whose only writable target is another repository fails', () => {
  const plan = structuredClone(realPlan)
  plan.payload.presetTaskInput.targets.targetRepositories[0].path = 'repos/v1.19_zh'
  assert.match(planProblems(plan).join('\n'), /the writable target must be repos\/dapr-cn-site/)
})

test('a fixture plan whose prompt path does not exist fails', () => {
  const plan = structuredClone(realPlan)
  plan.payload.presetTaskInput.fileInputs.normalSessionInput.path = '.hagicode/prompts/does-not-exist.md'
  assert.match(planProblems(plan).join('\n'), /prompt not found/)
})

test('a fixture prompt that drops the push rule fails', () => {
  const promptWithoutPush = realPrompt.replace('`git push`', '（已删除）')
  assert.match(forbiddenProblems(promptWithoutPush).join('\n'), /forbidden section does not name: git push/)
})

test('a fixture prompt without a forbidden-operations section fails', () => {
  assert.match(forbiddenProblems('# 无禁止项\n').join('\n'), /has no "## 禁止的操作" section/)
})
