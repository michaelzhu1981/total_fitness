import { icon } from './icons.js'

let account
const changes = new BroadcastChannel('tf-account')
const authPage = () => ['#login', '#register'].includes(location.hash)
const authHeaders = { 'Content-Type': 'application/json', 'X-Total-Fitness': '1' }

function restart(hash) {
  history.replaceState(null, '', hash)
  location.reload()
}

export async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { 'X-Total-Fitness': '1', 'X-TF-Account': String(account), ...options.headers },
  })
  if (response.status === 401) {
    restart('#login')
    throw Error('登录状态已变化，请重新登录')
  }
  return response
}

export async function logout() {
  const response = await api('/api/logout', { method: 'POST' })
  if (!response.ok) throw Error('退出失败，请稍后重试')
  changes.postMessage('changed')
  restart('#login')
}

function passwordField(name, label, hint, register) {
  return `<label for="${name}">${label}</label>
    <div class="auth-field">${icon('lock', 19)}
      <input id="${name}" name="${name}" type="password" autocomplete="${register ? 'new' : 'current'}-password"
        placeholder="${hint}" minlength="8" maxlength="128" required>
      <button type="button" aria-label="显示${label}" aria-controls="${name}">${icon('eye', 19)}</button>
    </div>`
}

function showForm(main, destination) {
  const register = location.hash === '#register'
  const action = register ? '注册' : '登录'
  if (!authPage()) history.replaceState(null, '', '#login')
  document.title = action + ' · Total Fitness'
  main.className = 'auth-page'
  main.innerHTML = `<div class="auth-shell">
    <section class="auth-photo">
      <span class="brand"><img src="/logo.svg" alt="">Total Fitness</span>
      <div class="auth-caption"><span>TRAIN WITH PURPOSE</span>
        <div>每一次，都算数<span>。</span></div>
      </div>
    </section>
    <section class="auth-body">
      <form id="account-form" method="post">
        <h1>${register ? '创建账号' : '欢迎回来'}</h1>
        <p>${register ? '从一份属于你的训练计划开始。' : '登录 Total Fitness，继续你的训练。'}</p>
        <label for="username">用户名</label>
        <div class="auth-field">${icon('person', 19)}
          <input id="username" name="username" autocomplete="username" autocapitalize="none"
            spellcheck="false" minlength="2" maxlength="32" placeholder="${register ? '2–32 个字符，支持中文' : '请输入用户名'}" required>
        </div>
        ${passwordField('password', '密码', register ? '至少 8 个字符' : '请输入密码', register)}
        ${register ? passwordField('confirm', '确认密码', '请再次输入密码', true) : ''}
        <div class="auth-error" role="alert"></div>
        <button class="primary auth-submit" type="submit">${action}${icon('arrow', 19)}</button>
        <div class="auth-switch">${register ? '已有账号？ <a href="#login">去登录</a>' : '还没有账号？ <a href="#register">立即注册</a>'}</div>
      </form>
    </section>
  </div>`
  const form = main.querySelector('form')
  const error = form.querySelector('.auth-error')
  const submit = form.querySelector('[type=submit]')
  for (const btn of form.querySelectorAll('[aria-controls]')) {
    const field = form.elements[btn.getAttribute('aria-controls')]
    btn.onclick = () => {
      const show = field.type === 'password'
      field.type = show ? 'text' : 'password'
      btn.setAttribute('aria-label', (show ? '隐藏' : '显示') + field.labels[0].textContent)
      btn.innerHTML = icon(show ? 'eyeOff' : 'eye', 19)
    }
  }
  form.oninput = () => { error.textContent = '' }
  form.onsubmit = async (event) => {
    event.preventDefault()
    if (submit.disabled) return
    const { username, password, confirm } = Object.fromEntries(new FormData(form))
    if (register && password !== confirm) {
      error.textContent = '两次输入的密码不一致'
      form.elements.confirm.focus()
      return
    }
    submit.disabled = true
    error.textContent = ''
    try {
      const response = await fetch(register ? '/api/register' : '/api/login', {
        method: 'POST', headers: authHeaders, body: JSON.stringify({ username, password }),
      })
      const result = await response.json()
      if (!response.ok) {
        error.textContent = result.error || '请稍后重试'
        return
      }
      changes.postMessage('changed')
      restart(register ? '#home' : destination)
    } catch {
      error.textContent = '连接失败，请检查网络后重试'
    } finally {
      submit.disabled = false
    }
  }
}

export async function startSession(main) {
  changes.onmessage = () => location.reload()
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) location.reload()
  })
  const response = await fetch('/api/session')
  if (!response.ok) throw Error('无法加载账号')
  account = (await response.json()).account
  if (!account) {
    const destination = /^#(calendar|library|trophies|training)$/.test(location.hash) ? location.hash : '#home'
    const render = () => showForm(main, destination)
    window.addEventListener('hashchange', render)
    render()
    return
  }
  if (authPage()) history.replaceState(null, '', '#home')
  const data = await api('/api/data')
  if (!data.ok) throw Error('无法加载训练计划')
  const result = await data.json()
  if (result.account !== account) throw Error('账号已切换')
  return result
}
