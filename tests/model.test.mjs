import assert from 'node:assert/strict'
import test from 'node:test'
import { initial, planTemplates, newPlan, week, begin, sets, adjustSets, scheduled, completed, volume, maxWeight, awards, weekday, add, addExercise, removeExercise, reorderExercise } from '../static/model.js'

test('new accounts have no plans and drafts never modify the templates or calendar', () => {
  const state = initial()
  assert.deepEqual(state.plans, [])
  assert.deepEqual(state.dates, {})
  assert.deepEqual(planTemplates.map(p => [p.name, p.items.length, sets(p), p.minutes]), [
    ['上肢力量训练', 6, 20, 50],
    ['下肢力量训练', 5, 16, 45],
    ['全身综合训练', 6, 19, 55],
  ])
  for (const source of planTemplates) {
    const draft = newPlan(source)
    assert.deepEqual(draft.days, [])
    draft.items[0].sets = 9
    assert.notEqual(newPlan(source).items[0].sets, 9)
  }
  const blank = newPlan()
  assert.equal(blank.name, '')
  assert.deepEqual(blank.items, [])
  assert.equal(state.plans.length, 0)
  assert.deepEqual(scheduled(state, blank.start), [])
})

test('session set changes preserve the plan and copy only weight and reps', () => {
  const plan = newPlan(planTemplates[0])
  const session = begin(plan)
  const item = session.items[0]
  Object.assign(item.rows[3], { kg: 22.5, reps: 8, done: true })
  assert.equal(adjustSets(item, 1), true)
  assert.equal(sets(session), 21)
  assert.deepEqual(item.rows[4], { kg: 22.5, reps: 8, done: false })
  item.rows[4].done = true
  assert.equal(volume(session), 360)
  assert.equal(adjustSets(item, -1), true)
  assert.equal(volume(session), 180)
  assert.equal(adjustSets(item, -1), true)
  assert.equal(completed(session).length, 0)
  assert.equal(sets(session), 19)
  assert.equal(session.items[1].sets, 4)
  assert.equal(sets(plan), 20)
  assert.equal(begin(plan).items[0].rows.length, 4)
})

test('adding and moving a repeated exercise keeps the selected occurrence and its sets', () => {
  const plan = newPlan(planTemplates[0])
  const original = structuredClone(plan)
  const session = begin(plan)
  const first = session.items[0]
  session.since = null
  session.elapsed = 13000
  Object.assign(first.rows[0], { kg: 34.5, reps: 9, done: true })
  addExercise(session, { id: first.id, sets: 2, reps: 8 })
  const added = session.items.at(-1)
  assert.equal(session.index, 0)
  assert.equal(sets(session), 22)
  assert.deepEqual(added.rows, Array(2).fill({ kg: 0, reps: 8, done: false }))
  assert.notEqual(added.rows[0], added.rows[1])
  assert.equal(reorderExercise(session, 6, 0), true)
  assert.equal(session.index, 1)
  assert.equal(session.items[0], added)
  assert.equal(reorderExercise(session, 1, 6), true)
  assert.equal(session.index, 6)
  assert.equal(session.items[6], first)
  assert.equal(volume(session), 310.5)
  assert.equal(session.since, null)
  assert.equal(session.elapsed, 13000)
  assert.deepEqual(plan, original)
})

test('removal keeps the current exercise or selects its next or previous neighbor', () => {
  const plan = newPlan(planTemplates[0])
  const session = begin(plan)
  const [first, current, next] = session.items
  session.index = 1
  first.rows[0].done = current.rows[0].done = true
  assert.equal(removeExercise(session, 5), true)
  assert.equal(session.index, 1)
  assert.equal(removeExercise(session, 0), true)
  assert.equal(session.items[session.index], current)
  assert.equal(completed(session).length, 1)
  assert.equal(removeExercise(session, 0), true)
  assert.equal(session.items[session.index], next)
  assert.equal(completed(session).length, 0)
  session.index = 2
  assert.equal(removeExercise(session, 2), true)
  assert.equal(session.index, 1)
  assert.equal(removeExercise(session, 1), true)
  assert.equal(removeExercise(session, 0), false)
  assert.equal(session.index, 0)
  assert.deepEqual(session.items, [next])
  assert.equal(sets(plan), 20)
})

