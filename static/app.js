import { esc, button } from './html.js'
import { galaxy, matchups } from './progress.js'
import { sky, worldDetail, challenge, liveChallenge, duelHistory, evolution, inscription, medal, earnedShelf } from './trophy-view.js'
import { collections } from './trophy-data.js'
import { unlocked } from './trophies.js'
import { api, startSession, logout } from './auth.js'
import { mergeTraining, putJournal } from './journal.js'
import { applyTheme, themePicker, setupThemePicker } from './themes.js'
import { avatar, avatarEditor, setupPhotos } from './avatar.js'
import { icon as I } from './icons.js'
import { sortableRows } from './sortable.js'
import {
  pad,
  iso,
  today,
  date,
  add,
  week,
  weekday,
  md,
  days,
  sum,
  sets,
  adjustSets,
  maxSets,
  completed,
  volume,
  maxWeight,
  initial,
  planTemplates,
  newPlan,
  scheduled,
  awards,
  begin,
  addExercise,
  removeExercise,
  reorderExercise,
  elapsed,
  clock,
} from './model.js'
const $ = (s) => document.querySelector(s)
const main = $('main'),
  dialog = $('dialog')
const icon = (action, name, label, cls = 'round', size = 18) => button(action, I(name, size), cls, label)
const pages = {
  home: ['dumbbell', '训练计划', 'Training Plans'],
  calendar: ['cal', '日历', 'Calendar'],
  library: ['book', '动作库', 'Exercises'],
  trophies: ['cup', '奖杯', 'Trophies'],
}
let state,
  username,
  avatarVersion,
  coverVersion,
  pendingPhotos = {},
  version,
  confirmed,
  uncertain,
  conflict,
  all,
  catalog,
  selected,
  page,
  day = today(),
  draft,
  filter = '',
  keyword = '',
  noticeTimer,
  queue = Promise.resolve(),
  pendingSave,
  unsaved = false
const plan = () => state.plans.find((p) => p.id === selected) || state.plans[0]
const duration = (log) => log.minutes == null ? '时长未记录' : log.minutes + ' 分钟'
const totalTime = (entries) => {
  const missing = entries.filter(l => l.minutes == null).length
  return sum(entries, l => l.minutes ?? 0) + ' 分钟' + (missing ? '（另有 ' + missing + ' 次时长未记录）' : '')
}
const logs = (s) => state.logs.filter((l) => l.date === s)
const subtitle = (text) => text ? `<small>${esc(text)}</small>` : ''
const title = (name, en) => `<span class="title"><b>${esc(name)}</b>${subtitle(en)}</span>`
const heading = (name, en, action = '') =>
  `<div class="between pageheading"><div><h1>${esc(name)}</h1>${subtitle(en)}</div>${action}</div>`
function notify(text) {
  if (dialog.open) {
    let warning = dialog.querySelector('.formerror')
    if (!warning) {
      warning = document.createElement('p')
      warning.className = 'formerror'
      warning.role = 'alert'
      $('.dialog-content').append(warning)
    }
    warning.textContent = text
    warning.scrollIntoView({ block: 'nearest' })
    return
  }
  clearTimeout(noticeTimer)
  $('#notice').textContent = text
  noticeTimer = setTimeout(() => ($('#notice').textContent = ''), 3000)
}
function save(message) {
  unsaved = true
  if (pendingSave) {
    if (message) pendingSave.message = message
    return queue
  }
  const job = pendingSave = { message }
  // Read the latest inputs when the queued write starts. Never replay an old
  // queued snapshot on top of a newer version obtained during reconciliation.
  queue = queue.then(async () => {
    pendingSave = null
    if (conflict) return
    if (unsaved) await flushJournal()
    if (job.message && !unsaved) notify(job.message)
  }).catch((error) => {
    notify(error.message || '保存失败')
    $('.error').hidden = false
  })
  return queue
}

async function flushJournal() {
  for (let attempt = 0; attempt < 2; attempt++) {
    const snapshot = JSON.stringify(state)
    const photos = { ...pendingPhotos }
    let result
    try {
      result = await putJournal(api, version, snapshot, photos)
    } catch (error) {
      uncertain = Object.keys(photos).length ? null : snapshot
      throw error
    }
    const { current } = result
    if (current) {
      const known = JSON.stringify(current.state)
      const match = known === confirmed || (current.version === version + 1 && known === uncertain)
      const merge = match ? null : mergeTraining(JSON.parse(confirmed), state, current.state)
      if (Object.keys(pendingPhotos).length || (!match && (!merge || merge.conflicts.length))) {
        conflict = current
        $('.error').textContent = '有修改未保存，点击核对版本'
        $('.error').hidden = false
        notify('已保留本页修改，请核对版本')
        return
      }
      adoptVersion(current, merge?.merged ?? state)
      continue
    }
    version = result.version
    confirmed = snapshot
    uncertain = null
    for (const [key, value] of Object.entries(photos)) {
      if (pendingPhotos[key] === value) delete pendingPhotos[key]
    }
    if ('avatar' in photos) {
      avatarVersion = photos.avatar ? version : null
      $('.user .avatar').outerHTML = avatar(avatarVersion)
    }
    if ('cover' in photos) {
      coverVersion = photos.cover ? version : null
      if (!$('#profile')) applyTheme(state, coverVersion)
    }
    unsaved = snapshot !== JSON.stringify(state) || Boolean(Object.keys(pendingPhotos).length)
    if (!unsaved) $('.error').hidden = true
    return
  }
  throw Error('记录仍在变化，请稍后重试')
}

function adoptVersion(current, next) {
  version = current.version
  confirmed = JSON.stringify(current.state)
  uncertain = null
  avatarVersion = current.hasAvatar ? version : null
  coverVersion = current.hasCover ? version : null
  if (next === state) return
  const focused = document.activeElement.closest('#set-rows [data-field]')
  const row = focused?.closest('[data-idx]').dataset.idx
  state = next
  if (!$('#profile')) applyTheme(state, coverVersion)
  render()
  if (focused) $(`#set-rows [data-idx="${row}"] [data-field="${focused.dataset.field}"]`)?.focus({ preventScroll: true })
}

