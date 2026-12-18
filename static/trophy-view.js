import { esc, button } from './html.js'
import { icon } from './icons.js'
import { stages, milestones, opponents, serial } from './progress.js'
import { sphere } from './planet-art.js'

export function sky(planets) {
  const lit = planets.filter(p => p.stage > 0).length
  const complete = planets.every(p => !p.next)
  return `<section class="card galaxy"><div class="between"><h2>专属肌肉星系</h2>
    <span>${complete ? icon('cup', 16) + ' 银河系主宰' : '已点亮 ' + lit + ' / 6'}</span></div>
    <div class="orbits">${planets.map((p, i) => button('planet:' + i,
      sphere(p) + `<b>${p.part}<span>${p.name}</span></b><small>${stages[p.stage]}<span>${p.sets} 组</span></small>`, 'planet', p.name + ' · ' + p.part + ' · ' + stages[p.stage] + ' · ' + p.sets + ' 组')).join('')}</div>
    <small>点选星球查看详情 · ${complete ? '六颗星球均已达到星际文明' : '全部满级可获得「银河系主宰」'}</small></section>`
}

export function worldDetail(p, catalog) {
  return `<h2>${p.name} · ${p.part}</h2>
    <div class="galaxy world">${sphere(p)}<b>${stages[p.stage]} · ${p.sets} 组</b>
    <small>${p.next ? '再完成 ' + (p.next - p.sets) + ' 组进入「' + stages[p.stage + 1] + '」' : '星球已满级'}</small></div>
    ${ladder(milestones.map((goal, i) => ({ goal, rank: stages[i], art: sphere(p, i) })), '组', p.stage + 1)}
    <small>每个已完成组按动作库部位计入一颗星球。小腿归腿部，腹部归核心，有氧不计入。</small>
    <h3>动作贡献</h3>${p.moves.map(([id, sets]) =>
      `<div class="between summary"><b>${esc(catalog[id].name)}</b><span>${sets} 组</span></div>`).join('') || `<small>累计完成并保存 ${milestones[1]} 组对应部位的训练，即可点亮。</small>`}`
}

const delta = r => r.delta == null ? '待完成' : r.delta === 0 ? '持平' : (r.delta > 0 ? '+' : '−') + Math.abs(r.delta) + ' 次'
const score = r => `<b>${r.reps == null ? '对手 ' + r.previous : r.previous + ' → ' + r.reps} 次</b><strong class="${r.delta > 0 ? 'success' : ''}">${delta(r)}</strong>`
const opponentSelect = mode => `<select aria-label="选择挑战对手" id="opponent">${Object.entries(opponents).map(
  ([key, { name, label }]) => `<option value="${key}" ${key === mode ? 'selected' : ''}>${name} · ${label}</option>`
).join('')}</select>`

export function liveChallenge(mode, results) {
  return `<div class="between"><b>挑战过去的自己</b>${opponentSelect(mode)}</div>
    <small>同重量取当天单组最高次数。${opponents[mode].rule}</small>
    ${results.map(r => `<div class="match"><span>${r.kg} kg<small>${r.from}</small></span>${score(r)}</div>`).join('') ||
      '<small>当前重量暂无可比记录，保存后可作为今后的基准。</small>'}`
}

export function challenge(mode, results, catalog) {
  const latest = results[0]
  const wins = results.filter(r => r.delta > 0).length
  return `<section class="card duel"><div class="between"><h2>挑战过去的自己</h2>
    ${button('duels', '战绩' + icon('right', 14), 'link')}</div>
    <div class="between">${opponentSelect(mode)}<b class="success">${wins} 次超越</b></div>
    ${latest ? `<div class="bout"><b>${esc(catalog[latest.id].name)} · ${latest.kg} kg</b>
      <div class="match"><small>${latest.from}<br>${latest.date}</small>${score(latest)}</div></div>`
    : '<p>还没有可比记录。训练时可以在逐组记录中查看对手成绩。</p>'}
    <small>同动作同重量，取每日单组最高次数。${opponents[mode].rule}</small></section>`
}

export function duelHistory(mode, results, catalog) {
  const firstWin = results.findLast(r => r.delta > 0)
  const { name, reward } = opponents[mode]
  return `<h2>${name} · 挑战战绩</h2>
    <section class="engraving">${icon('cup', 18)} <b>${reward}</b>
      <p>${firstWin ? firstWin.date + ' 首次超越「' + name + '」，获得专属称号。' : '首次超越「' + name + '」即可获得称号。'}</p></section>
    <p>${opponents[mode].rule}同一动作、同一重量每天只计算一次。持平或未超越不扣分。</p>
    <div class="between"><b>${results.length} 次挑战</b><b class="success">${results.filter(r => r.delta > 0).length} 次超越</b></div>
    ${results.map(r => `<div class="summary"><b>${esc(catalog[r.id].name)} · ${r.kg} kg</b>
      <div class="match"><small>${r.from}<br>${r.date}</small>${score(r)}</div></div>`).join('') ||
    '<p>暂无战绩，首次保存的成绩会成为基准。</p>'}`
}

