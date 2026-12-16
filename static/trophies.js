import { challenges } from './trophy-data.js'

// Treat a local calendar date as an integer, independent of DST and the viewing device.
const serial = (date) => Date.parse(date + 'T00:00:00Z') / 86400000
const hundredths = (kg) => Math.round(kg * 100)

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
      mark('steady', same)
      mark('climb', rising)
      if (earlier?.reps === row.reps && previous.reps !== row.reps) mark('mirror')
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
  const byKey = new Map(list.map(c => [c.key, c]))
  const records = []
  byKey.get('level').records = records
  const history = new Map()
  const best = new Map()
  const weekdays = new Map()
  const totals = { fifty: 0, echo: 0, crew: 0, orbit: 0, journal: 0, perfect: 0, flame: 0 }
  let lastDay, beat = 0, weekDays = 0, monthDays = 0, month

  // Compare daily peaks only after collecting all sessions from that date.
  const days = new Map()
  for (const log of logs) {
    if (!days.has(log.date)) days.set(log.date, [])
    days.get(log.date).push(log)
  }
  for (const date of [...days.keys()].sort()) {
    function mark(key, score = 1) {
      const badge = byKey.get(key)
      badge.n = Math.max(badge.n, score)
      if (!badge.won && badge.n >= badge.goal) {
        badge.won = true
        badge.earnedOn = date
      }
    }
    const day = serial(date)
    const peaks = new Map()
    let wrote = false, finished = false, trained = false
    for (const log of days.get(date)) {
      const { moves, sets, reps, complete } = session(log, mark)
      if (!sets) continue
      trained = true
      mark('debut')
      mark('globe', moves.size)
      totals.fifty += sets
      totals.echo += reps
      if (moves.size >= 3) totals.crew += sets
      finished ||= complete
      const note = typeof log.note === 'string' && log.note.trim()
      if (note) {
        wrote = true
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
        mark('transfer', move.plans.size)
        mark('specialist', move.sets)
        if (slot) {
          const opposite = slot === 'am' ? 'pm' : 'am'
          mark('dawn', move[opposite] < day ? 2 : 1)
          move[slot] ??= day
        }
        for (const row of rows) {
          if (row.kg == null) continue
          const weight = hundredths(row.kg)
          const key = id + '/' + weight
          if (row.reps > (peaks.get(key)?.reps ?? 0)) {
            peaks.set(key, { date, id, kg: weight / 100, reps: row.reps })
          }
        }
      }
      if (fresh && returning) mark('reunion')
    }
    if (!trained) continue
    for (const [key, peak] of peaks) {
      const previous = best.get(key)
      if (previous >= peak.reps) continue
      if (previous != null) records.push({ ...peak, previous })
      best.set(key, peak.reps)
    }
    mark('level', records.length)
    mark('compass', history.size)
    if (wrote) totals.journal++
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
    else if (badge.repeatable && badge.n > old.n) names.push(badge.name + ' × ' + (badge.n - old.n))
  }
  return names
}
