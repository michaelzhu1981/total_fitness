import { challenges, ranks, upgrades } from './trophy-data.js'
import { serial, hundredths, collectPeak } from './progress.js'

function session(log, mark) {
  const moves = new Map()
  const patterns = new Set()
  let full = true
  let sets = 0
  let reps = 0
  for (const { id, rows } of log.items) {
    let same = 0, rising = 0, previous, earlier
    for (const row of rows) {
      if (!row.done) {
        full = false
        previous = earlier = undefined
        continue
      }
      if (!moves.has(id)) moves.set(id, [])
      moves.get(id).push(row)
      sets++
      reps += row.reps
      same = previous && row.kg != null && previous.kg != null && row.reps === previous.reps && hundredths(row.kg) === hundredths(previous.kg) ? same + 1 : 1
      rising = previous && row.reps > previous.reps ? rising + 1 : 1
      mark('steady', same, id)
      mark('climb', rising, id)
      if (earlier?.reps === row.reps && previous.reps !== row.reps) mark('mirror', 1, id)
      earlier = previous
      previous = row
    }
  }
  for (const rows of moves.values()) {
    const counts = rows.map(row => row.reps)
    if (new Set(counts).size < 2) continue
    const signature = counts.join(',')
    if (patterns.has(signature)) mark('duet')
    patterns.add(signature)
  }
  return { moves, sets, reps, complete: full && moves.size >= 2 }
}

export function evaluate(logs) {
  const list = challenges.map(c => ({ ...c, n: 0, won: false, earnedOn: null }))
  for (const badge of list) {
    if (upgrades[badge.key]) {
      badge.track = [badge.goal, ...upgrades[badge.key]].map((goal, i) => ({ goal, rank: ranks[i] }))
      badge.tier = 0
    }
  }
  const byKey = new Map(list.map(c => [c.key, c]))
  const records = []
  byKey.get('level').records = records
  const history = new Map()
  const best = new Map()
  const weekdays = new Map()
  const totals = { fifty: 0, echo: 0, crew: 0, orbit: 0, journal: 0, perfect: 0, flame: 0 }
  let firstDate, trainingDays = 0, lastDay, beat = 0, weekDays = 0, monthDays = 0, month

  // Compare daily peaks only after collecting all sessions from that date.
  const days = new Map()
  for (const log of logs) {
    if (!days.has(log.date)) days.set(log.date, [])
    days.get(log.date).push(log)
  }
  for (const date of [...days.keys()].sort()) {
    const milestones = []
    function mark(key, score = 1, id) {
      const badge = byKey.get(key)
      badge.n = Math.max(badge.n, score)
      if (!badge.won && badge.n >= badge.goal) {
        badge.won = true
        badge.earnedOn = date
        badge.inscription = { id, score }
        milestones.push(badge.inscription)
      }
      while (badge.track && score >= badge.track[badge.tier]?.goal) {
        const stage = badge.track[badge.tier++]
        stage.date = date
        badge.rank = stage.rank
      }
    }
    const day = serial(date)
    const peaks = new Map()
    let noteOfDay, finished = false, trained = false, daySets = 0
    for (const log of days.get(date)) {
      const { moves, sets, reps, complete } = session(log, mark)
      if (!sets) continue
      trained = true
      daySets += sets
      mark('debut')
      mark('globe', moves.size)
      totals.fifty += sets
      totals.echo += reps
      if (moves.size >= 3) totals.crew += sets
      finished ||= complete
      const note = typeof log.note === 'string' && log.note.trim()
      if (note) {
        noteOfDay ||= note
        if (/🐳|🐋/u.test(note)) mark('wave')
        if (date.slice(5, 7) === date.slice(8)) mark('twins')
      }

      const hour = Number(log.startTime?.slice(0, 2))
      const slot = hour >= 5 && hour < 12 ? 'am' : hour >= 17 && hour < 22 ? 'pm' : null
      let fresh = false, returning = false
      for (const [id, rows] of moves) {
        if (!history.has(id)) {
          history.set(id, { days: 0, sets: 0, plans: new Set() })
          fresh = true
        }
        const move = history.get(id)
        if (move.last !== day) {
          if (day - move.last >= 14) returning = true
          move.last = day
          if (++move.days === 3) totals.orbit++
        }
        move.sets += rows.length
        if (log.id != null) move.plans.add(log.id)
        mark('transfer', move.plans.size, id)
        mark('specialist', move.sets, id)
        if (slot) {
          const opposite = slot === 'am' ? 'pm' : 'am'
          mark('dawn', move[opposite] < day ? 2 : 1, id)
          move[slot] ??= day
        }
        for (const row of rows) collectPeak(peaks, date, id, row)
      }
      if (fresh && returning) mark('reunion')
    }
    if (!trained) continue
    firstDate ??= date
    trainingDays++
    for (const [key, peak] of peaks) {
      const previous = best.get(key)
      if (previous >= peak.reps) continue
      if (previous != null) records.push({ ...peak, previous })
      best.set(key, peak.reps)
    }
    mark('level', records.length)
    mark('compass', history.size)
    if (noteOfDay) totals.journal++
    if (finished) totals.perfect++

    const weekday = new Date(day * 86400000).getUTCDay()
    const prior = weekdays.get(weekday)
    const run = prior?.day === day - 7 ? prior.run + 1 : 1
    weekdays.set(weekday, { day, run })
    mark('bus', run)
    mark('weekdays', weekdays.size)
    beat = day - lastDay === 2 ? beat + 1 : 1
    mark('rhythm', beat)
    weekDays = lastDay >= day - ((weekday + 6) % 7) ? weekDays + 1 : 1
    mark('star', weekDays)
    lastDay = day
    if (month !== date.slice(0, 7)) {
      month = date.slice(0, 7)
      monthDays = 0
    }
    if (++monthDays === 4) totals.flame++
    for (const [key, score] of Object.entries(totals)) mark(key, score)
    for (const entry of milestones) {
      Object.assign(entry, { firstDate, trainingDays, daySets, sets: totals.fifty, note: noteOfDay })
    }
  }
  byKey.get('weekdays').weekdays = [...weekdays.keys()].map(day => (day + 6) % 7)
  return list
}

export function unlocked(before, after) {
  const prior = new Map(before.map(c => [c.key, c]))
  const names = []
  for (const badge of after) {
    if (!badge.won) continue
    const old = prior.get(badge.key)
    if (!old?.won) names.push(badge.name)
    else if (badge.tier > old.tier) names.push(badge.name + ' · ' + badge.rank)
    else if (badge.repeatable && badge.n > old.n) names.push(badge.name + ' × ' + (badge.n - old.n))
  }
  return names
}
