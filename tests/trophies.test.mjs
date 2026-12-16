import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { awards, add } from '../static/model.js'
import { unlocked } from '../static/trophies.js'
import { collections } from '../static/trophy-data.js'

const move = (id, reps = [8], kg = 0) => ({
  id, rows: reps.map(n => ({ reps: n || 1, kg, done: n !== 0 })),
})
const log = (date, items = [move(1)], meta = {}) => ({ date, id: 10, items, ...meta })
const start = '2026-12-28'
const series = (n, step = 1) => Array.from({ length: n }, (_, i) => log(add(start, i * step)))
const result = logs => Object.fromEntries(awards(logs).map(x => [x.key, x]))

test('five collections, unique local artwork and no dependency on imported definitions', () => {
  const blank = awards([])
  assert.equal(blank.length, 25)
  assert.equal(new Set(blank.map(x => x.key)).size, 25)
  assert.equal(new Set(blank.map(x => x.en)).size, 25)
  for (const type of Object.keys(collections)) assert.equal(blank.filter(x => x.type === type).length, 5)
  assert.equal(blank.filter(x => x.hidden).length, 5)
  assert.ok(blank.every(x => x.name && x.hint && !x.won && !x.n && x.earnedOn === null))
  const dir = new URL('../static/trophies/', import.meta.url)
  assert.deepEqual(readdirSync(dir).filter(f => !f.startsWith('.')).sort(),
    blank.filter(x => !x.sprite).map(x => x.key + '.png').sort())
  assert.equal(new Set(blank.filter(x => x.sprite).map(x => x.sprite)).size, 4)
  for (const file of ['trophies.js', 'trophy-data.js']) {
    const src = readFileSync(new URL('../static/' + file, import.meta.url), 'utf8')
    assert.doesNotMatch(src, /[a-f0-9]{8}-[a-f0-9]{4}-|https?:|third_party/i)
  }
})

test('only saved work counts, including note days and all-checked multi-move dates', () => {
  const empty = log(start, [move(1, [0])], { note: '🐳' })
  assert.ok(awards([empty]).every(x => !x.n))
  const entries = series(10).map(({date}) => log(date, [move(1),move(2)], {note: '练习'}))
  entries[0].items[0] = move(1, [8, 0])
  const data = result([empty, ...entries, entries[0]].reverse())
  assert.equal(data.debut.earnedOn, start)
  assert.equal(data.perfect.earnedOn, entries[3].date)
  assert.equal(data.journal.earnedOn, entries[9].date)
  assert.equal(data.fifty.n, 22)
  assert.equal(data.echo.n, 176)
  assert.equal(data.crew.n, 0)
  assert.equal(data.wave.n, 0)
  assert.equal(result(entries.slice(1)).journal.won, false)
})

test('long goals count sets separately from reps, grouped by move and session', () => {
  const work = series(10).map(({date}) => log(date, [20, 15, 15].map((n,i) => move(i, Array(n).fill(10)))))
  const data = result(work)
  assert.equal(data.crew.earnedOn, work[9].date)
  assert.equal(data.specialist.earnedOn, work[9].date)
  assert.equal(data.fifty.earnedOn, start)
  assert.equal(data.echo.earnedOn, work[1].date)
  assert.equal(result(work.slice(1)).specialist.won, false)
})

test('week boundaries, day gaps and dated stamps survive year changes and duplicates', () => {
  const days = series(3, 2)
  const data = result([days[1], ...days].reverse())
  assert.equal(data.star.earnedOn, '2027-01-01')
  assert.equal(data.rhythm.earnedOn, '2027-01-01')
  assert.equal(result([...days,log('2026-12-29')]).rhythm.won, false)
  assert.equal(result(series(7,8)).weekdays.earnedOn, add(start,48))
  assert.deepEqual(data.weekdays.weekdays, [0,2,4])
  assert.equal(result(series(4,7)).bus.earnedOn, add(start,21))
  assert.equal(result([...series(3,7), log(add(start,28))]).bus.n, 3)
  assert.equal(result([log('2027-01-02'),log('2027-01-03'),log('2027-01-04')]).star.n, 2)
  const months = ['2026-01','2026-03','2026-06','2026-08','2026-10','2027-01']
  const monthly = months.flatMap(m => [1,1,2,3,4,5].map(d => log(m+'-0'+d)))
  assert.equal(result(monthly).flame.earnedOn,'2027-01-04')
})

