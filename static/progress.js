// Work with local calendar dates, independent of DST or viewing time zone.
export const serial = date => Date.parse(date + 'T00:00:00Z') / 86400000
export const hundredths = kg => Math.round(kg * 100)

export const opponents = {
  last: { name: '昨日之影', label: '上次', days: 1, reward: '超越昨天', rule: '与上个有记录的训练日比较。' },
  month: { name: '月光分身', label: '30 天前', days: 30, reward: '跨月之跃', rule: '取 30 天前或更早的最近记录。' },
  year: { name: '时光宿敌', label: '一年前', days: 365, reward: '时光赢家', rule: '取 365 天前或更早的最近记录。' },
  best: { name: '巅峰幻影', label: '历史最佳', days: 1, reward: '巅峰突破', rule: '与此前的最佳纪录比较。' },
}

export function collectPeak(peaks, date, id, row) {
  if (!row.done || row.kg == null) return
  const weight = hundredths(row.kg)
  const key = id + '/' + weight
  if (row.reps > (peaks.get(key)?.reps ?? 0)) {
    peaks.set(key, { date, id, kg: weight / 100, reps: row.reps })
  }
}

// A live preview includes earlier sessions today, but never uses today as its own opponent.
export function matchups(logs, mode, active) {
  const days = new Map()
  const exercise = active?.items[active.index].id
  for (const log of active ? [...logs, active] : logs) {
    if (active && log.date > active.date) continue
    if (!days.has(log.date)) days.set(log.date, new Map())
    const peaks = days.get(log.date)
    for (const item of log.items) {
      if (active && item.id !== exercise) continue
      for (const row of item.rows) collectPeak(peaks, log.date, item.id, row)
    }
  }
  if (active) {
    const today = days.get(active.date)
    for (const { kg } of active.items[active.index].rows) {
      if (kg == null) continue
      const key = exercise + '/' + hundredths(kg)
      if (!today.has(key)) today.set(key, { date: active.date, id: exercise, kg, reps: null })
    }
  }
  // Advance the reference day once across the entire journal, even for sparse histories.
  const dates = [...days.keys()].sort()
  const rivals = new Map()
  const results = []
  let cursor = 0
  for (const date of active ? [active.date] : dates) {
    const cutoff = serial(date) - opponents[mode].days
    while (cursor < dates.length && serial(dates[cursor]) <= cutoff) {
      for (const [key, peak] of days.get(dates[cursor++])) {
        if (mode !== 'best' || !rivals.has(key) || peak.reps >= rivals.get(key).reps) rivals.set(key, peak)
      }
    }
    for (const [key, peak] of days.get(date)) {
      const rival = rivals.get(key)
      if (!rival) continue
      results.push({
        ...peak,
        previous: rival.reps,
        from: rival.date,
        delta: peak.reps == null ? null : peak.reps - rival.reps,
      })
    }
  }
  if (!active) return results.reverse()
  const weights = new Set(active.items[active.index].rows.map(r => hundredths(r.kg)))
  return results.filter(r => weights.has(hundredths(r.kg)))
}

const worlds = [
  ['mars', '火星', '胸部', '#ff784b', -16],
  ['neptune', '海王星', '背部', '#4d9dff', 12],
  ['jupiter', '木星', '腿部', '#ffb464', -6],
  ['venus', '金星', '肩部', '#ffe682', 17],
  ['uranus', '天王星', '手臂', '#b38aff', -21],
  ['moon', '月球', '核心', '#bfd9f9', 4],
]
export const stages = ['荒芜', '海洋', '绿洲', '城市', '星际文明']
export const milestones = [0, 50, 300, 800, 1600]

export function galaxy(logs, catalog) {
  const planets = worlds.map(([key, name, part, color, tilt]) => ({ key, name, part, color, tilt, sets: 0, moves: new Map() }))
  const byPart = new Map(planets.map(p => [p.part, p]))
  byPart.set('小腿', byPart.get('腿部'))
  byPart.set('腹部', byPart.get('核心'))
  for (const { items } of logs) {
    for (const { id, rows } of items) {
      const planet = byPart.get(catalog[id]?.part)
      if (!planet) continue
      const count = rows.filter(r => r.done).length
      if (!count) continue
      planet.sets += count
      planet.moves.set(id, (planet.moves.get(id) || 0) + count)
    }
  }
  for (const p of planets) {
    p.stage = milestones.findLastIndex(goal => p.sets >= goal)
    p.next = milestones[p.stage + 1]
    p.moves = [...p.moves].sort((a, b) => b[1] - a[1])
  }
  return planets
}
