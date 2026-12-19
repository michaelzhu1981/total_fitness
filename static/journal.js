// A retry must carry exactly the same version, even if the first reply was lost.
export async function putJournal(api, version, snapshot, photos) {
  const body = '{"state":' + snapshot + ',' + JSON.stringify({ version, ...photos }).slice(1)
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await api('/api/data', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body,
        signal: AbortSignal.timeout?.(15000),
      })
      if (response.status === 409) {
        const { current } = await response.json()
        if (!current || !Number.isSafeInteger(current.version) || current.version <= version || !current.state)
          throw Error('版本冲突，请先保留本页的修改')
        // An identical journal does not prove that a photo upload succeeded.
        if (!Object.keys(photos).length && JSON.stringify(current.state) === snapshot)
          return { version: current.version }
        return { current }
      }
      if (!attempt && [502, 503, 504].includes(response.status)) continue
      if (!response.ok) throw Error(response.status === 400 ? '训练数据格式不正确' : '无法保存，请稍后重试')
      const result = await response.json()
      if (result.version !== version + 1) throw Error('保存结果异常，请重试')
      return result
    } catch (error) {
      if (!(error instanceof TypeError || error instanceof SyntaxError || error.name === 'TimeoutError')) throw error
      if (attempt) throw Error('连接中断，修改仍在本页，请检查网络后重试')
    }
  }
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// Only match rows by position when the session and exercise layout are unchanged.
function layout({ index, items, ...session }) {
  return { ...session, items: items.map(({ rows, ...item }) => item) }
}

export function mergeTraining(base, local, remote) {
  if (!base?.active?.startTime || !local.active || !remote.active) return null
  const { active: original, ...before } = base
  const { active: mine, ...rest } = local
  if (!same(before, rest) || !same(layout(original), layout(mine)) ||
      !same(layout(original), layout(remote.active))) return null

  const merged = structuredClone(remote)
  merged.active.index = mine.index
  const conflicts = []
  mine.items.forEach((item, i) => item.rows.forEach((row, j) => {
    const previous = original.items[i].rows[j]
    const target = merged.active.items[i].rows[j]
    for (const key of ['kg', 'reps', 'done']) {
      if (row[key] === previous[key] || row[key] === target[key]) continue
      if (target[key] !== previous[key]) {
        conflicts.push({ id: item.id, set: j + 1, key, local: row[key], remote: target[key], target })
      } else target[key] = row[key]
    }
  }))
  return { merged, conflicts }
}
