import assert from 'node:assert/strict'
import test from 'node:test'
import { begin, initial, newPlan, planTemplates, reorderExercise } from '../static/model.js'
import { mergeTraining, putJournal } from '../static/journal.js'

function training() {
  const plan = newPlan(planTemplates[0])
  return { ...initial(), plans: [plan], active: begin(plan) }
}

test('a lost reply retries the same conditional write and recognizes the committed state', async () => {
  const state = training()
  const requests = []
  const result = await putJournal(async (path, request) => {
    requests.push(request.body)
    if (requests.length === 1) throw new TypeError('Failed to fetch')
    return Response.json({ current: { version: 2, state } }, { status: 409 })
  }, 1, JSON.stringify(state), {})
  assert.deepEqual(result, { version: 2 })
  assert.equal(requests.length, 2)
  assert.equal(requests[0], requests[1])
  assert.deepEqual(JSON.parse(requests[0]), { version: 1, state })
})

test('repeated timeouts stop after one retry, validation errors are not retried', async () => {
  let calls = 0
  const timeout = async () => { calls++; throw new DOMException('timeout', 'TimeoutError') }
  await assert.rejects(putJournal(timeout, 1, '{}', {}), /连接中断/)
  assert.equal(calls, 2)
  const invalid = async () => { calls++; return new Response(null, { status: 400 }) }
  await assert.rejects(putJournal(invalid, 1, '{}', {}), /格式/)
  assert.equal(calls, 3)
})

test('a stale write never accepts different data or assumes an uploaded photo was saved', async () => {
  const current = { version: 5, state: training() }
  const api = async () => Response.json({ current }, { status: 409 })
  assert.deepEqual(await putJournal(api, 4, '{}', {}), { current })
  assert.deepEqual(await putJournal(api, 4, JSON.stringify(current.state), { avatar: null }), { current })
  await assert.rejects(putJournal(api, 6, '{}', {}), /版本冲突/)
})

test('concurrent input preserves different sets, fields, the local position and remote settings', () => {
  const base = training(), local = structuredClone(base), remote = structuredClone(base)
  local.active.index = 1
  local.active.items[0].rows[0].kg = 12.5
  remote.active.items[0].rows[0].reps = 8
  remote.active.items[1].rows[1].done = true
  remote.name = '新昵称'
  const { merged, conflicts } = mergeTraining(base, local, remote)
  assert.deepEqual(conflicts, [])
  assert.deepEqual(merged.active.items[0].rows[0], { kg: 12.5, reps: 8, done: false })
  assert.equal(merged.active.items[1].rows[1].done, true)
  assert.equal(merged.name, remote.name)
  assert.equal(merged.active.index, 1)
  assert.equal(remote.active.items[0].rows[0].kg, 0)
})

test('two different weights require a choice and never silently overwrite the remote set', () => {
  const base = training(), local = structuredClone(base), remote = structuredClone(base)
  local.active.items[0].rows[0].kg = 20
  remote.active.items[0].rows[0].kg = 30
  const { merged, conflicts } = mergeTraining(base, local, remote)
  assert.equal(conflicts.length, 1)
  const { key, target, local: mine, remote: theirs } = conflicts[0]
  assert.equal(mine, 20)
  assert.equal(theirs, 30)
  assert.equal(target[key], 30)
  target[key] = mine
  assert.equal(merged.active.items[0].rows[0].kg, 20)
  assert.equal(remote.active.items[0].rows[0].kg, 30)
})

test('never merge rows by position after swapping two copies of the same exercise', () => {
  const base = training()
  base.active.items[1] = structuredClone(base.active.items[0])
  const local = structuredClone(base), remote = structuredClone(base)
  local.active.items[0].rows[0].kg = 20
  reorderExercise(remote.active, 0, 1)
  assert.equal(mergeTraining(base, local, remote), null)
  assert.equal(mergeTraining(base, remote, local), null)
})

test('never resurrect a finished session or merge mismatched workouts and layouts', () => {
  const base = training(), local = structuredClone(base)
  local.active.items[0].rows[0].kg = 20
  for (const change of [
    s => { s.active = null },
    s => { s.active.startTime = 'different' },
    s => { s.active.since = null },
    s => { s.active.items.reverse() },
    s => { s.active.items[0].sets--; s.active.items[0].rows.pop() },
  ]) {
    const remote = structuredClone(base)
    change(remote)
    assert.equal(mergeTraining(base, local, remote), null)
  }
  local.logs.push(local.active)
  local.active = null
  assert.equal(mergeTraining(base, local, base), null)
})