test('session set count stays within server limits and matches saved rows', () => {
  const item = begin(newPlan(planTemplates[0])).items[0]
  for (const [delta, limit] of [[-1, 1], [1, 20]]) {
    for (let i = 0; i < 20; i++) {
      adjustSets(item, delta)
      assert.equal(item.sets, item.rows.length)
    }
    assert.equal(item.sets, limit)
    assert.equal(adjustSets(item, delta), false)
  }
})

test('weekly plans respect start date, rest days and date overrides across years', () => {
  const d = '2026-12-31'
  const journal = initial()
  journal.plans = planTemplates.map((source, i) => ({
    ...newPlan(source, d), id: i + 1, days: [weekday(add(d, i * 2))],
  }))
  assert.equal(week(d)[6], '2027-01-03')
  assert.equal(scheduled(journal,'2026-12-24').length,0)
  assert.equal(scheduled(journal,d)[0].id,1)
  assert.equal(scheduled(journal,'2027-01-02')[0].id,2)
  journal.dates[d] = 0
  assert.equal(scheduled(journal,d).length,0)
  journal.dates[d] = 3
  assert.equal(scheduled(journal,d)[0].id,3)
  assert.equal(scheduled(journal,'2027-01-07')[0].id,1)
})

test('logs are snapshots, unchecked sets are excluded and unique dates count once', () => {
  const p = newPlan(planTemplates[0])
  const session = begin(p)
  assert.equal(sets(session),20)
  p.items[0].sets=2
  Object.assign(session.items[0].rows[0],{kg:22.5,done:true})
  session.items[1].rows[0].kg=20
  assert.equal(sets(session),20)
  assert.equal(completed(session).length,1)
  assert.equal(volume(session),225)
  const log = d => ({...session,date:d})
  const logs = [log('2026-12-14'),log('2026-12-14'),log('2026-12-15')]
  assert.equal(awards([]).filter(a=>a.won).length,0)
  assert.equal(awards(logs).find(a => a.key === 'debut').won,true)
  assert.equal(awards(logs).find(a => a.key === 'star').won,false)
  logs.push(log('2026-12-16'))
  assert.equal(awards(logs).find(a => a.key === 'star').won,true)
  assert.equal(awards(logs).find(a => a.key === 'compass').n,1)
})

test('weekly schedule respects an inclusive end date and explicit overrides', () => {
  const state = initial()
  const p = { ...newPlan(planTemplates[0], '2026-01-01'), days: [5], end: '2026-01-10' }
  state.plans.push(p)
  assert.deepEqual(scheduled(state,'2026-01-10'),[p])
  assert.deepEqual(scheduled(state,'2026-01-17'),[])
  state.dates['2026-01-17'] = p.id
  assert.deepEqual(scheduled(state,'2026-01-17'),[p])
  p.end = null
  assert.deepEqual(scheduled(state,'2026-01-24'),[p])
})

test('max weight uses completed sets for the same exercise across saved workouts', () => {
  const logs = [
    { items: [
      { id: 1, rows: [{ done: true, kg: 20 }, { done: true, kg: 22.5 }, { done: false, kg: 30 }] },
      { id: 2, rows: [{ done: true, kg: 80 }] },
    ] },
    { items: [{ id: 1, rows: [{ done: true, kg: 21 }] }] },
  ]
  assert.equal(maxWeight(logs, 1), 22.5)
  assert.equal(maxWeight(logs, 2), 80)
  assert.equal(maxWeight(logs, 3), null)
  assert.equal(maxWeight(logs.slice(1), 1), 21)
})

test('sets missing weight count towards attendance but do not establish weight records', () => {
  const logs = ['2026-01-01','2026-01-02','2026-01-03'].map((date,i) => ({
    date, minutes:null, items:[{id:1,rows:[{done:true, kg:i===2 ? 0 : null, reps:8+i}]}],
  }))
  const progress = Object.fromEntries(awards(logs).map(a=>[a.key,a.n]))
  assert.equal(progress.star,3)
  assert.equal(progress.level,0)
  assert.equal(progress.fifty,3)
  assert.equal(volume(logs[0]),0)
  assert.equal(maxWeight(logs.slice(0, 2), 1), null)
  assert.equal(maxWeight(logs, 1), 0)
})
