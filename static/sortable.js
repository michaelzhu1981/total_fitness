const clamp = (value, min, max) => Math.max(min, Math.min(value, max))

export function sortableRows(list, scroller, move) {
  list.onpointerdown = (start) => {
    const handle = start.target.closest('.exercise-name')
    if (!handle || !start.isPrimary || start.button !== 0 || list.children.length < 2) return
    const rows = [...list.children]
    const row = handle.parentElement
    const from = rows.indexOf(row)
    const grab = start.clientY - row.getBoundingClientRect().top
    const height = row.offsetHeight
    const origin = row.offsetTop
    const shift = height + parseFloat(getComputedStyle(list).rowGap)
    const centers = rows.map((el) => el.offsetTop + el.offsetHeight / 2)
    const page = scroller === document.scrollingElement
    const bottomInset = parseFloat(getComputedStyle(scroller).scrollPaddingBottom) || 0
    let to = from, y = start.clientY, frame
    const events = new AbortController()
    const options = { signal: events.signal }
    list.setPointerCapture(start.pointerId)

    // Preview with transforms so input indices and records stay intact until release.
    function preview() {
      if (!row.isConnected) return finish(false)
      const bounds = page ? { top: 0, bottom: innerHeight - bottomInset } : scroller.getBoundingClientRect()
      const rect = list.getBoundingClientRect()
      const distance = y - clamp(y, bounds.top + 44, bounds.bottom - 44)
      if ((distance < 0 && rect.top < bounds.top) || (distance > 0 && rect.bottom > bounds.bottom)) {
        const before = scroller.scrollTop
        scroller.scrollTop += clamp(distance / 3, -12, 12)
        if (scroller.scrollTop !== before) frame = requestAnimationFrame(preview)
      }
      const top = clamp(y - grab - rect.top, 0, rect.height - height)
      row.style.transform = `translateY(${top - origin}px)`
      let target = from
      if (top < origin) {
        while (target > 0 && top < centers[target - 1]) target--
      } else {
        while (target < rows.length - 1 && top + height > centers[target + 1]) target++
      }
      if (target !== to) {
        to = target
        rows.forEach((el, i) => {
          if (i === from) return
          if (i >= to && i < from) el.style.transform = `translateY(${shift}px)`
          else if (i <= to && i > from) el.style.transform = `translateY(-${shift}px)`
          else el.style.transform = ''
        })
      }
    }
    function finish(commit) {
      events.abort()
      cancelAnimationFrame(frame)
      if (list.hasPointerCapture(start.pointerId)) list.releasePointerCapture(start.pointerId)
      row.classList.remove('dragging')
      for (const el of rows) el.style.transform = ''
      if (commit && to !== from && row.isConnected) move(from, to)
    }
    list.addEventListener('pointermove', (e) => {
      if (e.pointerId !== start.pointerId) return
      y = e.clientY
      if (!row.classList.contains('dragging') && Math.abs(y - start.clientY) < 4) return
      row.classList.add('dragging')
      cancelAnimationFrame(frame)
      preview()
    }, options)
    list.addEventListener('pointerup', (e) => {
      if (e.pointerId === start.pointerId) finish(true)
    }, options)
    list.addEventListener('lostpointercapture', (e) => {
      if (e.pointerId === start.pointerId) finish(false)
    }, options)
    window.addEventListener('blur', () => finish(false), options)
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        finish(false)
      }
    }, options)
  }
}
