import { evaluate } from './trophies.js'
export const pad = (n) => String(n).padStart(2, '0')
export const iso = (d) => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-')
export const today = () => iso(new Date())
export const date = (s) => new Date(s + 'T12:00:00')
export const weekday = (s) => (date(s).getDay() + 6) % 7
export function add(s, n) {
  const d = date(s)
  d.setDate(d.getDate() + n)
  return iso(d)
}
export const week = (s) => Array.from({ length: 7 }, (_, i) => add(s, i - weekday(s)))
export const md = (s) => date(s).getMonth() + 1 + '月' + date(s).getDate() + '日'
export const days = [...'一二三四五六日']
export const sum = (a, f) => a.reduce((t, x) => t + f(x), 0)
export const sets = (p) => sum(p.items, (i) => i.sets)
export const maxSets = 20
export function adjustSets(item, delta) {
  const { rows } = item
  if (delta === 1 && rows.length < maxSets) {
    const { kg, reps } = rows.at(-1)
    rows.push({ kg, reps, done: false })
  } else if (delta === -1 && rows.length > 1) {
    rows.pop()
  } else {
    return false
  }
  item.sets = rows.length
  return true
}
export const completed = (p) => p.items.flatMap((i) => i.rows.filter((r) => r.done))
export const volume = (p) => sum(completed(p), (r) => (r.kg ?? 0) * r.reps)
export function maxWeight(logs, exerciseId) {
  let best = null
  for (const log of logs) {
    for (const item of log.items) {
      if (item.id !== exerciseId) continue
      for (const { done, kg } of item.rows) {
        if (done && kg != null && (best === null || kg > best)) best = kg
      }
    }
  }
  return best
}
export function initial() {
  return { name: '训练者', active: null, dates: {}, logs: [], plans: [] }
}

const template = (name, minutes, items) => ({
  name,
  minutes,
  items: items.map(([id, sets = 3, reps = 12]) => ({ id, sets, reps })),
})
export const planTemplates = [
  template('上肢力量训练', 50, [[73, 4, 10], [355, 4, 10], [567, 3, 10], [1117], [348], [91]]),
  template('下肢力量训练', 45, [[615, 4, 8], [507, 3, 10], [371], [365], [622, 3, 15]]),
  template('全身综合训练', 55, [[1706], [75, 4, 10], [81], [294], [222], [1900]]),
]

export function newPlan(source, start = today()) {
  const contents = source ? structuredClone(source) : { name: '', minutes: 40, items: [] }
  return { ...contents, id: Date.now(), start, days: [] }
}
export function scheduled(state, s) {
  if (Object.hasOwn(state.dates, s)) return state.plans.filter((p) => state.dates[s] === p.id)
  return state.plans.filter((p) => s >= p.start && (!p.end || s <= p.end) && p.days.includes(weekday(s)))
}
export { evaluate as awards }
function trainingItem(item) {
  return {
    ...item,
    rows: Array.from({ length: item.sets }, () => ({ reps: item.reps, kg: 0, done: false })),
  }
}
export function begin(plan, now = new Date()) {
  return {
    ...structuredClone(plan),
    date: iso(now),
    startTime: [now.getHours(), now.getMinutes(), now.getSeconds()].map(pad).join(':'),
    index: 0,
    since: now.getTime(),
    elapsed: 0,
    items: plan.items.map(trainingItem),
  }
}

function updatePosition(session, current) {
  // Even identical exercises can swap places. Prevent merging their rows by position across tabs.
  session.orderVersion = (session.orderVersion ?? 0) + 1
  const index = session.items.indexOf(current)
  session.index = index < 0 ? Math.min(session.index, session.items.length - 1) : index
}
export function addExercise(session, item) {
  const current = session.items[session.index]
  session.items.push(trainingItem(item))
  updatePosition(session, current)
}
export function removeExercise(session, index) {
  const { items } = session
  if (items.length <= 1 || !items[index]) return false
  const current = items[session.index]
  items.splice(index, 1)
  updatePosition(session, current)
  return true
}
export function reorderExercise(session, from, to) {
  const { items } = session
  if (from === to || !items[from] || !items[to]) return false
  const current = items[session.index]
  items.splice(to, 0, ...items.splice(from, 1))
  updatePosition(session, current)
  return true
}
export const elapsed = (a) => a.elapsed + (a.since ? Math.max(0, Date.now() - a.since) : 0)
export const clock = (ms) => pad(Math.floor(ms / 60000)) + ':' + pad(Math.floor(ms / 1000) % 60)