function ladder(track, unit, reached) {
  return `<ol class="ladder">${track.map((s, i) => `<li class="${i < reached ? 'reached' : ''}">
    ${s.art || ''}<b>${s.rank}</b><small>${s.goal} ${unit}</small></li>`).join('')}</ol>`
}

export function medal(x) {
  const art = x.sprite
    ? `<span class="medal medal-${x.sprite}"></span>`
    : `<img class="medal medal-icon" src="/trophies/${x.key}.png" alt="">`
  if (!x.tier) return art
  return `<span class="regalia tier-${x.tier}">${art}<span class="rank-stars" aria-hidden="true">${'✦'.repeat(x.tier)}</span></span>`
}

export function earnedShelf(earned, total) {
  return `<div class="between earned-heading"><b>已获得</b><small>${earned.length} / ${total} 枚</small></div>
    ${earned.length ? `<div class="earned-grid">${earned.map(x => button('award:' + x.key,
      medal(x) + `<span>${x.name}</span>`, '', [x.name, x.rank, x.earnedOn + ' 获得'].filter(Boolean).join(' · ')
    )).join('')}</div>` : '<small>完成并保存一组训练，获得第一枚奖杯。</small>'}`
}

export function evolution(x) {
  if (!x.track) return ''
  const next = x.track[x.tier]
  const current = x.track[x.tier - 1]
  return `<section class="evolution"><h3>奖杯进化${current ? ' · ' + current.rank : ''}</h3>
    ${ladder(x.track, x.unit, x.tier)}
    <small>${current ? current.date + ' 达到' + current.rank + '。' : ''}${next ? '还差 ' + (next.goal - x.n) + ' ' + x.unit + ' 达到' + next.rank + '。' : '已达最高阶。'}</small></section>`
}

export function inscription(x, catalog) {
  if (!x.won) return ''
  const m = x.inscription
  const r = x.records?.[0]
  const span = serial(x.earnedOn) - serial(m.firstDate) + 1
  const move = catalog[m.id]?.name
  const feats = {
    debut: `你用 ${m.daySets} 组训练，写下了自己的第一笔。`,
    fifty: '第 50 组，留在了这一天。',
    echo: `这一天结束时，你累计完成的动作达到了 ${m.score} 次。`,
    journal: '这是你第十个写下训练笔记的日子。',
    perfect: '这是你第三个完成整套训练的日子。',
    star: '这一周，你第三次出现在训练日历上。',
    rhythm: '练一天，休一天。第三个训练日如约而至。',
    bus: '连续四周，每到这一天，你都来训练了。',
    dawn: `上午与傍晚，你都练过「${move}」。`,
    flame: '已有六个月，每个月你都训练了至少四天。',
    globe: `同一场训练，你完成了 ${m.score} 种动作。`,
    orbit: `有 ${m.score} 种动作，已经各陪你度过了至少三个训练日。`,
    transfer: `第三套计划里，又见到了熟悉的「${move}」。`,
    compass: `你尝试过的动作已经有 ${m.score} 种了。`,
    reunion: '这次训练里，一个新动作和一个久违的老动作相遇了。',
    steady: `「${move}」连续三组，重量和次数分毫不差。`,
    climb: `「${move}」连续三组，次数逐组增加。`,
    specialist: `「${move}」的第 200 组，落在了这一天。`,
    crew: '在每场至少三种动作的训练中，你累计完成了 500 组。',
    wave: '笔记里的鲸鱼，收到了你的第一封信。',
    twins: '月和日是同一个数字，你还为这一天留了一段话。',
    weekdays: '最后一颗星亮起了。从周一到周日，每一天都有过你训练的足迹。',
    duet: '两种不同的动作，留下了完全相同的次数变化。',
    mirror: `「${move}」有连续三组，首尾两组的次数恰好相同。`,
  }
  const feat = r
    ? `「${catalog[r.id].name}」${r.kg} kg，从 ${r.previous} 次到 ${r.reps} 次。你第一次超越了自己的纪录。`
    : feats[x.key] || `这一天，你完成了 ${m.daySets} 组训练。`
  return `<section class="engraving"><div class="between"><b>✦ 传说铭文</b><small>${x.earnedOn}</small></div>
    <p>${esc(feat)}${span > 1 ? '从 ' + m.firstDate + ' 到这一天，你在 ' + span + ' 天里训练了 ' + m.trainingDays + ' 天，共完成 ' + m.sets + ' 组。' : ''}</p>
    ${m.note ? `<q>${esc(m.note)}</q><small>当天的训练笔记</small>` : ''}</section>`
}
