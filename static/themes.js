import { coverEditor } from './avatar.js'

// Keep the original stored "classic" theme and "cover" field compatible with existing accounts.
// Each image has its own horizontal focal point and default avatar crop.
const collections = {
  men: {
    field: 'menCover',
    images: [
      ['row', '哑铃划船', '39%', '53% 20%'],
      ['sprint', '短跑冲刺', '51%', '68% 22%'],
      ['boxing', '拳击', '65%', '80% 15%'],
      ['ropes', '战绳', '60%', '76% 4%'],
    ],
  },
  maillard: {
    field: 'cover',
    images: [
      ['warrior', '战士二式', '65%', '78% 10%'],
      ['stretch', '侧伸展', '61%', '75% 20%'],
      ['twist', '坐姿扭转', '74%', '84% 0%'],
      ['pilates', '器械普拉提', '38%', '59% 0%'],
    ],
  },
  dopamine: {
    field: 'dopamineCover',
    images: [
      ['dance', '活力舞蹈', '61%', '76% 5%'],
      ['yoga', '舞王式', '61%', '75% 7%'],
      ['ball', '普拉提球', '60%', '73% 8%'],
      ['tennis', '网球挥拍', '59%', '72% 0%'],
    ],
  },
}

const source = key => key === 'row' ? '/cover.jpg' : `/cover-${key}.jpg`
const selected = (settings, { field, images }) =>
  images.find(([key]) => key === settings[field]) ?? images[0]

const allImages = Object.values(collections).flatMap(group => group.images)
const swatches = ['#147a70', '#2065d9', '#7c3aed', '#c22773', '#ef5126', '#ffc838', '#242936']
const validColor = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)

export function customColors(value) {
  const color = validColor(value) ? value : swatches[0]
  const rgb = color.slice(1).match(/../g).map(hex => parseInt(hex, 16) / 255)
  const [r, g, b] = rgb.map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  // Preserve the chosen fill. Darken text accents only when needed on white.
  return {
    color,
    foreground: luminance > 0.179 ? '#000000' : '#ffffff',
    accent: luminance > 0.18 ? `color-mix(in srgb, ${color} 45%, black)` : color,
  }
}

export function appearance(settings) {
  if (settings.theme === 'custom') {
    const [key, , subject, portrait] = selected(settings, { field: 'customCover', images: allImages })
    return { palette: 'custom', src: source(key), subject, portrait }
  }
  const palette = settings.theme === 'women'
    ? settings.palette === 'dopamine' ? 'dopamine' : 'maillard'
    : 'men'
  const [key, , subject, portrait] = selected(settings, collections[palette])
  return { palette, src: source(key), subject, portrait }
}

export function applyTheme(settings, coverVersion) {
  const { palette, src, subject, portrait } = appearance(settings)
  const root = document.documentElement
  root.dataset.palette = palette
  const uploaded = palette === 'custom' && coverVersion
  if (palette === 'custom') {
    const { color, foreground, accent } = customColors(settings.themeColor)
    root.style.setProperty('--chosen', color)
    root.style.setProperty('--on-chosen', foreground)
    root.style.setProperty('--chosen-accent', accent)
  }
  root.style.setProperty('--avatar-cover', `url(${src})`)
  root.style.setProperty('--cover', uploaded ? `url(/api/cover?v=${coverVersion})` : `url(${src})`)
  root.style.setProperty('--subject', uploaded ? '50%' : subject)
  root.style.setProperty('--cover-y', uploaded ? '50%' : '8%')
  root.style.setProperty('--portrait', portrait)
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue('--bg').trim()
}

export function themePicker(settings, coverVersion) {
  const color = customColors(settings.themeColor).color
  const custom = settings.theme === 'custom'
  const fallback = settings.customCover ?? (settings.theme === 'women'
    ? settings.palette === 'dopamine' ? settings.dopamineCover ?? 'dance' : settings.cover ?? 'warrior'
    : settings.menCover)
  const women = settings.theme === 'women'
  const bright = settings.palette === 'dopamine'
  const radio = (field, value, checked) =>
    `<input type="radio" name="${field}" value="${value}" ${checked ? 'checked' : ''}>`
  return `<fieldset class="themes theme-options"><legend>页面主题</legend>
    <label>${radio('theme', 'classic', !women && !custom)}男性主题</label>
    <label>${radio('theme', 'women', women)}女性主题</label>
    <label>${radio('theme', 'custom', custom)}自定义</label>
  </fieldset>
  <fieldset class="themes palettes"><legend>主题配色</legend>
    <label>${radio('palette', 'maillard', !bright)}美拉德<span class="swatch warm"></span></label>
    <label>${radio('palette', 'dopamine', bright)}多巴胺<span class="swatch bright"></span></label>
  </fieldset>
  <div class="custom-theme">
    <label for="theme-color">主题颜色</label>
    <div class="color-controls">
      <input type="color" id="theme-color" name="themeColor" value="${color}">
      <input id="theme-hex" aria-label="十六进制色值" value="${color.toUpperCase()}" maxlength="7" spellcheck="false">
    </div>
    <div class="color-options">${swatches.map(c => `<button type="button" data-color="${c}" style="background:${c}" aria-label="选择颜色 ${c}"></button>`).join('')}</div>
    <div class="builtin-cover" ${coverVersion ? 'hidden' : ''}>
      <label for="custom-cover">内置封面</label>
      <select id="custom-cover" name="customCover">${allImages.map(([key, name]) =>
        `<option value="${key}" ${key === fallback ? 'selected' : ''}>${name}</option>`).join('')}</select>
    </div>
    ${coverEditor(coverVersion)}
  </div>
  ${Object.entries(collections).map(([palette, group]) => {
    const [current] = selected(settings, group)
    return `<fieldset class="themes covers ${palette}"><legend>首页封面</legend>
      ${group.images.map(([key, name], i) => `
        <label><img loading="lazy" src="${source(key)}" alt="">
          ${radio(group.field, key, current === key)}0${i + 1} · ${name}</label>`).join('')}
    </fieldset>`
  }).join('')}`
}

export function setupThemePicker(form, coverVersion) {
  const picker = form.querySelector('#theme-color')
  const hex = form.querySelector('#theme-hex')
  const presets = form.querySelectorAll('[data-color]')
  const preview = () => {
    const settings = Object.fromEntries(new FormData(form))
    const uploaded = form.querySelector('.builtin-cover').hidden
    applyTheme(settings, uploaded ? coverVersion : null)
    for (const button of presets) {
      button.setAttribute('aria-pressed', String(button.dataset.color === picker.value))
    }
    hex.disabled = settings.theme !== 'custom'
  }
  function setColor(value) {
    picker.value = value
    hex.value = value.toUpperCase()
    hex.setCustomValidity('')
    preview()
  }
  picker.oninput = () => setColor(picker.value)
  hex.oninput = () => {
    const value = '#' + hex.value.trim().replace(/^#/, '')
    hex.setCustomValidity(validColor(value) ? '' : '请输入六位十六进制色值，例如 #147A70')
    if (validColor(value)) {
      picker.value = value
      preview()
    }
  }
  hex.onchange = () => { if (hex.validity.valid) setColor(picker.value) }
  for (const button of presets) button.onclick = () => setColor(button.dataset.color)
  form.querySelector('.appearance').addEventListener('input', e => {
    if (e.target.matches('input[type=radio], select')) preview()
  })
  preview()
  return preview
}