test('morning and evening need the same move on distinct dates', () => {
  const at = (d, hour, id=1) => log(add(start,d),[move(id)],{startTime:hour+':00:00'})
  const logs = [at(0,'05'),at(0,'17'),at(1,'04'),at(1,'12'),at(1,'22'),at(1,'18',2),log(add(start,2))]
  assert.equal(result(logs).dawn.n, 1)
  assert.equal(result([...logs,at(3,'21')]).dawn.earnedOn, add(start,3))
  assert.equal(result([...logs,at(3,'11')]).dawn.earnedOn, add(start,3))
})

test('exploration uses move identity, original plan ids, and dated history', () => {
  const six = Array.from({length:6},(_,i) => move(i))
  const trio = series(3).map(({date},i) => log(date, six, {id:i+1}))
  const data = result([...trio,trio[0]])
  assert.equal(data.globe.n,6)
  assert.equal(data.transfer.earnedOn,trio[2].date)
  assert.equal(data.orbit.earnedOn,trio[2].date)
  assert.equal(data.compass.n,6)
  const meet = gap => log(add(start, gap), [move(1), ...Array.from({length:9},(_,i) => move(i+20))])
  assert.equal(result([...trio,meet(15)]).reunion.won,false)
  assert.equal(result([...trio,meet(16)]).reunion.won,true)
  assert.equal(result([...trio,meet(16)]).compass.won,true)
})

test('technique patterns respect skipped sets, row order, different moves and weights', () => {
  const one = (...items) => result([log(start,items)])
  assert.equal(one(move(1,[8,8,8])).steady.won,true)
  assert.equal(one(move(1,[8,0,8,8])).steady.won,false)
  const weights = move(1,[8,8,8])
  weights.rows[1].kg=2.5
  assert.equal(one(weights).steady.won,false)
  assert.equal(one(move(1,[6,8,10])).climb.won,true)
  assert.equal(one(move(1,[6,8,0,10])).climb.won,false)
  assert.equal(one(move(1,[8,10,8])).mirror.won,true)
  assert.equal(one(move(1,[8,8,8])).mirror.won,false)
  assert.equal(one(move(1,[8,10]),move(2,[8,10])).duet.won,true)
  assert.equal(one(move(1,[8,10]),move(1,[8,10])).duet.won,false)
  assert.equal(one(move(1,[8,8]),move(2,[8,8])).duet.won,false)
})

test('one best result per date, move and weight, with repeat notifications and recalculation', () => {
  const baseline = [log(start,[move(1,[5,8]),move(2,[6],2.5)]), log(start,[move(1,[10])])]
  const next = [...baseline,log(add(start,1),[move(1,[9,10]),move(2,[7],2.51)])]
  assert.equal(result(next).level.n,0)
  const first = [...next,log(add(start,2),[move(1,[11,12])]),log(add(start,2),[move(1,[13])])]
  const last = [...first,log(add(start,3),[move(1,[14]),move(2,[8],2.5)])]
  const record = result(last.slice().reverse()).level
  assert.equal(record.earnedOn,add(start,2))
  assert.deepEqual(record.records.map(r => [r.id,r.kg,r.previous,r.reps]), [[1,0,10,13],[1,0,13,14],[2,2.5,6,8]])
  assert.ok(unlocked(awards(next),awards(first)).includes('再多一次'))
  assert.ok(unlocked(awards(first),awards(last)).includes('再多一次 × 2'))
  assert.equal(result(last.slice(-1)).level.n,0)
})

test('secret messages require real notes and checked work', () => {
  const note = text => result([log('2026-11-11',[move(1)],{note:text})])
  assert.equal(note('  ').twins.won,false)
  assert.equal(note('今天很棒 🐋').twins.won,true)
  assert.equal(note('今天很棒 🐋').wave.won,true)
  assert.equal(note('🐳').wave.won,true)
})
