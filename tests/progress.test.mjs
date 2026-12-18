import assert from 'node:assert/strict'
import test from 'node:test'
import { add, awards } from '../static/model.js'
import { unlocked } from '../static/trophies.js'
import { sphere } from '../static/planet-art.js'
import { galaxy, matchups } from '../static/progress.js'
import { inscription, duelHistory, sky, worldDetail } from '../static/trophy-view.js'

const date = day => add('2025-12-31', day)
const move = (id, count, reps = 8, kg = 0) => ({
  id, rows: Array.from({ length: count }, () => ({ kg, reps, done: true })),
})
const log = (day, ...items) => ({ date: date(day), items, index: 0 })
const badge = (logs, key) => awards(logs).find(b => b.key === key)

test('ten progressive awards start at the original goal and can jump tiers without changing first unlock', () => {
  const tracks = awards([]).filter(x => x.track)
  assert.equal(tracks.length, 10)
  for (const b of tracks) {
    assert.equal(b.tier, 0)
    assert.equal(b.track.length, 5)
    assert.equal(b.track[0].goal, b.goal)
    assert.ok(b.track.every((s, i) => s.rank && (!i || s.goal > b.track[i - 1].goal)))
  }
  const start = [log(0, move(1, 49)), log(1, move(1, 1))]
  const later = [log(2, move(1, 450)), ...start]
  const trophy = badge(later, 'fifty')
  assert.equal(trophy.rank, '史诗')
  assert.equal(trophy.earnedOn, date(1))
  assert.deepEqual(trophy.track.map(s => s.date), [date(1), date(2), date(2), undefined, undefined])
  assert.ok(unlocked(awards(start), awards(later)).includes('力量积累 · 史诗'))
  assert.equal(badge([...later, log(3, move(1, 4501))], 'fifty').tier, 5)
  assert.equal(badge(start, 'fifty').tier, 1)
  assert.equal(badge(start.slice(0, 1), 'fifty').inscription, undefined)
})

test('first-day inscription uses checked history through that day and escapes user text', () => {
  const first = log(0, move(1, 2, 7))
  const next = { ...log(4, move(1, 2, 9)), note: '<em>感受</em>' }
  const later = log(8, move(1, 1, 11))
  const item = badge([later, next, first, log(4, move(1, 1, 10))], 'level')
  const story = inscription(item, { 1: { name: '<动作>' } })
  assert.match(story, /从 7 次到 10 次/)
  assert.match(story, /5 天里训练了 2 天，共完成 5 组/)
  assert.match(story, /&lt;动作&gt;/)
  assert.match(story, /&lt;em&gt;感受/)
  assert.equal(inscription(badge([first], 'level'), {}), '')
})

test('all four rivals use the nearest eligible past date or historical peak, grouped by movement and weight', () => {
  const entry = (day, n) => log(day, move(1, 1, n, 22.5))
  const logs = [entry(400, 12), entry(400, 10), entry(370, 11), entry(390, 7), entry(35, 8),
    entry(0, 14), log(395, move(2, 1, 99, 22.5), move(1, 1, 99, 22.51), move(1, 1, 99, null))]
  for (const [mode, day, delta] of [['last',390,5], ['month',370,1], ['year',35,4], ['best',0,-2]]) {
    const latest = matchups(logs, mode).filter(x => x.date === date(400))
    assert.equal(latest.length, 1)
    assert.equal(latest[0].from, date(day))
    assert.equal(latest[0].delta, delta)
  }
  assert.equal(matchups(logs.slice(0, 2), 'last').length, 0)
  assert.equal(matchups([entry(0, 8), entry(29, 8)], 'month').length, 0)
  assert.equal(matchups([entry(0, 8), entry(30, 8)], 'month')[0].delta, 0)
})

test('live challenge shows target before check, supports zero kg, ignores later days and recomputes on uncheck', () => {
  const active = log(3, move(1, 1, 12))
  const logs = [log(0, move(1, 1, 8)), log(4, move(1, 1, 14))]
  const preview = () => matchups(logs, 'best', active)[0]
  assert.equal(preview().delta, 4)
  active.items[0].rows[0].done = false
  assert.equal(preview().delta, null)
  logs.push(log(3, move(1, 1, 10)))
  assert.equal(preview().delta, 2)
  const results = matchups(logs, 'best')
  assert.match(duelHistory('best', results, {1:{name:'平板支撑'}}), /2026-01-03 首次超越/)
  assert.match(duelHistory('best', [], {}), /即可获得称号/)
  active.items[0].rows[0].kg = 1
  assert.equal(preview(), undefined)
})