function reviewConflict() {
  const merge = !Object.keys(pendingPhotos).length && mergeTraining(JSON.parse(confirmed), state, conflict.state)
  if (!merge) {
    modal(`<h2>记录版本不同</h2><p>训练、计划或个人设置已有变化，无法安全合并。请先下载本页副本，核对后再载入服务器记录。载入会放弃本页未保存的修改。</p>
      ${button('downloadDraft', '下载本页副本', 'primary full')}
      ${button('loadRemote', '放弃本页修改，载入服务器记录', 'danger full')}`)
    return
  }
  const labels = { kg: '重量 (kg)', reps: '次数', done: '完成状态' }
  const display = value => typeof value === 'boolean' ? (value ? '已完成' : '未完成') : value
  modal(`<h2>核对训练记录</h2><p>请选择冲突项的记录。其他组的修改会自动合并。</p>
    <form id="resolve">${merge.conflicts.map(({ id, set, key, local, remote }, i) =>
      `<label>${esc(catalog[id].name)} · 第 ${set} 组 · ${labels[key]}
        <select name="${i}"><option value="local">本页 · ${display(local)}</option><option value="remote">服务器 · ${display(remote)}</option></select>
      </label>`).join('')}<button class="primary full">合并并保存</button></form>`)
  $('#resolve').onsubmit = event => {
    event.preventDefault()
    const choices = new FormData(event.target)
    merge.conflicts.forEach(({ key, local, target }, i) => {
      if (choices.get(String(i)) === 'local') target[key] = local
    })
    close()
    const current = conflict
    conflict = null
    adoptVersion(current, merge.merged)
    save('已合并并保存')
  }
}
window.addEventListener('beforeunload', (e) => {
  if (unsaved) {
    e.preventDefault()
    e.returnValue = true
  }
})
async function init() {
  try {
    const data = await startSession(main)
    if (!data) return
    $('header').hidden = false
    username = data.username
    version = data.version
    confirmed = JSON.stringify(data.state)
    avatarVersion = data.hasAvatar ? version : null
    coverVersion = data.hasCover ? version : null
    all = data.exercises
    catalog = Object.fromEntries(all.map((i) => [i.id, i]))
    state = data.state || initial()
    if (!data.state) state.name = username
    applyTheme(state, coverVersion)
    selected = state.active?.id || scheduled(state, today())[0]?.id || plan()?.id
    render()
    if (!data.state) save()
  } catch (e) {
    console.error(e)
    main.innerHTML = '<div class="empty">连接失败，请刷新重试</div>'
  }
}
function modal(body, wide = false) {
  dialog.className = wide ? 'wide' : ''
  dialog.innerHTML = `<div class="dialog-head">${icon('close', 'x', '关闭', 'round close', 19)}</div>
    <div class="dialog-content">${body}</div>`
  const content = $('.dialog-content')
  // Keep the heading and close button in view while the rest of the dialog scrolls.
  const heading = content.firstElementChild
  if (heading?.matches('h2, .title')) $('.dialog-head').append(heading)
  if (!dialog.open) dialog.showModal()
  content.scrollTop = 0
}
function close() {
  const profile = $('#profile')
  if (profile) {
    applyTheme(state, coverVersion)
    profile.disposePhotos()
  }
  dialog.close()
  dialog.innerHTML = ''
}
dialog.addEventListener('cancel', (e) => {
  e.preventDefault()
  close()
})
dialog.addEventListener('click', (e) => {
  const r = dialog.getBoundingClientRect()
  if (
    e.target === dialog &&
    (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
  )
    close()
})
function go(to) {
  close()
  if (location.hash !== '#' + to) location.hash = to
  else render()
}
window.addEventListener('hashchange', () => {
  if (!state) return
  close()
  render()
  scrollTo(0, 0)
})
function render() {
  page = location.hash.slice(1)
  if (!Object.hasOwn(pages, page) && !(page === 'training' && state.active)) page = 'home'
  document.title = (pages[page]?.[1] || '训练中') + ' · Total Fitness'
  const nav = Object.entries(pages)
    .map(
      ([key, [ic, name, en]]) =>
        `<a href="#${key}" title="${en}" class="${page === key || (page === 'training' && key === 'home') ? 'active' : ''}">${I(ic)}${name}</a>`,
    )
    .join('')
  const pending = scheduled(state, today()).filter((p) => !logs(today()).some((l) => l.id === p.id))
  $('.top').innerHTML =
    `<a href="#home" class="brand"><span class="brand-mark"></span>Total Fitness</a><nav>${nav}</nav>
    <div class="tools">${icon('alerts', 'bell', '训练提醒', 'bell ' + (pending.length ? 'dot' : ''), 22)}
    ${button('profile', avatar(avatarVersion) + I('down', 15), 'user', '个人设置')}</div>`
  main.innerHTML =
    `<button class="error" data-do="retry" ${$('.error')?.hidden !== false ? 'hidden' : ''}>${conflict ? '有修改未保存，点击核对版本' : '部分更改未保存，点击重试'}</button>` +
    (state.active && page !== 'training'
      ? button('resume', I('clock', 17) + ' 继续训练 · ' + esc(state.active.name) + I('right', 15), 'resume')
      : '') +
    { home, calendar, library, trophies, training }[page]()
  if (page === 'library') showGrid()
  if (page === 'training') sortableRows($('#training-rows'), document.scrollingElement, moveTrainingExercise)
  tick()
}
function home() {
  const p = plan()
  if (!p) {
    return `<section class="hero first-plan">
      <div class="label"><span>${I('dumbbell', 18)} 训练计划</span></div>
      <h1>创建你的训练计划</h1>
      <p>从模板开始，或自行搭配动作。</p>
      <div class="heroactions">${button('newPlan', I('plus') + '新建计划', 'primary start')}
        ${button('go:library', I('book', 18) + '浏览动作库', 'ghost', '浏览动作库')}</div>
    </section><div class="layout plan-overview">${weekCard()}${prizes()}</div>`
  }
  const idx = state.plans.indexOf(p)
  const isToday = scheduled(state, today()).includes(p)
  const already = logs(today()).some((l) => l.id === p.id)
  const status = already ? '今日已完成' : isToday ? '今日训练' : '训练计划'
  const sub =
    already || isToday
      ? md(today()) + ' 星期' + days[weekday(today())]
      : p.days.length
        ? '每周' + p.days.map((i) => days[i]).join('、')
        : '自由安排'
  const items = p.items
    .map((item, j) => {
      const x = catalog[item.id]
      return button(
        'video:' + x.id,
        `<i class="index">${pad(j + 1)}</i>${preview(x, true)}${title(x.name, x.en)}
      <span class="tag">${esc(x.part)}</span><span class="target"><strong>${item.sets}</strong> 组 <em>×</em> <strong>${item.reps}</strong> 次</span>
      <span class="watch">${x.hasVideo ? I('play', 14) : I('book', 16)}</span>`,
        'move',
        x.hasVideo ? '观看' + x.name + '示范' : '查看' + x.name + '动作说明',
      )
    })
    .join('')
  return `<section class="hero"><div class="label"><span>${I('fire', 16)} ${status}</span><i></i>${sub}</div>
    <h1>${esc(p.name)}</h1>
    <div class="meta"><span>${I('dumbbell', 19)}${p.items.length} 个动作</span><i></i><span>${I('book', 18)}${sets(p)} 组</span><i></i><span>${I('clock', 18)}约 ${p.minutes} 分钟</span></div>
    <div class="heroactions">${button('start', I('play', 17) + (state.active?.id === p.id ? '继续训练' : already ? '再次训练' : '开始训练'), 'primary start')}
    ${button('plans', I('list', 18) + '全部计划', 'ghost', '全部计划')}
    ${state.plans.length > 1 ? `<div class="carousel"><span><b>${pad(idx + 1)}</b> / ${pad(state.plans.length)}</span>${icon('cycle:-1', 'left', '上一个计划')}${icon('cycle:1', 'right', '下一个计划')}</div>` : ''}</div>
  </section>
  <div class="layout"><section class="card moves">
    <div class="between"><h2>训练动作 <small>${p.items.length}</small></h2>${button('edit:' + p.id, I('edit', 16) + '编辑计划', 'minor')}</div>
    ${items}
  </section><aside>${weekCard()}${prizes()}</aside></div>`
}
function weekCard() {
  const w = week(today()),
    start = date(w[0]),
    end = date(w[6])
  const done = state.logs.filter((l) => w.includes(l.date))
  const goal = sum(w, (d) => scheduled(state, d).length)
  const stat = (val, label, unit = '') => `<div><strong>${val}</strong>${unit}<small>${label}</small></div>`
  return `<section class="card week"><div class="between"><h2>本周训练</h2>${button('go:calendar', md(w[0]) + ' – ' + (start.getMonth() === end.getMonth() ? end.getDate() + '日' : md(w[6])) + I('right', 14), 'link')}</div>
    <div class="strip">${w.map((d, i) => button('day:' + d, `<small>${days[i]}</small><b>${date(d).getDate()}</b><i></i>`, (d === today() ? 'now ' : '') + (logs(d).length ? 'done' : scheduled(state, d).length ? 'planned' : ''), md(d))).join('')}</div>
    <div class="stats">${stat(done.length, '训练次数', goal ? ' / ' + goal : ' 次')}${stat(
      sum(done, (l) => l.minutes ?? 0),
      done.some(l => l.minutes == null) ? '已记录时长' : '总时长',
      ' 分钟',
    )}${stat(
      sum(done, (l) => completed(l).length),
      '完成组数',
      ' 组',
    )}</div></section>`
}
const formatStat = (n) => n.toLocaleString('zh-CN', { maximumFractionDigits: 2 })
let opponent = 'last',
  prizeFilter = 'all',
  revealPrizes = false

function progressBar(x) {
  const goal = x.track?.[x.tier]?.goal ?? x.goal
  return `<progress aria-label="${x.name}${x.tier ? '进化' : '解锁'}进度" value="${Math.min(x.n, goal)}" max="${goal}"></progress>`
}
function prizeCount(x) {
  if (x.tier) {
    const next = x.track[x.tier]
    return formatStat(x.n) + (next ? ' / ' + formatStat(next.goal) : '') + ' ' + x.unit + (next ? '' : ' · 满阶')
  }
  if (x.won) return '已解锁'
  if (x.goal === 1) return '待解锁'
  return formatStat(x.n) + ' / ' + formatStat(x.goal) + ' ' + x.unit
}

function prizes() {
  const a = awards(state.logs)
  const earned = a.filter((x) => x.won).sort((x, y) => y.earnedOn.localeCompare(x.earnedOn))
  const next = a.filter(x => !x.won && !x.hidden).sort((x, y) => y.n / y.goal - x.n / x.goal)
  const preview = earned.slice(0, 2).concat(next, earned.slice(2)).slice(0, 3)
  return `<section class="card awards"><div class="between"><h2>我的奖杯</h2>${button('go:trophies', '查看全部' + I('right', 14), 'link')}</div>
    <div class="badges">${preview.map((x) => button('award:' + x.key, medal(x) + `<b>${x.name}</b><small>${prizeCount(x)}</small>`)).join('')}</div>
    ${earnedShelf(earned, a.length)}</section>`
}
function trophyCard(x) {
  const next = x.track?.[x.tier]
  const goal = !x.tier ? x.text : next
    ? '距' + next.rank + '还差 ' + formatStat(next.goal - x.n) + ' ' + x.unit
    : '已达最高阶'
  return button(
    'award:' + x.key,
    `
    <div class="between badge-top"><span>${collections[x.type]}</span>
      ${x.won ? '<span class="success">' + I('check', 14) + ' ' + (x.rank || '已解锁') + '</span>' : x.hidden ? '<span>' + I('lock', 13) + ' 隐藏</span>' : I('lock', 14)}
    </div>
    ${medal(x)}${title(x.name, x.en)}<p>${goal}</p>
    ${progressBar(x)}
    <small>${x.won && !x.track ? x.earnedOn : prizeCount(x)}</small>`,
    'card award prize' + (x.won ? ' won' : ''),
  )
}
function trophies() {
  const a = awards(state.logs)
  const earned = a.filter((x) => x.won).length
  const choices = [
    ['all', '全部'],
    ['won', '已解锁'],
    ['locked', '未解锁'],
    ['growth', '可进化'],
    ...Object.entries(collections),
  ]
  const picked = a.filter(
    (x) =>
      prizeFilter === 'all' ||
      prizeFilter === x.type ||
      (prizeFilter === 'growth' && x.track) ||
      (prizeFilter === 'won' && x.won) ||
      (prizeFilter === 'locked' && !x.won),
  )
  const visible = picked.filter((x) => revealPrizes || x.won || !x.hidden)
  const concealed = picked.length - visible.length
  const counter = `<div class="prize-score">${I('cup', 21)}<b>${earned} / ${a.length}</b> 已解锁</div>`
  return (
    heading('我的奖杯', 'Trophies', counter) +
    `<div class="trophy-overview">${sky(galaxy(state.logs, catalog))}${challenge(opponent, matchups(state.logs, opponent), catalog)}</div>` +
    `<div class="filters prize-filters">${choices.map(([id, text]) => button('prizeFilter:' + id, text, id === prizeFilter ? 'chosen' : '')).join('')}</div>
    <div class="between trophy-summary"><small>共 ${picked.length} 枚${concealed ? '，其中 ' + concealed + ' 枚隐藏' : ''}</small>
      ${visible.length && picked.some(x => x.hidden && !x.won) ? button('reveal', I(revealPrizes ? 'x' : 'lock', 14) + (revealPrizes ? '收起隐藏奖杯' : '显示隐藏奖杯'), 'link') : ''}</div>
    <div class="grid prize-grid">${visible.map(trophyCard).join('')}</div>
    ${visible.length ? '' : `<div class="card empty">${concealed ? '这里藏着 5 枚彩蛋。留意次数的排列、日历和训练笔记，达成后就会自动揭晓。' : '暂无符合条件的奖杯'}<div>${concealed ? button('reveal', '显示隐藏奖杯', 'outline') : button('go:home', '查看训练计划', 'outline')}</div></div>`}
    <small class="prize-credit">仅统计已保存训练中勾选的组。删除记录后，奖杯进度会重新计算。</small>`
  )
}

function prizeDetail(x) {
  const stamps = x.weekdays
    ? `<div class="week-stamps">${days.map((label, day) =>
        `<span class="${x.weekdays.includes(day) ? 'lit' : ''}" aria-label="周${label}${x.weekdays.includes(day) ? '已点亮' : '未点亮'}">${label}</span>`,
      ).join('')}</div>`
    : ''
  const earned = x.won ? `<small>${x.repeatable ? '首次达成' : '解锁日期'}　${x.earnedOn}</small>` : ''
  const details = x.records?.length
    ? `<div class="pr-list"><h3>突破记录 · ${x.records.length} 次</h3>${[...x.records]
        .reverse()
        .map(
          (r) => `
    <div class="between summary"><div><b>${esc(catalog[r.id]?.name || '动作 #' + r.id)}</b>
    <small>${r.date} · ${r.kg} kg</small></div>
    <div><b>${r.previous} → ${r.reps} 次</b><small>多做了 ${r.reps - r.previous} 次</small></div></div>`,
        )
        .join('')}</div>`
    : ''
  modal(`<h2>奖杯详情</h2><div class="award prize-detail">${medal(x)}${title(x.name, x.en)}<p>${x.text}</p>
    ${progressBar(x)}
    <b>${prizeCount(x)}</b>${earned}
    ${stamps}<p class="prize-hint">${x.won && x.key === 'wave' ? '🐳 来自深海的回信　今天的浪花我收到了，下次训练见！' : x.hint}</p>
    <small>${collections[x.type]}${x.hidden ? ' · 隐藏奖杯' : ''}${x.repeatable ? ' · 可重复' : ''}</small></div>${evolution(x)}${inscription(x, catalog)}${details}`)
}

const muscles = [
  '',
  '肱二头肌',
  '三角肌前束',
  '前锯肌',
  '胸大肌',
  '肱三头肌',
  '腹直肌',
  '腓肠肌',
  '臀大肌',
  '斜方肌',
  '股四头肌',
  '股二头肌',
  '背阔肌',
  '肱肌',
  '腹外斜肌',
  '比目鱼肌',
  '竖脊肌',
]
const front = new Set([1, 2, 3, 4, 6, 10, 13, 14])
const opts = { gear: '', muscle: '', media: '', scope: '' }
let limit = 24
const muscleNames = (ids) =>
  ids
    .map((id) => muscles[id])
    .filter(Boolean)
    .join('、')
const external = (url, label) =>
  `<a target="_blank" rel="noopener noreferrer" href="${esc(url)}">${esc(label)}</a>`
function anatomy(x) {
  const body = (side) => {
    const layers = (ids, type) =>
      ids
        .filter((id) => muscles[id] && front.has(id) === (side === 'front'))
        .map((id) => `<img alt="" src="/muscles/${type}/muscle-${id}.svg">`)
        .join('')
    return `<div class="body-map"><img alt="${side === 'front' ? '正面' : '背面'}" src="/muscles/muscular_system_${side}.svg">${layers(x.secondary, 'secondary')}${layers(x.muscles, 'main')}</div>`
  }
  return `<div class="anatomy">${body('front')}${body('back')}</div>`
}
const clipUrl = (x) => (x.custom ? '/api/video/' : '/media/') + x.id + '.mp4?v=' + (x.custom || x.sha256?.slice(0, 12))
const picture = (i) => '/illustrations/' + encodeURIComponent(i.file)
function preview(x, small = false) {
  const cls = small ? 'thumb' : ''
  if (x.custom)
    return `<video class="personal-preview ${cls}" muted playsinline preload="metadata" src="${clipUrl(x)}#t=0.1"></video>`
  if (x.hasVideo) return `<img loading="lazy" class="${cls}" src="/media/${x.id}.jpg" alt="">`
  if (x.images.length)
    return `<img loading="lazy" class="diagram ${cls}" src="${picture(x.images[0])}" alt="">`
  if (small) return `<span class="thumb no-thumb">${I('book')}</span>`
  if (x.muscles.length || x.secondary.length) return anatomy(x)
  return `<div class="text-preview">${I('book', 30)}<b>${esc(x.part)}训练</b><small>${esc(x.gear)}</small></div>`
}
function selectBox(id, name, choices) {
  return `<select aria-label="${name}" id="by-${id}" data-filter="${id}"><option value="">${name}</option>${choices.map(([k, text]) => `<option value="${esc(k)}" ${opts[id] === String(k) ? 'selected' : ''}>${esc(text)}</option>`).join('')}</select>`
}
function matches(x, q) {
  return [
    x.name,
    x.en,
    ...x.aliases,
    x.part,
    x.gear,
    ...x.equipment,
    muscleNames(x.muscles),
    muscleNames(x.secondary),
    x.id,
  ]
    .join(' ')
    .toLowerCase()
    .includes(q.trim().toLowerCase())
}
function library() {
  const parts = ['胸部', '背部', '肩部', '手臂', '腿部', '臀部', '小腿', '腹部', '有氧', '其他'].filter((p) =>
    all.some((x) => x.part === p),
  )
  const gear = [...new Set(all.flatMap((x) => [x.gear, ...x.equipment]))].sort((a, b) =>
    a.localeCompare(b, 'zh-CN'),
  )
  return (
    heading(
      '动作库',
      'Exercise Library',
      `<div class="lib-tools"><label class="search">${I('search', 18)}<input id="search" type="search" value="${esc(keyword)}" aria-label="搜索动作" placeholder="搜索动作、英文名或器械"></label>${button('syncInfo', '同步动作', 'outline')}</div>`,
    ) +
    `<div class="filters">${['', ...parts].map((p) => button('part:' + p, p || '全部 ' + all.length, filter === p ? 'chosen' : '')).join('')}</div>
    <div class="refine">
      ${selectBox(
        'gear',
        '全部器械',
        gear.map((g) => [g, g]),
      )}
      ${selectBox(
        'muscle',
        '全部肌肉',
        muscles.slice(1).map((m, i) => [i + 1, m]),
      )}
      ${selectBox('media', '全部资料', [
        ['video', '有视频'],
        ['personal', '我的视频'],
        ['missing', '暂无视频'],
        ['image', '有图解'],
      ])}
      ${selectBox('scope', '所有来源', [
        ['local', '本地目录'],
        ['official', '在线目录'],
        ['new', '仅在线收录'],
      ])}
      <div class="between filter-summary">${button('clearFilters', '重置', 'link')}<small id="match-count" aria-live="polite"></small></div>
    </div><div class="grid" id="grid"></div><div id="more"></div>`
  )
}
function showGrid() {
  const choices = all.filter(
    (x) =>
      (!filter || x.part === filter) &&
      matches(x, keyword) &&
      (!opts.gear || x.equipment.includes(opts.gear) || x.gear === opts.gear) &&
      (!opts.muscle || [...x.muscles, ...x.secondary].includes(Number(opts.muscle))) &&
      (!opts.media ||
        { video: x.hasVideo, personal: x.custom, missing: !x.hasVideo, image: x.images.length }[
          opts.media
        ]) &&
      (!opts.scope ||
        { local: x.localId, official: x.officialId, new: !x.localId && x.officialId }[opts.scope]),
  )
  const rank = (x) => (x.custom ? 0 : x.hasVideo ? 1 : x.images.length ? 2 : x.muscles.length ? 3 : 4)
  choices.sort((x, y) => rank(x) - rank(y) || x.id - y.id)
  $('#match-count').textContent =
    choices.length + ' 个动作 · ' + choices.filter((x) => x.hasVideo).length + ' 项带视频'
  $('#grid').innerHTML =
    choices
      .slice(0, limit)
      .map((x) => {
        const label = x.custom
          ? '我的视频'
          : x.hasVideo
            ? I('play', 14) + ' ' + clock(x.seconds * 1000)
            : x.images.length
              ? '动作图解'
              : x.muscles.length
                ? '肌肉图'
                : '动作说明'
        return button(
          'video:' + x.id,
          `<div class="preview ${x.hasVideo ? '' : 'light'}">${preview(x)}<span>${label}</span></div>
      <div class="between">${title(x.name, x.en)}<span class="tag">${esc(x.gear === '未标注' ? x.part : x.gear)}</span></div>`,
          'card exercise',
        )
      })
      .join('') || '<p class="empty">没有匹配的动作，可重置筛选后重试。</p>'
  $('#more').innerHTML =
    choices.length > limit
      ? button('more', '加载更多 · 还有 ' + (choices.length - limit) + ' 个动作', 'outline')
      : ''
}
function player(x) {
  const hasMap = x.muscles.length || x.secondary.length
  const clip = !x.hasVideo
    ? ''
    : `<video src="${clipUrl(x)}${x.id === 73 && !x.custom ? '#t=3.5' : ''}" controls playsinline autoplay muted loop ${x.custom ? '' : 'poster="/media/' + x.id + '.jpg"'}></video>
    <div class="speeds">播放速度 ${[0.5, 0.75, 1].map((n) => button('rate:' + n, n + '×', n === 1 ? 'chosen' : '')).join('')}</div>
    ${x.custom ? '<small class="credit">个人上传 · 仅保存在本机</small>' : ''}`
  const pics = x.images.length
    ? `<div class="pictures">${x.images.map((i) => `<figure><img src="${picture(i)}" alt="${esc(x.name)}动作图解"></figure>`).join('')}</div>`
    : ''
  const manage = `<div class="video-tools">${x.hasVideo ? '' : '<small>暂无本地视频</small>'}
      ${button('upload:' + x.id, I('plus', 15) + (x.hasVideo ? '替换视频' : '上传视频'), 'minor')}
      ${x.custom ? button('removeVideo:' + x.id, x.source ? '恢复默认视频' : '移除视频', 'danger') : ''}
      ${!x.hasVideo ? external('https://search.bilibili.com/all?keyword=' + encodeURIComponent(x.name + ' 动作示范'), '在哔哩哔哩搜索 ↗') : ''}</div>`
  const desc = `<div class="instructions">${x.cue ? '<p>' + esc(x.cue) + '</p>' : ''}
    ${x.zhText ? '<p>' + esc(x.zhText) + '</p>' : ''}
    ${x.description ? `<details ${!x.zhText && !x.cue && !x.hasVideo ? 'open' : ''}><summary>动作说明</summary><p>${esc(x.description)}</p></details>` : ''}
    <small class="credit">${external(x.credits, '资料来源与许可')}</small></div>`
  const map = `<div class="movement-data">${hasMap ? anatomy(x) : ''}<div><b>${esc(x.part)} · ${esc(x.equipment.join('、') || '器械未标注')}</b>
      <p>主要肌肉　${muscleNames(x.muscles) || '未标注'}</p><p>辅助肌肉　${muscleNames(x.secondary) || '未标注'}</p>
    </div></div>`
  const note = x.custom
    ? ''
    : x.id === 477
      ? '<p class="demo-note">本视频为普通引体向上示范，仅供参考上肢运动轨迹，未展示助力装置。</p>'
      : x.videoRef
        ? `<small class="demo-note">同动作参考 · ${esc(catalog[x.videoRef].name)}</small>`
        : ''
  const disclaimer = x.dvids && !x.custom
    ? '<small class="credit" lang="en">The appearance of U.S. Department of War (DoW) visual information does not imply or constitute DoW endorsement.</small>'
    : ''
  return clip + note + disclaimer + pics + manage + map + desc
}
function detail(id) {
  const x = catalog[id]
  modal(title(x.name, x.en) + player(x), true)
}
async function refreshLibrary() {
  const response = await api('/api/data')
  if (!response.ok) throw Error('加载失败，请刷新')
  all = (await response.json()).exercises
  catalog = Object.fromEntries(all.map((x) => [x.id, x]))
  render()
}
async function syncEntries(btn) {
  btn.disabled = true
  btn.textContent = '正在同步…'
  try {
    const r = await api('/api/sync', { method: 'POST' })
    const data = await r.json()
    if (!r.ok) throw Error(data.error)
    await refreshLibrary()
    if (!btn.isConnected) return notify('动作库同步完成')
    const sources = data.sources.map((s) => (s === 'official' ? '在线目录' : '本地目录')).join('、')
    modal(
      `<h2>同步完成</h2><p>${sources} · 共 ${data.total} 个动作</p><p>新增 ${data.added} 个，更新 ${data.updated} 个。</p>${data.sources.length < 2 ? '<p>另一来源暂时不可用，已保留原有条目。</p>' : ''}${data.pending ? '<p>在线目录另有 ' + data.pending + ' 项待导入视频，请参阅项目说明。</p>' : ''}${button('close', '完成', 'primary full')}`,
    )
  } catch (e) {
    btn.disabled = false
    btn.textContent = '重试'
    notify(e.message)
  }
}
function uploadDialog(id) {
  modal(`<h2>上传个人视频</h2><p>${esc(catalog[id].name)} · MP4，最多 64 MB</p>
    <input id="file" type="file" accept="video/mp4"><small>请使用有权保存的视频。文件保存在本机数据库，可随时移除。</small>
    <video hidden controls playsinline muted id="checkClip"></video>
    <div class="between footer">${button('video:' + id, '返回', 'outline')}${button('saveVideo:' + id, '确认保存', 'primary')}</div>`)
  $('#file').onchange = () => {
    const file = $('#file').files[0],
      video = $('#checkClip')
    video.hidden = true
    video.removeAttribute('src')
    if (!file) return
    if (file.size > 64 * 1024 * 1024 || !file.name.toLowerCase().endsWith('.mp4'))
      return notify('请选择 64 MB 以内的 MP4 文件')
    const url = URL.createObjectURL(file)
    video.onloadedmetadata = () => {
      video.hidden = false
      URL.revokeObjectURL(url)
    }
    video.onerror = () => {
      URL.revokeObjectURL(url)
      notify('浏览器无法播放该视频')
    }
    video.src = url
  }
}
async function changeVideo(id, btn, remove = false) {
  const file = $('#file')?.files[0],
    video = $('#checkClip')
  if (!remove && (!file || video.hidden || !video.videoWidth || video.error))
    return notify('请先选择可播放的 MP4 视频')
  btn.disabled = true
  try {
    const r = await api('/api/video/' + id, {
      method: remove ? 'DELETE' : 'PUT',
      headers: { 'Content-Type': 'video/mp4' },
      body: remove ? null : file,
    })
    if (!r.ok) throw Error('保存失败，请检查视频格式与大小')
    await refreshLibrary()
    if (!btn.isConnected) return
    if (page === 'training') close()
    else detail(id)
  } catch (e) {
    btn.disabled = false
    notify(e.message)
  }
}
function pickerOptions(q = '') {
  const matchesList = all.filter((x) => matches(x, q))
  return (
    '<option value="">选择训练动作（' +
    matchesList.length +
    '）</option>' +
    matchesList
      .map(
        (x) =>
          `<option value="${x.id}">${esc(x.part)} · ${esc(x.name)} / ${esc(x.en)}${x.hasVideo ? ' · 视频' : ''}</option>`,
      )
      .join('')
  )
}
function exercisePicker(label, action = '') {
  return `<input type="search" placeholder="搜索中文、英文、器械或肌肉" id="picker-search" aria-label="${label}">
    <div class="flex"><select id="picker" aria-label="选择动作" ${action ? '' : 'required'}>${pickerOptions()}</select>${action}</div>`
}
document.addEventListener('change', (e) => {
  if (e.target.id === 'opponent') {
    opponent = e.target.value
    if (page === 'training') updateChallenge()
    else $('.duel').outerHTML = challenge(opponent, matchups(state.logs, opponent), catalog)
    $('#opponent').focus({ preventScroll: true })
    return
  }
  const key = e.target.dataset.filter
  if (key) {
    opts[key] = e.target.value
    limit = 24
    showGrid()
  }
})

function calendar() {
  const first = day.slice(0, 8) + '01',
    d = date(day),
    start = add(first, -weekday(first))
  const count = Math.ceil((weekday(first) + new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()) / 7) * 7
  const month = `<div class="month">${days.map((s) => '<small>周' + s + '</small>').join('')}${Array.from(
    { length: count },
    (_, i) => {
      const s = add(start, i),
        l = logs(s),
        ps = scheduled(state, s)
      const text = l.length ? '已完成 ' + l.length + ' 次' : ps.map((p) => p.name).join(' · ')
      return button(
        'date:' + s,
        `<b>${date(s).getDate()}</b><span>${esc(text)}</span>`,
        [
          s === today() ? 'now' : '',
          s === day ? 'selected' : '',
          s.slice(0, 7) === day.slice(0, 7) ? '' : 'muted',
          l.length ? 'done' : ps.length ? 'planned' : '',
        ].join(' '),
        s + ' ' + text,
      )
    },
  ).join('')}</div>`
  return (
    heading('训练日历', 'Calendar', button('day:' + today(), '回到今天', 'outline')) +
    `
  <div class="layout calendar"><section class="card"><div class="between"><h2>${d.getFullYear()} 年 ${d.getMonth() + 1} 月</h2><div>${icon('month:-1', 'left', '上个月')}${icon('month:1', 'right', '下个月')}</div></div>${month}</section>
  <aside><section class="card"><div class="between"><h2>${md(day)} 星期${days[weekday(day)]}</h2>${state.plans.length ? button('schedule', '调整安排', 'link') : button('newPlan', '新建计划', 'link')}</div>
  ${
    scheduled(state, day)
      .map((p) => button('select:' + p.id, title(p.name) + I('right', 16), 'option'))
      .join('') || (state.plans.length ? '<p>休息日</p>' : '<p>暂无训练计划</p>')
  }</section>
  <section class="card"><h2>训练记录</h2>${
    logs(day)
      .map((l) =>
        button(
          'log:' + state.logs.indexOf(l),
          title(l.name, duration(l) + ' · ' + completed(l).length + ' 组') + I('right', 16),
          'option',
        ),
      )
      .join('') || '<p class="empty">当天暂无训练记录</p>'
  }</section></aside></div>`
  )
}
function plans() {
  modal(`<h2>全部计划</h2>${state.plans.map((p) => `<div class="flex">${button('select:' + p.id, title(p.name, (p.days.length ? '每周' + p.days.map((i) => days[i]).join('、') : '自由安排') + ' · ' + p.items.length + ' 个动作') + I('right', 15), 'option')}${icon('edit:' + p.id, 'edit', '编辑' + p.name)}</div>`).join('')}
  ${button('newPlan', I('plus', 18) + '新建计划', 'primary full')}`)
}
function choosePlan() {
  const options = planTemplates.map((p, index) => {
    const stats = `${p.items.length} 个动作 · ${sets(p)} 组 · 约 ${p.minutes} 分钟`
    return button('template:' + index,
      `<img src="/media/${p.items[0].id}.jpg" alt="">${title(p.name, stats)}${I('right', 17)}`,
      'plan-choice')
  })
  modal(`<h2>新建计划</h2>
    <p>选择一个模板，保存前可自由调整。</p>
    <div class="plan-choices">${options.join('')}
      ${button('customPlan', '<span class="blank-plan">' + I('plus', 24) + '</span>' +
        title('自行创建', '从空白计划开始，自己选择动作') + I('right', 17), 'plan-choice custom-plan')}
    </div>`)
}
const number = (key, value, max, min = 1, step = 1) =>
  `<input type="number" inputmode="${step === 1 ? 'numeric' : 'decimal'}" aria-label="${key}" data-field="${key}" value="${value}" min="${min}" max="${max}" step="${step}" required>`
const input = (key, label, value) =>
  `<label>${label}<input name="${key}" value="${esc(value)}" maxlength="32" required></label>`
function editor(id, source) {
  draft = id
    ? structuredClone(state.plans.find((p) => p.id === id))
    : newPlan(source, page === 'calendar' ? day : today())
  modal(
    `<h2>${id ? '' : icon('newPlan', 'left', '返回选择模板', 'plain')} ${id ? '编辑' : '新建'}计划</h2>
    <form id="editor">
      ${input('name', '计划名称', draft.name)}
      <div class="pair"><label>开始日期<input name="start" type="date" required value="${draft.start}"></label><label>预计时长（分钟）${number('minutes', draft.minutes, 600)}</label></div>
      ${Object.hasOwn(draft, 'end') ? `<label>结束日期（留空则持续重复）<input name="end" type="date" value="${esc(draft.end)}"></label>` : ''}
      <label>每周重复（可多选）</label><div class="days">${days.map((s, i) => `<label><input type="checkbox" value="${i}" ${draft.days.includes(i) ? 'checked' : ''}><b>${s}</b></label>`).join('')}</div>
      <div class="editrow"><small>动作</small><small>组数</small><small>次数</small></div>
      <div id="rows" class="sortable"></div>
      ${exercisePicker('搜索计划动作', button('add', I('plus', 16) + '添加', 'outline'))}
      <div class="between footer">${id ? button('delete:' + id, I('trash', 16) + '删除计划', 'danger') : '<span></span>'}<button class="primary">保存计划</button></div>
    </form>`,
    true,
  )
  editRows()
  sortableRows($('#rows'), $('.dialog-content'), moveExercise)
}
function moveExercise(from, to) {
  const [item] = draft.items.splice(from, 1)
  draft.items.splice(to, 0, item)
  editRows()
}
function editRows() {
  $('#rows').innerHTML =
    draft.items
      .map(
        (item, j) => `<div class="editrow" data-idx="${j}">
    <b class="exercise-name">${draft.items.length > 1 ? I('grip', 18) : ''}${esc(catalog[item.id].name)}</b>${number('sets', item.sets, maxSets)}${number('reps', item.reps, 200)}
    ${j ? icon('raise:' + j, 'up', '上移', 'plain', 16) : '<span></span>'}${icon('remove:' + j, 'x', '移除动作', 'plain', 16)}
  </div>`,
      )
      .join('') || '<p class="empty">添加动作来组成计划</p>'
}
function setRow(r, i) {
  return `<div class="setrow ${r.done ? 'checked' : ''}" data-idx="${i}"><b>${i + 1}</b>${number('kg', r.kg, 1500, 0, 0.01)}${number('reps', r.reps, 200)}${icon('check:' + i, 'check', '完成第' + (i + 1) + '组', 'round')}</div>`
}
function trainingRows(a) {
  const editable = a.items.length > 1
  return a.items.map((item, i) => {
    const name = catalog[item.id].name
    const progress = item.rows.filter(r => r.done).length + ' / ' + item.sets
    return `<div class="training-row">
      ${editable ? '<span class="exercise-name" title="拖动排序">' + I('grip', 18) + '</span>' : ''}
      ${button('jump:' + i, esc(name) + '<b>' + progress + '</b>', 'option' + (a.index === i ? ' accent' : ''))}
      ${i ? icon('raiseTraining:' + i, 'up', '上移' + name, 'plain', 16) : ''}
      ${editable ? icon('removeTraining:' + i, 'trash', '删除' + name, 'plain', 16) : ''}
    </div>`
  }).join('')
}
function refreshTrainingList() {
  const a = state.active
  $('#training-rows').innerHTML = trainingRows(a)
  $('#position').textContent = (a.index + 1) + ' / ' + a.items.length
  $('#training-nav').innerHTML = trainingNav(a)
  updateChallenge()
  tick()
  save()
}
function moveTrainingExercise(from, to) {
  if (!reorderExercise(state.active, from, to)) return
  refreshTrainingList()
  $('#training-rows').children[to].scrollIntoView({ block: 'nearest' })
}
function trainingNav(a) {
  const last = a.index === a.items.length - 1
  return `<div class="between footer">${a.index ? button('step:-1', '上一动作', 'outline') : '<span></span>'}
    ${last ? button('finish', '结束训练', 'primary') : button('step:1', '下一动作' + I('right', 15), 'primary')}</div>
    ${last ? '' : button('finish', '结束训练', 'full link')}`
}
function training() {
  const a = state.active,
    item = a.items[a.index],
    x = catalog[item.id],
    best = maxWeight(state.logs, item.id)
  return (
    heading(
      a.name,
      '',
      button(
        'pause',
        I(a.since ? 'pause' : 'play', 15) + '<span id="timer"></span>',
        'outline',
        a.since ? '暂停计时' : '继续计时',
      ),
    ) +
    `<div class="layout training"><section class="card">
    <div class="between">${title(x.name, x.en)}<b id="position">${a.index + 1} / ${a.items.length}</b></div>${player(x)}</section>
    <aside><section class="card"><div class="between"><h2>逐组记录</h2><b id="count"></b></div>
      <div class="between weight-record">
        <span>${I('cup', 16)} 历史最高重量</span>
        ${best === null ? '<small>暂无记录</small>' : `<b>${best} kg</b>`}
      </div>
      <div class="live-duel">${liveChallenge(opponent, matchups(state.logs, opponent, a))}</div>
      <div class="setrow"><small>组次</small><small>重量 kg</small><small>次数</small><small>完成</small></div>
      <div id="set-rows">${item.rows.map(setRow).join('')}</div>
      <div class="between set-controls">
        <span>本动作组数<small>仅本次训练</small></span>
        <div class="set-stepper">
          <button type="button" data-do="setCount:-1" aria-label="减少一组" title="减少最后一组" ${item.sets === 1 ? 'disabled' : ''}>${I('minus', 18)}</button>
          <b aria-live="polite">${item.sets} 组</b>
          <button type="button" data-do="setCount:1" aria-label="增加一组" title="增加一组" ${item.sets === maxSets ? 'disabled' : ''}>${I('plus', 18)}</button>
        </div>
      </div>
      <div id="training-nav">${trainingNav(a)}</div>
      ${button('discard', '放弃本次训练', 'danger full')}</section>
      <section class="card">
        <div class="between"><h2>训练进度</h2>${button('addTraining', I('plus', 16) + '添加动作', 'minor')}</div>
        <small class="training-hint"><span>拖动左侧六点排序，</span>调整仅限本次训练</small>
        <div id="training-rows" class="sortable">${trainingRows(a)}</div>
      </section>
    </aside></div>`
  )
}
function updateChallenge() {
  $('.live-duel').innerHTML = liveChallenge(opponent, matchups(state.logs, opponent, state.active))
}
function updateSetProgress(item) {
  updateChallenge()
  $('.training aside .option.accent b').textContent = item.rows.filter((r) => r.done).length + ' / ' + item.sets
  tick()
  save()
}
function changeSetCount(item, delta) {
  if (!adjustSets(item, delta)) return
  const rows = $('#set-rows')
  if (delta === 1) rows.insertAdjacentHTML('beforeend', setRow(item.rows.at(-1), item.sets - 1))
  else rows.lastElementChild.remove()
  $('.set-stepper b').textContent = item.sets + ' 组'
  $('[data-do="setCount:-1"]').disabled = item.sets === 1
  $('[data-do="setCount:1"]').disabled = item.sets === maxSets
  updateSetProgress(item)
}
function tick() {
  const a = state?.active
  if (a && $('#timer')) {
    $('#timer').textContent = clock(elapsed(a)) + (a.since ? '' : ' · 已暂停')
    $('#count').textContent = completed(a).length + ' / ' + sets(a) + ' 组'
  }
}
setInterval(tick, 1000)
function finish() {
  const a = state.active,
    n = completed(a).length
  if (!n) {
    notify('请先勾选已完成的组')
    return
  }
  modal(`<h2>结束训练</h2><p>${esc(a.name)} · 已完成 ${n} / ${sets(a)} 组</p>
    <form id="finish"><label>实际用时（分钟）${number('minutes', Math.max(1, Math.round(elapsed(a) / 60000)), 1440)}</label>
    <label>训练笔记<textarea name="note" rows="3" maxlength="500" placeholder="今天的重量和动作感受…"></textarea></label>
    <small>仅保存已勾选的组，记录至 ${a.date}。</small>
    <button class="primary full">保存训练记录</button></form>`)
}
function record(l, index) {
  return `<h2>${esc(l.name)}</h2><p>${l.date}${l.startTime ? ' ' + esc(l.startTime.slice(0, 5)) : ''} · ${duration(l)} · ${completed(l).length} 组 · ${+volume(l).toFixed(2)} kg</p>
    ${l.items
      .filter((i) => i.rows.some((r) => r.done))
      .map(
        (i) => `<div class="summary"><b>${esc(catalog[i.id].name)}</b>
    <small>${i.rows
      .filter((r) => r.done)
      .map((r) => (r.kg == null ? '' : r.kg + ' kg × ') + r.reps + ' 次' + (r.rir == null ? '' : '（剩余次数 ' + esc(r.rir) + '）'))
      .join('，')}</small></div>`,
      )
      .join('')}
    <p class="note">${esc(l.note)}</p>${button('erase:' + index, '删除记录', 'danger')}`
}
function confirmAction(text, act) {
  modal(
    `<h2>确认操作</h2><p>${esc(text)}</p><div class="between">${button('close', '取消', 'outline')}${button(act, '确认', 'primary')}</div>`,
  )
}
document.addEventListener('submit', (e) => {
  if (!state) return
  e.preventDefault()
  const form = e.target,
    values = Object.fromEntries(new FormData(form))
  const minutes = Number(form.querySelector('[data-field=minutes]')?.value)
  if (form.id === 'editor') {
    if (!values.name.trim() || !draft.items.length) return notify('请填写名称并添加动作')
    if (values.end && values.end < values.start) return notify('结束日期不能早于开始日期')
    if ('end' in values) draft.end = values.end || null
    Object.assign(draft, {
      name: values.name.trim(),
      start: values.start,
      minutes,
      days: [...form.querySelectorAll('.days input:checked')].map((n) => Number(n.value)),
    })
    const idx = state.plans.findIndex((p) => p.id === draft.id)
    if (idx < 0) state.plans.push(draft)
    else state.plans[idx] = draft
    selected = draft.id
    save('计划已保存')
    go('home')
  }
  if (form.id === 'add-training') {
    addExercise(state.active, {
      id: Number($('#picker').value),
      sets: Number(form.querySelector('[data-field=sets]').value),
      reps: Number(form.querySelector('[data-field=reps]').value),
    })
    close()
    refreshTrainingList()
    $('#training-rows').lastElementChild.scrollIntoView({ block: 'nearest' })
  }
  if (form.id === 'finish') {
    const previous = state.logs
    const before = awards(previous)
    const a = state.active
    state.logs = [...previous, { ...a, elapsed: elapsed(a), since: null, minutes, note: values.note }]
    day = a.date
    state.active = null
    const won = unlocked(before, awards(state.logs))
    const rewards = won.length ? ['奖杯 · ' + won.join('、')] : []
    const victories = matchups(state.logs, opponent).filter(r => r.date === a.date && r.delta > 0)
    if (victories.length) {
      const priorWins = matchups(previous, opponent).filter(r => r.date === a.date && r.delta > 0).length
      if (victories.length > priorWins) rewards.push('超越对手 ' + (victories.length - priorWins) + ' 次')
    }
    const planets = galaxy(state.logs, catalog)
    const prior = galaxy(previous, catalog)
    const evolved = planets.filter((p, i) => p.stage > prior[i].stage)
    if (evolved.length) rewards.push('星球成长 · ' + evolved.map(p => p.name).join('、'))
    if (evolved.length && planets.every(p => !p.next)) rewards.push('银河系主宰')
    save(rewards.join(' ｜ ') || '训练已保存')
    go('calendar')
  }
  if (form.id === 'profile') {
    if (!values.name.trim()) return notify('请填写昵称')
    if (form.querySelector('button[type=submit]').disabled) return
    Object.assign(pendingPhotos, form.photoChanges())
    state.name = values.name.trim()
    state.theme = values.theme
    state.palette = values.palette
    state.cover = values.cover
    state.menCover = values.menCover
    state.dopamineCover = values.dopamineCover
    state.themeColor = values.themeColor
    state.customCover = values.customCover
    save('个人设置已保存')
    close()
  }
})
document.addEventListener('input', (e) => {
  const t = e.target
  if (t.id === 'picker-search') {
    $('#picker').innerHTML = pickerOptions(t.value)
    return
  }
  if (t.id === 'search') {
    limit = 24
    keyword = t.value
    showGrid()
    return
  }
  const row = t.closest('[data-idx]')
  if (!row || !t.dataset.field) return
  const key = t.dataset.field,
    i = Number(row.dataset.idx)
  if (row.classList.contains('editrow')) draft.items[i][key] = Number(t.value)
  else if (t.validity.valid) {
    const a = state.active
    a.items[a.index].rows[i][key] = Number(t.value)
    updateChallenge()
    save()
  }
})
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-do]')
  if (!btn) return
  const [act, v] = btn.dataset.do.split(':'),
    id = Number(v),
    a = state.active
  if (
    page === 'training' &&
    ['check', 'finish', 'step', 'jump', 'setCount', 'removeTraining', 'addTraining'].includes(act) &&
    $('.setrow input:invalid')
  ) {
    $('.setrow input:invalid').reportValidity()
    return
  }
  switch (act) {
    case 'go':
      go(v)
      break
    case 'close':
      close()
      break
    case 'retry':
      if (conflict) reviewConflict()
      else save('已保存')
      break
    case 'downloadDraft': {
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([JSON.stringify({ state, ...pendingPhotos }, null, 2)], { type: 'application/json' }))
      link.download = 'total-fitness-' + today() + '.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1000)
      break
    }
    case 'loadRemote':
      confirmAction('确定放弃本页未保存的修改并载入服务器记录？', 'loadRemoteNow')
      break
    case 'loadRemoteNow':
      unsaved = false
      location.reload()
      break
    case 'plans':
      plans()
      break
    case 'newPlan':
      choosePlan()
      break
    case 'template':
      editor(0, planTemplates[id])
      break
    case 'customPlan':
      editor(0)
      break
    case 'edit':
      editor(id)
      break
    case 'add': {
      const key = Number($('#picker').value)
      if (!key) return notify('请先选择动作')
      draft.items.push({ id: key, sets: 3, reps: 12 })
      editRows()
      $('#picker').value = ''
      break
    }
    case 'raise':
      moveExercise(id, id - 1)
      break
    case 'remove':
      draft.items.splice(id, 1)
      editRows()
      break
    case 'delete':
      if (a?.id === id) return notify('请先结束进行中的训练')
      confirmAction('确定删除计划和关联的日程安排？已完成记录会保留。', 'deletePlan:' + id)
      break
    case 'deletePlan':
      state.plans = state.plans.filter((p) => p.id !== id)
      for (const [s, p] of Object.entries(state.dates)) if (p === id) delete state.dates[s]
      selected = plan()?.id
      save('计划已删除')
      close()
      render()
      break
    case 'select':
      selected = id
      go('home')
      break
    case 'cycle':
      selected = state.plans[(state.plans.indexOf(plan()) + id + state.plans.length) % state.plans.length].id
      render()
      break
    case 'day':
      day = v
      go('calendar')
      break
    case 'date':
      day = v
      render()
      break
    case 'month':
      day = iso(new Date(date(day).getFullYear(), date(day).getMonth() + id, 1))
      render()
      break
    case 'schedule':
      modal(
        '<h2>' +
          md(day) +
          ' · 调整安排</h2><p>仅替换这一天的安排</p>' +
          state.plans
            .map((p) => button('assign:' + p.id, title(p.name) + I('plus', 16), 'option'))
            .join('') +
          button('assign:0', '设为休息日', 'option') +
          button('assign:-1', '恢复每周安排', 'option'),
      )
      break
    case 'assign':
      if (id < 0) delete state.dates[day]
      else state.dates[day] = id
      if (day === today() && scheduled(state, day).length) selected = scheduled(state, day)[0].id
      save('日历已更新')
      close()
      render()
      break
    case 'log':
      modal(record(state.logs[id], id))
      break
    case 'erase':
      confirmAction('删除这次训练记录？相关奖杯进度也会重新计算。', 'deleteLog:' + id)
      break
    case 'deleteLog':
      state.logs.splice(id, 1)
      save('记录已删除')
      close()
      render()
      break
    case 'clearFilters':
      filter = keyword = ''
      for (const key of Object.keys(opts)) opts[key] = ''
      limit = 24
      render()
      break
    case 'more':
      limit += 24
      showGrid()
      break
    case 'part':
      filter = v
      limit = 24
      render()
      break
    case 'video':
      detail(id)
      break
    case 'syncInfo':
      modal(
        '<h2>同步动作库</h2><p>检查本地和在线目录，只更新有变化的动作。保留个人视频、已下架动作及训练记录。</p><small>本次仅同步动作资料。新增视频与图解可通过项目的媒体同步脚本导入。</small>' +
          button('sync', '开始同步', 'primary full'),
      )
      break
    case 'sync':
      syncEntries(btn)
      break
    case 'upload':
      uploadDialog(id)
      break
    case 'saveVideo':
      changeVideo(id, btn)
      break
    case 'removeVideo':
      confirmAction('移除这个动作的个人视频？如有内置示范，将自动恢复。', 'deleteVideo:' + id)
      break
    case 'deleteVideo':
      changeVideo(id, btn, true)
      break
    case 'rate': {
      const parent = btn.parentElement
      parent.previousElementSibling.playbackRate = id
      parent.querySelector('.chosen').classList.remove('chosen')
      btn.classList.add('chosen')
      break
    }
    case 'planet':
      modal(worldDetail(galaxy(state.logs, catalog)[id], catalog))
      break
    case 'duels':
      modal(duelHistory(opponent, matchups(state.logs, opponent), catalog))
      break
    case 'award':
      prizeDetail(awards(state.logs).find(x => x.key === v))
      break
    case 'reveal':
      revealPrizes = !revealPrizes
      render()
      break
    case 'prizeFilter':
      prizeFilter = v
      render()
      break
    case 'profile':
      modal(
        `<h2>个人设置</h2><form id="profile"><div class="profile-details">${avatarEditor(avatarVersion)}
        <p>当前账号 · ${esc(username)}<br>累计训练 ${state.logs.length} 次 · ${totalTime(state.logs)}</p>
        ${input('name', '昵称', state.name)}
        <div class="cover-preview"><small>封面预览</small><div></div></div></div>
        <div class="appearance">${themePicker(state, coverVersion)}</div>
        <div class="profile-actions">
          ${button('logout', I('signout', 16) + '退出登录', 'outline')}
          <button type="submit" class="primary">保存</button>
        </div></form>`,
        true,
      )
      setupPhotos($('#profile'), setupThemePicker($('#profile'), coverVersion))
      break
    case 'logout':
      btn.disabled = true
      queue.then(() => {
        if (unsaved) throw Error('还有更改未保存，请先重试保存')
        return logout()
      }).catch((err) => {
        btn.disabled = false
        notify(err.message)
      })
      break
    case 'alerts':
      modal(
        '<h2>训练提醒</h2><p>' +
          esc(state.name) +
          '，' +
          md(today()) +
          ' 的安排</p>' +
          (scheduled(state, today())
            .map((p) =>
              button(
                'select:' + p.id,
                title(p.name) + `<span class="tag">${logs(today()).some((l) => l.id === p.id) ? '已完成' : '待训练'}</span>`,
                'option',
              ),
            )
            .join('') || '<p>今天是休息日</p>') +
          button('go:calendar', '查看日历', 'outline full'),
      )
      break
    case 'start':
      if (a && a.id !== selected) {
        modal(
          '<h2>有训练正在进行</h2><p>请先结束「' +
            esc(a.name) +
            '」再开始新训练。</p>' +
            button('resume', '继续训练', 'primary'),
        )
        break
      }
      if (!a) {
        state.active = begin(plan())
        save()
      }
      go('training')
      break
    case 'resume':
      go('training')
      break
    case 'pause':
      a.elapsed = elapsed(a)
      a.since = a.since ? null : Date.now()
      btn.innerHTML = I(a.since ? 'pause' : 'play', 15) + '<span id="timer"></span>'
      btn.title = a.since ? '暂停计时' : '继续计时'
      btn.setAttribute('aria-label', btn.title)
      tick()
      save()
      break
    case 'addTraining':
      modal(`<h2>添加动作</h2><form id="add-training">
        <small>添加到本次训练末尾，原计划不变。</small>
        ${exercisePicker('搜索训练动作')}
        <div class="pair"><label>组数${number('sets', 3, maxSets)}</label><label>每组次数${number('reps', 12, 200)}</label></div>
        <button class="primary full">添加到本次训练</button></form>`)
      break
    case 'raiseTraining':
      moveTrainingExercise(id, id - 1)
      $(id > 1 ? `[data-do="raiseTraining:${id - 1}"]` : '[data-do="jump:0"]').focus({ preventScroll: true })
      break
    case 'removeTraining': {
      const item = a.items[id]
      const done = item.rows.filter(r => r.done).length
      confirmAction(`从本次训练中删除第 ${id + 1} 个动作「${catalog[item.id].name}」？该动作的全部记录将一并移除（已完成 ${done} / ${item.sets} 组）。原计划不变。`, 'removeTrainingNow:' + id)
      break
    }
    case 'removeTrainingNow': {
      close()
      const removingCurrent = a.index === id
      if (!removeExercise(a, id)) break
      if (removingCurrent) {
        save()
        render()
        scrollTo(0, 0)
      } else refreshTrainingList()
      break
    }
    case 'setCount': {
      const item = a.items[a.index]
      const last = item.rows.at(-1)
      if (id === -1 && last.done) {
        confirmAction(`第 ${item.sets} 组已完成（${last.kg} kg × ${last.reps} 次），确定移除这组记录？`, 'removeCompletedSet')
      } else {
        changeSetCount(item, id)
      }
      break
    }
    case 'removeCompletedSet':
      close()
      changeSetCount(a.items[a.index], -1)
      break
    case 'check': {
      const r = a.items[a.index].rows[id]
      r.done = !r.done
      btn.parentElement.classList.toggle('checked', r.done)
      updateSetProgress(a.items[a.index])
      break
    }
    case 'jump':
    case 'step':
      a.index = act === 'jump' ? id : a.index + id
      save()
      render()
      scrollTo(0, 0)
      break
    case 'finish':
      queue.then(() => {
        if (page !== 'training' || state.active !== a || dialog.open) return
        if (conflict) reviewConflict()
        else if (unsaved) notify('请先重试保存逐组记录')
        else finish()
      })
      break
    case 'discard':
      confirmAction('确定放弃本次训练？当前组数和计时将被清除。', 'discardNow')
      break
    case 'discardNow':
      state.active = null
      save('已放弃本次训练')
      go('home')
      break
  }
})
init()