test('galaxy counts each completed set once and recomputes stages, contributions and full constellation', () => {
  const catalog = ['胸部','背部','腿部','肩部','手臂','腹部','小腿','有氧'].map(part => ({ part }))
  const inactive = move(4, 1)
  inactive.rows[0].done = false
  const first = log(1, move(0, 1), move(1, 25), move(2, 96), move(6, 4), move(3, 300), inactive,
    move(5, 24), move(7, 100), move(8, 1))
  const worlds = galaxy([first], catalog)
  assert.deepEqual(worlds.map(x => x.stage), [0,0,1,2,0,0])
  assert.deepEqual(worlds[2].moves, [[2,96],[6,4]])
  assert.equal(worlds[5].part, '核心')
  assert.equal(worlds[5].next, 50)
  assert.match(sky(worlds), /已点亮 2 \/ 6/)
  const all = galaxy([log(2, ...catalog.map((_, i) => move(i, 1600)))], catalog)
  assert.ok(all.every(p => !p.next))
  assert.doesNotMatch(sky(all), /已点亮/)
  assert.ok(galaxy([], catalog).every(p => p.stage === 0))
})

test('all six planets light up at 50 sets and advance only at the new thresholds', () => {
  const catalog = ['胸部','背部','腿部','肩部','手臂','腹部'].map(part => ({ part, name: part }))
  const worlds = n => galaxy([log(0, ...catalog.map((_, i) => move(i, n)))], catalog)
  assert.match(worldDetail(worlds(0)[0], catalog), /保存 50 组/)
  assert.match(sky(worlds(49)), /已点亮 0 \/ 6/)
  assert.match(sky(worlds(50)), /已点亮 6 \/ 6/)
  for (const [stage, goal] of [50, 300, 800, 1600].entries()) {
    assert.ok(worlds(goal - 1).every(p => p.stage === stage && p.next === goal))
    assert.ok(worlds(goal).every(p => p.stage === stage + 1))
    assert.match(worldDetail(worlds(goal - 1)[0], catalog), /再完成 1 组/)
  }
  assert.match(sky(worlds(1599)), /已点亮 6 \/ 6/)
  assert.match(sky(worlds(1600)), /六颗星球均已达到星际文明/)
})

test('planet artwork follows each stage in the overview, detail and five-stage preview', () => {
  const catalog = ['胸部','背部','腿部','肩部','手臂','腹部'].map(part => ({ part, name: part }))
  const worlds = galaxy([log(0, ...[0,50,300,800,1600,299].map((n, i) => move(i, n)))], catalog)
  const grid = sky(worlds)
  const stagesOf = html => [...html.matchAll(/class="sphere stage-(\d)"/g)].map(m => Number(m[1]))
  assert.deepEqual(stagesOf(grid), [0,1,2,3,4,1])
  for (const p of worlds) {
    const detail = worldDetail(p, catalog)
    assert.deepEqual(stagesOf(detail), [p.stage,0,1,2,3,4])
    const surfaces = [...detail.matchAll(/class="globe"><svg[^>]*>([\s\S]*?)<\/svg>/g)].map(m => m[1])
    assert.equal(new Set(surfaces.slice(1)).size, 5)
    assert.equal(surfaces[0], surfaces[p.stage + 1])
  }
})

test('each planet retains its own surface at every stage, and only Uranus has rings', () => {
  const planets = galaxy([], {})
  const identities = new Set()
  for (const p of planets) {
    const surface = sphere(p, 0).match(/<g class="surface-[^>]+>([\s\S]+)<\/g>\s*<g transform=/)[1]
    assert.ok(surface.trim() && !surface.includes('undefined'))
    identities.add(surface)
    for (let stage = 0; stage <= 4; stage++) {
      const art = sphere(p, stage)
      assert.ok(art.includes(surface))
      assert.equal(art.includes('class="planet-ring"'), p.name === '天王星')
      assert.equal(art.includes('class="satellite"'), stage === 4)
    }
  }
  assert.equal(identities.size, 6)
})
